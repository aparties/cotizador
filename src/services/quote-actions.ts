'use server';

import { prisma } from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { calculateQuote, RawItemInput, QuoteGlobalParams } from './pricing-engine';
import { numberToLetters } from '@/utils/number-to-letters';
import { resolvePartDescription } from './part-lookup';
import { lookupPartsWithGemini } from './gemini-lookup';
import { CURATED_PARTS, getQuickDescription } from '@/utils/industrial-catalog';

export interface SaveQuoteInput {
  customer: {
    ruc: string;
    businessName: string;
    address: string;
    paymentTerm?: string;
    paymentCondition?: string;
  };
  globalParams: QuoteGlobalParams;
  rawItems: RawItemInput[];
  deliveryTimeDays?: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(errorMsg)), ms)),
  ]);
}

export type SaveQuoteResult =
  | { success: true; quoteId: string; code: string }
  | { success: false; error: string };

export async function saveQuoteToDatabase(input: SaveQuoteInput): Promise<SaveQuoteResult> {
  if (!process.env.DATABASE_URL) {
    return {
      success: false,
      error: 'La variable de entorno DATABASE_URL no está configurada en Vercel. Ve a Vercel > Settings > Environment Variables y agrega DATABASE_URL con la URL de Neon PostgreSQL.',
    };
  }

  try {
    return await withTimeout(
      (async () => {
        const summary = calculateQuote(input.rawItems, input.globalParams);

        // 1. Obtener correlativo serie 0002 (para no colisionar con app externa de facturación)
        const lastQuote = await prisma.quote.findFirst({
          where: { code: { startsWith: '0002-' } },
          orderBy: { createdAt: 'desc' },
          select: { code: true },
        });

        let nextCorrelative = 1;
        if (lastQuote && lastQuote.code) {
          const parts = lastQuote.code.split('-');
          if (parts.length === 2) {
            const num = parseInt(parts[1], 10);
            if (!isNaN(num)) nextCorrelative = num + 1;
          }
        }
        const code = `0002-${nextCorrelative.toString().padStart(3, '0')}`;

        // 2. Buscar o crear cliente por RUC
        let customerId: string | undefined = undefined;
        if (input.customer.ruc) {
          const existingCustomer = await prisma.customer.upsert({
            where: { ruc: input.customer.ruc },
            update: {
              businessName: input.customer.businessName,
              address: input.customer.address,
            },
            create: {
              ruc: input.customer.ruc,
              businessName: input.customer.businessName,
              address: input.customer.address,
              defaultPaymentTerm: input.customer.paymentTerm || '60 DÍAS',
              defaultCondition: input.customer.paymentCondition || 'CRÉDITO',
            },
          });
          customerId = existingCustomer.id;
        }

        // 3. Fechas
        const issueDate = new Date();
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 60);

        const totalInLetters = numberToLetters(summary.totalFinalUsd, 'DOLARES AMERICANOS');

        // 4. Crear Cotización e Ítems en Neon PostgreSQL
        const saved = await prisma.quote.create({
          data: {
            code,
            status: 'ENVIADA',
            origin: input.globalParams.origin,
            prorationMethod: input.globalParams.prorationMethod,
            marginStrategy: input.globalParams.marginStrategy,
            customerId,
            clientRuc: input.customer.ruc || '20605524126',
            clientBusinessName: input.customer.businessName || 'CLIENTE S.A.C.',
            clientAddress: input.customer.address || 'LIMA - PERÚ',
            issueDate,
            dueDate,
            currency: 'DOLARES AMERICANOS',
            deliveryTimeDays: input.deliveryTimeDays || '21 DÍAS',
            paymentTerm: input.customer.paymentTerm || '60 DÍAS',
            paymentCondition: input.customer.paymentCondition || 'CRÉDITO',
            totalIntlFreightUsd: input.globalParams.totalFreightUsd,
            totalHandlingUsd: input.globalParams.totalHandlingUsd,
            exchangeRateValue: input.globalParams.exchangeRatePen,
            subtotalGravadoUsd: summary.subtotalNetUsd,
            igvAmountUsd: summary.totalIgvUsd,
            totalAmountUsd: summary.totalFinalUsd,
            totalAmountLetters: totalInLetters,
            totalCostLandedUsd: summary.totalLandedCostUsd,
            grossProfitUsd: summary.totalProfitUsd,
            items: {
              create: summary.items.map((it, idx) => ({
                position: idx + 1,
                partNumber: it.partNumber,
                description: it.description,
                additionalDetails: input.rawItems[idx]?.additionalDetails || null,
                imageUrl: input.rawItems[idx]?.imageUrl || null,
                quantity: it.quantity,
                baseUnitCostUsd: it.baseUnitCostUsd,
                proratedFreightUsd: it.proratedFreightUnitUsd,
                proratedInsuranceUsd: it.estimatedInsuranceUnitUsd,
                adValoremRate: input.rawItems[idx]?.adValoremRate || 0,
                adValoremAmountUsd: it.adValoremUnitUsd,
                proratedExpensesUsd: it.proratedExpensesUnitUsd,
                landedUnitCostUsd: it.landedUnitCostUsd,
                totalLandedCostUsd: it.totalLandedCostUsd,
                marginRatePct: input.rawItems[idx]?.marginRatePct || 45,
                unitSalePriceNetUsd: it.unitSalePriceNetUsd,
                totalSalePriceNetUsd: it.totalSalePriceNetUsd,
                totalSalePriceWithIgvUsd: it.totalSalePriceWithIgvUsd,
              })),
            },
          },
        });

        revalidatePath('/');

        // Auto-registrar piezas cotizadas en el catálogo general Product de la DB
        for (const it of summary.items) {
          if (it.partNumber) {
            try {
              const cleanPart = it.partNumber.trim().toUpperCase();
              const existing = await prisma.product.findFirst({
                where: { partNumber: cleanPart },
              });
              if (existing) {
                await prisma.product.update({
                  where: { id: existing.id },
                  data: {
                    description: it.description || existing.description,
                    purchaseCost: it.baseUnitCostUsd > 0 ? it.baseUnitCostUsd : existing.purchaseCost,
                    basePrice: it.unitSalePriceNetUsd > 0 ? it.unitSalePriceNetUsd : existing.basePrice,
                  },
                });
              } else {
                await prisma.product.create({
                  data: {
                    internalCode: `QUOTED-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
                    partNumber: cleanPart,
                    description: it.description,
                    purchaseCost: it.baseUnitCostUsd,
                    basePrice: it.unitSalePriceNetUsd,
                    category: 'REPUESTOS INDUSTRIALES',
                    brand: cleanPart.startsWith('6ES') || cleanPart.startsWith('6SL') ? 'SIEMENS' : 'ALLEN-BRADLEY',
                  },
                });
              }
            } catch {
              // Ignore background catalog update error
            }
          }
        }

        // Return only serializable primitives to client
        return {
          success: true,
          quoteId: saved.id,
          code,
        };
      })(),
      15000,
      'Tiempo de espera agotado al conectar con Neon PostgreSQL (15s).'
    );
  } catch (error: unknown) {
    console.error('Error guardando proforma en Neon:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Error al conectar con Neon PostgreSQL.',
    };
  }
}

export async function getRecentQuotes() {
  try {
    if (!process.env.DATABASE_URL) {
      return { success: false, quotes: [], error: 'DATABASE_URL no está configurada.' };
    }
    const quotes = await prisma.quote.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    });
    // Serialize Decimals and Dates to plain JSON for client components
    return { success: true, quotes: JSON.parse(JSON.stringify(quotes)) };
  } catch (error) {
    console.error('Error fetching recent quotes from Neon:', error);
    return {
      success: false,
      quotes: [],
      error: error instanceof Error ? error.message : 'Error al consultar Neon PostgreSQL.',
    };
  }
}

export interface MonthlyQuoteItemSummary {
  id: string;
  code: string;
  clientBusinessName: string;
  clientRuc: string;
  origin: string;
  status: string;
  issueDate: string;
  subtotalGravadoUsd: number;
  totalAmountUsd: number;
  totalCostLandedUsd: number;
  grossProfitUsd: number;
  itemsCount: number;
}

export interface MonthlyClientSummary {
  clientBusinessName: string;
  clientRuc: string;
  quotesCount: number;
  totalUsd: number;
}

export interface MonthlyStatBucket {
  monthKey: string; // YYYY-MM
  year: number;
  month: number; // 1-12
  label: string; // e.g. "Dic 2026"
  quotesCount: number;
  importacionCount: number;
  nacionalCount: number;
  subtotalGravadoUsd: number;
  igvAmountUsd: number;
  totalAmountUsd: number;
  totalCostLandedUsd: number;
  grossProfitUsd: number;
  avgMarginPct: number;
  topClients: MonthlyClientSummary[];
  quotes: MonthlyQuoteItemSummary[];
}

export interface MonthlyDashboardResult {
  success: boolean;
  months: MonthlyStatBucket[];
  years: number[];
  error?: string;
}

const MONTH_NAMES_ES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

export async function getMonthlyDashboardStats(): Promise<MonthlyDashboardResult> {
  try {
    if (!process.env.DATABASE_URL) {
      return { success: false, months: [], years: [], error: 'DATABASE_URL no está configurada.' };
    }

    const quotes = await prisma.quote.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        status: true,
        origin: true,
        clientRuc: true,
        clientBusinessName: true,
        issueDate: true,
        createdAt: true,
        subtotalGravadoUsd: true,
        igvAmountUsd: true,
        totalAmountUsd: true,
        totalCostLandedUsd: true,
        grossProfitUsd: true,
        _count: {
          select: { items: true },
        },
      },
    });

    const bucketMap = new Map<string, MonthlyStatBucket>();
    const yearsSet = new Set<number>();

    for (const q of quotes) {
      const d = q.issueDate || q.createdAt;
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1;
      const monthKey = `${year}-${String(month).padStart(2, '0')}`;
      yearsSet.add(year);

      let bucket = bucketMap.get(monthKey);
      if (!bucket) {
        bucket = {
          monthKey,
          year,
          month,
          label: `${MONTH_NAMES_ES[month - 1]} ${year}`,
          quotesCount: 0,
          importacionCount: 0,
          nacionalCount: 0,
          subtotalGravadoUsd: 0,
          igvAmountUsd: 0,
          totalAmountUsd: 0,
          totalCostLandedUsd: 0,
          grossProfitUsd: 0,
          avgMarginPct: 0,
          topClients: [],
          quotes: [],
        };
        bucketMap.set(monthKey, bucket);
      }

      const subtotal = Number(q.subtotalGravadoUsd) || 0;
      const igv = Number(q.igvAmountUsd) || 0;
      const total = Number(q.totalAmountUsd) || 0;
      const cost = Number(q.totalCostLandedUsd) || 0;
      const profit = Number(q.grossProfitUsd) || 0;

      bucket.quotesCount += 1;
      if (q.origin === 'IMPORTACION') bucket.importacionCount += 1;
      else bucket.nacionalCount += 1;

      bucket.subtotalGravadoUsd += subtotal;
      bucket.igvAmountUsd += igv;
      bucket.totalAmountUsd += total;
      bucket.totalCostLandedUsd += cost;
      bucket.grossProfitUsd += profit;

      bucket.quotes.push({
        id: q.id,
        code: q.code,
        clientBusinessName: q.clientBusinessName,
        clientRuc: q.clientRuc,
        origin: q.origin,
        status: q.status,
        issueDate: d.toISOString(),
        subtotalGravadoUsd: subtotal,
        totalAmountUsd: total,
        totalCostLandedUsd: cost,
        grossProfitUsd: profit,
        itemsCount: q._count.items,
      });
    }

    const months = Array.from(bucketMap.values())
      .map((b) => {
        b.avgMarginPct =
          b.subtotalGravadoUsd > 0 ? (b.grossProfitUsd / b.subtotalGravadoUsd) * 100 : 0;

        const clientMap = new Map<string, MonthlyClientSummary>();
        for (const q of b.quotes) {
          const key = q.clientRuc || q.clientBusinessName;
          const existing = clientMap.get(key);
          if (existing) {
            existing.quotesCount += 1;
            existing.totalUsd += q.totalAmountUsd;
          } else {
            clientMap.set(key, {
              clientBusinessName: q.clientBusinessName,
              clientRuc: q.clientRuc,
              quotesCount: 1,
              totalUsd: q.totalAmountUsd,
            });
          }
        }
        b.topClients = Array.from(clientMap.values())
          .sort((a, bClient) => bClient.totalUsd - a.totalUsd)
          .slice(0, 5);

        return b;
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

    const years = Array.from(yearsSet).sort((a, b) => b - a);

    return { success: true, months, years };
  } catch (error) {
    console.error('Error fetching monthly dashboard stats:', error);
    return {
      success: false,
      months: [],
      years: [],
      error: error instanceof Error ? error.message : 'Error al consultar estadísticas mensuales.',
    };
  }
}

export interface SaveCustomerInput {
  ruc: string;
  businessName: string;
  address: string;
  paymentTerm?: string;
  paymentCondition?: string;
}

export async function lookupRucSunat(ruc: string): Promise<{
  success: boolean;
  businessName?: string;
  address?: string;
  estado?: string;
  condicion?: string;
  error?: string;
}> {
  const clean = ruc.trim();
  if (!/^\d{11}$/.test(clean)) {
    return { success: false, error: 'El RUC debe tener 11 dígitos numéricos.' };
  }

  try {
    // 1. Verificar primero en nuestra BD local si ya existe
    if (process.env.DATABASE_URL) {
      const existing = await prisma.customer.findUnique({
        where: { ruc: clean },
      });
      if (existing) {
        return {
          success: true,
          businessName: existing.businessName,
          address: existing.address,
          estado: 'EN BASE DE DATOS',
        };
      }
    }

    // 2. Consultar API pública SUNAT (apis.net.pe)
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`https://api.apis.net.pe/v1/ruc?numero=${clean}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        success: false,
        error: res.status === 404 ? 'RUC no encontrado en SUNAT.' : `Error consultando SUNAT (${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      nombre?: string;
      direccion?: string;
      distrito?: string;
      provincia?: string;
      departamento?: string;
      estado?: string;
      condicion?: string;
    };

    if (!data?.nombre) {
      return { success: false, error: 'No se encontró Razón Social para este RUC.' };
    }

    const baseDir = (data.direccion || '').trim();
    const ubigeoParts = [data.departamento, data.provincia, data.distrito]
      .map((s) => (s || '').trim())
      .filter((s) => s && s !== '-');
    const uniqueUbigeo = Array.from(new Set(ubigeoParts)).join(' ');
    const fullAddress =
      baseDir && uniqueUbigeo && !baseDir.toUpperCase().includes(uniqueUbigeo.toUpperCase())
        ? `${baseDir} - ${uniqueUbigeo}`
        : baseDir || uniqueUbigeo || 'LIMA - PERÚ';

    return {
      success: true,
      businessName: data.nombre.trim(),
      address: fullAddress,
      estado: data.estado,
      condicion: data.condicion,
    };
  } catch (error) {
    console.error('Error consultando RUC online:', error);
    return {
      success: false,
      error: 'No se pudo consultar el RUC en línea. Puedes ingresar los datos manualmente.',
    };
  }
}

export async function saveCustomerToDatabase(input: SaveCustomerInput): Promise<{
  success: boolean;
  customer?: {
    id: string;
    ruc: string;
    businessName: string;
    address: string;
    defaultPaymentTerm: string;
    defaultCondition: string;
  };
  error?: string;
}> {
  const cleanRuc = input.ruc.trim();
  const cleanName = input.businessName.trim();
  const cleanAddress = input.address.trim();

  if (!cleanRuc || !cleanName) {
    return { success: false, error: 'RUC y Razón Social son requeridos.' };
  }

  if (!process.env.DATABASE_URL) {
    return { success: false, error: 'DATABASE_URL no está configurada.' };
  }

  try {
    const saved = await withTimeout(
      prisma.customer.upsert({
        where: { ruc: cleanRuc },
        update: {
          businessName: cleanName,
          address: cleanAddress || 'LIMA - PERÚ',
          ...(input.paymentTerm ? { defaultPaymentTerm: input.paymentTerm } : {}),
          ...(input.paymentCondition ? { defaultCondition: input.paymentCondition } : {}),
        },
        create: {
          ruc: cleanRuc,
          businessName: cleanName,
          address: cleanAddress || 'LIMA - PERÚ',
          defaultPaymentTerm: input.paymentTerm || '60 DÍAS',
          defaultCondition: input.paymentCondition || 'CRÉDITO',
        },
      }),
      10000,
      'Tiempo de espera agotado al guardar cliente en Neon PostgreSQL.'
    );

    return {
      success: true,
      customer: {
        id: saved.id,
        ruc: saved.ruc,
        businessName: saved.businessName,
        address: saved.address,
        defaultPaymentTerm: saved.defaultPaymentTerm,
        defaultCondition: saved.defaultCondition,
      },
    };
  } catch (error) {
    console.error('Error guardando cliente en Neon:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'No se pudo guardar el cliente en Neon.',
    };
  }
}

export async function searchCustomersInDb(query: string): Promise<
  Array<{
    id?: string;
    ruc: string;
    businessName: string;
    address: string;
    paymentTerm: string;
    paymentCondition: string;
  }>
> {
  const clean = query.trim();
  if (clean.length < 2 || !process.env.DATABASE_URL) return [];

  try {
    const rows = await prisma.customer.findMany({
      where: {
        OR: [
          { ruc: { contains: clean, mode: 'insensitive' } },
          { businessName: { contains: clean, mode: 'insensitive' } },
        ],
      },
      take: 8,
      orderBy: { updatedAt: 'desc' },
    });

    return rows.map((c) => ({
      id: c.id,
      ruc: c.ruc,
      businessName: c.businessName,
      address: c.address,
      paymentTerm: c.defaultPaymentTerm,
      paymentCondition: c.defaultCondition,
    }));
  } catch (err) {
    console.warn('Error buscando clientes en Neon:', err);
    return [];
  }
}

export async function batchResolveDescriptions(
  items: { partNumber: string; hasUserDescription: boolean; description?: string }[]
) {
  try {
    const codesNeedingLookup = items
      .filter((it) => !it.hasUserDescription || !it.description?.trim())
      .map((it) => it.partNumber);

    // 1. Intento de resolución masiva con Gemini AI si está configurado
    let geminiMap = new Map<string, string>();
    if (codesNeedingLookup.length > 0) {
      try {
        geminiMap = await lookupPartsWithGemini(codesNeedingLookup);
      } catch (err) {
        console.warn('Gemini batch error, proceeding to catalog fallback:', err);
      }
    }

    // 2. Resolver cada ítem: Usuario -> Gemini AI -> Catálogo Curado / MLFB Rules
    const resolved = await Promise.all(
      items.map(async (item) => {
        if (item.hasUserDescription && item.description && item.description.trim()) {
          return {
            partNumber: item.partNumber,
            description: item.description.trim(),
          };
        }

        const cleanCode = item.partNumber.trim().toUpperCase();
        const geminiDesc = geminiMap.get(cleanCode);
        if (geminiDesc && geminiDesc.trim()) {
          return {
            partNumber: item.partNumber,
            description: geminiDesc.trim().toUpperCase(),
          };
        }

        const desc = await resolvePartDescription(item.partNumber);
        return {
          partNumber: item.partNumber,
          description: desc,
        };
      })
    );
    return { success: true, items: resolved };
  } catch (error) {
    console.error('Error in batchResolveDescriptions:', error);
    return { success: false, items: [] };
  }
}

export interface AutocompleteProductMatch {
  partNumber: string;
  description: string;
  price: number;
  source: 'DB' | 'HISTORIAL' | 'CATALOGO';
  brand?: string;
  category?: string;
}

export async function searchProductsAndHistory(query: string): Promise<AutocompleteProductMatch[]> {
  const clean = query.trim().toUpperCase();
  if (!clean || clean.length < 2) return [];

  const results: AutocompleteProductMatch[] = [];
  const seenCodes = new Set<string>();

  // 1. Buscar en la base de datos Neon (Product y QuoteItem)
  if (process.env.DATABASE_URL) {
    try {
      const dbProducts = await prisma.product.findMany({
        where: {
          OR: [
            { partNumber: { contains: clean, mode: 'insensitive' } },
            { description: { contains: clean, mode: 'insensitive' } },
          ],
        },
        take: 8,
      });

      for (const p of dbProducts) {
        const up = p.partNumber.trim().toUpperCase();
        if (!seenCodes.has(up)) {
          seenCodes.add(up);
          results.push({
            partNumber: p.partNumber,
            description: p.description || getQuickDescription(p.partNumber),
            price: Number(p.purchaseCost) || Number(p.basePrice) || 0,
            source: 'DB',
            brand: p.brand,
            category: p.category,
          });
        }
      }

      // Buscar en ítems de cotizaciones guardadas
      const quoteItems = await prisma.quoteItem.findMany({
        where: {
          OR: [
            { partNumber: { contains: clean, mode: 'insensitive' } },
            { description: { contains: clean, mode: 'insensitive' } },
          ],
        },
        take: 8,
        orderBy: { id: 'desc' },
      });

      for (const q of quoteItems) {
        const up = q.partNumber.trim().toUpperCase();
        if (!seenCodes.has(up)) {
          seenCodes.add(up);
          results.push({
            partNumber: q.partNumber,
            description: q.description,
            price: Number(q.baseUnitCostUsd) || 0,
            source: 'HISTORIAL',
          });
        }
      }
    } catch (err) {
      console.warn('Error querying DB products for autocomplete:', err);
    }
  }

  // 2. Complementar con catálogo local curado
  for (const [code, desc] of Object.entries(CURATED_PARTS)) {
    if (results.length >= 10) break;
    const cleanCode = code.toUpperCase();
    if (cleanCode.includes(clean) || desc.toUpperCase().includes(clean)) {
      if (!seenCodes.has(cleanCode)) {
        seenCodes.add(cleanCode);
        results.push({
          partNumber: code,
          description: desc,
          price: 0,
          source: 'CATALOGO',
          brand: code.startsWith('6ES') || code.startsWith('6SL') ? 'SIEMENS' : 'ALLEN-BRADLEY',
        });
      }
    }
  }

  return results;
}


