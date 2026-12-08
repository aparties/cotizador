'use client';

import { useState, useMemo } from 'react';
import {
  calculateQuote,
  RawItemInput,
  QuoteGlobalParams,
  CalculationOrigin,
  ProrationType,
  MarginType,
} from '@/services/pricing-engine';
import { QuickPasteModal } from '@/components/quote/QuickPasteModal';
import { QuoteHeaderConfig } from '@/components/quote/QuoteHeaderConfig';
import { QuoteItemsTable } from '@/components/quote/QuoteItemsTable';
import { KpiSummaryBar } from '@/components/quote/KpiSummaryBar';
import { BicodeProformaView } from '@/components/quote/BicodeProformaView';
import { SelectedCustomer } from '@/components/quote/CustomerSelector';
import { CashFlowModal } from '@/components/quote/CashFlowModal';
import { QuoteHistoryModal } from '@/components/quote/QuoteHistoryModal';
import { saveQuoteToDatabase } from '@/services/quote-actions';
import { getQuickDescription } from '@/utils/industrial-catalog';
import { classifySunatTariff } from '@/utils/sunat-tariffs';
import Logo from '@/components/Logo';
import { Sparkles, History, FileSpreadsheet, Wand2, BarChart3 } from 'lucide-react';
import { ImportExcelModal } from '@/components/quote/ImportExcelModal';
import { CodeGeneratorModal } from '@/components/quote/CodeGeneratorModal';
import { MonthlyDashboardModal } from '@/components/quote/MonthlyDashboardModal';

export default function Home() {
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [isCodeGenOpen, setIsCodeGenOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isCashFlowOpen, setIsCashFlowOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [currentQuoteCode, setCurrentQuoteCode] = useState('0002-001');

  // Parámetros de Cotización
  const [origin, setOrigin] = useState<CalculationOrigin>('IMPORTACION');
  const [costCurrency, setCostCurrency] = useState<'USD' | 'PEN'>('USD');
  const [prorationMethod, setProrationMethod] = useState<ProrationType>('BY_VALUE');
  const [marginStrategy, setMarginStrategy] = useState<MarginType>('MARKUP');
  const [totalFreightUsd, setTotalFreightUsd] = useState(120.0);
  const [totalHandlingUsd, setTotalHandlingUsd] = useState(50.0);
  const [exchangeRatePen, setExchangeRatePen] = useState(3.765);

  // Cliente Seleccionado (por defecto Heineken del reporte)
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomer>({
    ruc: '20605524126',
    businessName: 'HEINEKEN PERU S.A.C.',
    address: 'AV. CIRCUNVALACIÓN GOLF LOS I NRO. 154 INT. 1702 - LIMA LIMA SANTIAGO DE SURCO',
    paymentTerm: '60 DÍAS',
    paymentCondition: 'CRÉDITO',
  });

  // Ítems iniciales con repuestos del catálogo
  const [rawItems, setRawItems] = useState<RawItemInput[]>([
    {
      id: 'item-1',
      partNumber: '6ES7131-6BF01-0AA0',
      description: 'SIMATIC ET 200SP, MÓDULO DE ENTRADAS DIGITALES DI 8x24V DC BA',
      quantity: 10,
      baseUnitCostUsd: 52.0,
      adValoremRate: 0,
      marginRatePct: 45,
    },
    {
      id: 'item-2',
      partNumber: '6ES7134-6HD01-0BA1',
      description: 'SIMATIC ET 200SP, MÓDULO DE ENTRADAS ANALÓGICAS AI 4xU/I 2-HILOS ST',
      quantity: 2,
      baseUnitCostUsd: 180.0,
      adValoremRate: 0,
      marginRatePct: 40,
    },
  ]);

  // Recálculo Reactivo Instantáneo
  const globalParams: QuoteGlobalParams = useMemo(
    () => ({
      origin,
      prorationMethod,
      marginStrategy,
      totalFreightUsd,
      totalHandlingUsd,
      exchangeRatePen,
    }),
    [origin, prorationMethod, marginStrategy, totalFreightUsd, totalHandlingUsd, exchangeRatePen]
  );

  const summary = useMemo(() => calculateQuote(rawItems, globalParams), [rawItems, globalParams]);

  // Handlers
  const handleOriginChange = (newOrigin: CalculationOrigin) => {
    setOrigin(newOrigin);
    if (newOrigin === 'NACIONAL') {
      setTotalFreightUsd(0);
      setTotalHandlingUsd(0);
      setCostCurrency('PEN');
      setRawItems((prev) =>
        prev.map((it) => ({
          ...it,
          currencyCost: 'PEN',
          baseUnitCostPen:
            it.baseUnitCostPen !== undefined
              ? it.baseUnitCostPen
              : Number((it.baseUnitCostUsd * exchangeRatePen).toFixed(2)),
        }))
      );
    } else {
      if (totalFreightUsd === 0) setTotalFreightUsd(120.0);
      if (totalHandlingUsd === 0) setTotalHandlingUsd(50.0);
      setCostCurrency('USD');
      setRawItems((prev) =>
        prev.map((it) => ({
          ...it,
          currencyCost: 'USD',
        }))
      );
    }
  };

  const handleCostCurrencyChange = (curr: 'USD' | 'PEN') => {
    setCostCurrency(curr);
    setRawItems((prev) =>
      prev.map((it) => ({
        ...it,
        currencyCost: curr,
        baseUnitCostPen:
          it.baseUnitCostPen !== undefined
            ? it.baseUnitCostPen
            : Number((it.baseUnitCostUsd * exchangeRatePen).toFixed(2)),
      }))
    );
  };

  const handleExchangeRateChange = (newRate: number) => {
    setExchangeRatePen(newRate);
    setRawItems((prev) =>
      prev.map((it) => {
        if (it.currencyCost === 'PEN' && it.baseUnitCostPen !== undefined) {
          return {
            ...it,
            baseUnitCostUsd: Number((it.baseUnitCostPen / (newRate || 3.765)).toFixed(4)),
          };
        }
        return it;
      })
    );
  };

  const handleUpdateItem = (id: string, updates: Partial<RawItemInput>) => {
    setRawItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  };

  const handleDeleteItem = (id: string) => {
    setRawItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddItem = () => {
    const defaultCode = '6ES7132-6BF01-0AA0';
    const tariff = classifySunatTariff(defaultCode);
    setRawItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        partNumber: defaultCode,
        description: getQuickDescription(defaultCode),
        quantity: 1,
        baseUnitCostUsd: 75.0,
        adValoremRate: tariff.adValoremRate,
        hsCode: tariff.hsCode,
        marginRatePct: 45,
      },
    ]);
  };

  const handleApplyBulkMargin = (marginPct: number) => {
    setRawItems((prev) => prev.map((it) => ({ ...it, marginRatePct: marginPct })));
  };

  const handleDeductIgvFromCosts = () => {
    setRawItems((prev) =>
      prev.map((it) => {
        const newUsd = Number((it.baseUnitCostUsd / 1.18).toFixed(4));
        const newPen =
          it.baseUnitCostPen !== undefined
            ? Number((it.baseUnitCostPen / 1.18).toFixed(2))
            : Number((newUsd * exchangeRatePen).toFixed(2));
        return {
          ...it,
          baseUnitCostUsd: newUsd,
          baseUnitCostPen: newPen,
        };
      })
    );
  };

  const handleItemsParsed = (newItems: RawItemInput[]) => {
    // Si la cotización sólo tenía los 2 ítems de demostración iniciales (item-1 e item-2),
    // los reemplazamos por los ítems reales importados para empezar limpios
    setRawItems((prev) => {
      const isInitialDemo = prev.length === 2 && prev[0].id === 'item-1' && prev[1].id === 'item-2';
      return isInitialDemo ? newItems : [...prev, ...newItems];
    });
  };

  const handleSaveQuote = async () => {
    setIsSaving(true);
    try {
      const res = await saveQuoteToDatabase({
        customer: selectedCustomer,
        globalParams,
        rawItems,
      });

      if (res.success) {
        setCurrentQuoteCode(res.code);
        alert(`✅ ¡Cotización guardada exitosamente en Neon PostgreSQL con código ${res.code}!`);
      } else {
        alert(`⚠️ ${res.error || 'No se pudo conectar a Neon. Verifica que la variable DATABASE_URL esté configurada en el archivo .env'}`);
      }
    } catch (err: unknown) {
      console.error('Error al guardar en Neon:', err);
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('not a function') || msg.includes('Server Components render') || msg.includes('500')) {
        alert('⚠️ Se ha actualizado una nueva versión en Vercel. Por favor presiona F5 o recarga la página (Ctrl + Shift + R) para sincronizar con la última versión.');
      } else {
        alert(`⚠️ Error al guardar: ${msg || 'Error inesperado al conectar con Neon PostgreSQL'}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b241c] text-slate-100 print:min-h-0 print:h-auto print:bg-white print:p-0 print:m-0">
      {/* Contenido de la Aplicación Web (Oculto completamente al Imprimir) */}
      <div className="print:hidden pb-32">
        {/* Header Corporativo Skiz-Style */}
        <header className="border-b border-[#1d4034] bg-[#0b241c]/90 px-6 py-4 sticky top-0 z-30 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between">
            <div className="flex items-center gap-3">
              <Logo className="w-11 h-11 transition-transform hover:scale-105" />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
                  QuickQuote Industrial
                  <span className="rounded-full bg-[#57cc99]/20 px-2 py-0.5 text-[10px] font-mono font-bold text-[#57cc99]">
                    Bicode Control E.I.R.L.
                  </span>
                </h1>
                <p className="text-xs text-[#a8b5b0]">Cálculo Landed Cost & Emisión de Proformas Perú</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsCodeGenOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-[#1d4034] bg-[#143028] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#57cc99] hover:text-white transition-all shadow-md"
                title="Generar códigos SKU y convertir cotizaciones en Soles a formato Quick Paste"
              >
                <Wand2 className="h-4 w-4 text-[#57cc99]" /> Generador Códigos / Soles
              </button>

              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-[#1d4034] bg-[#143028] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#57cc99] hover:text-white transition-all shadow-md"
                title="Sincronizar inventario desde archivo Excel (.xlsx)"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#57cc99]" /> Importar Excel
              </button>

              <button
                type="button"
                onClick={() => setIsDashboardOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-[#1d4034] bg-[#143028] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#57cc99] hover:text-white transition-all shadow-md"
                title="Ver estadísticas mensuales de proformas, ventas y utilidad"
              >
                <BarChart3 className="h-4 w-4 text-[#57cc99]" /> Dashboard Mensual
              </button>

              <button
                type="button"
                onClick={() => setIsHistoryOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-[#1d4034] bg-[#143028] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#57cc99] hover:text-white transition-all shadow-md"
              >
                <History className="h-4 w-4 text-[#57cc99]" /> Historial Guardado
              </button>

              <button
                type="button"
                onClick={() => setIsPasteOpen(true)}
                className="flex items-center gap-2 rounded-full bg-[#57cc99] px-5 py-2 text-xs font-bold text-[#0b241c] hover:bg-[#80ed99] transition-all shadow-lg"
              >
                <Sparkles className="h-4 w-4" /> Quick Paste / Pegado Masivo
              </button>
            </div>
          </div>
        </header>

        {/* Contenido Principal */}
        <main className="mx-auto max-w-7xl px-6 py-6 space-y-6">
          {/* Parámetros & Cliente */}
          <QuoteHeaderConfig
            origin={origin}
            onOriginChange={handleOriginChange}
            prorationMethod={prorationMethod}
            onProrationChange={setProrationMethod}
            marginStrategy={marginStrategy}
            onMarginStrategyChange={setMarginStrategy}
            totalFreightUsd={totalFreightUsd}
            onFreightChange={setTotalFreightUsd}
            totalHandlingUsd={totalHandlingUsd}
            onHandlingChange={setTotalHandlingUsd}
            exchangeRatePen={exchangeRatePen}
            onExchangeRateChange={handleExchangeRateChange}
            selectedCustomer={selectedCustomer}
            onSelectCustomer={setSelectedCustomer}
          />

          {/* Tabla Editable */}
          <QuoteItemsTable
            rawItems={rawItems}
            calculatedItems={summary.items}
            onUpdateItem={handleUpdateItem}
            onDeleteItem={handleDeleteItem}
            onAddItem={handleAddItem}
            onApplyBulkMargin={handleApplyBulkMargin}
            onDeductIgvFromCosts={handleDeductIgvFromCosts}
            origin={origin}
            exchangeRatePen={exchangeRatePen}
            costCurrency={costCurrency}
            onCostCurrencyChange={handleCostCurrencyChange}
          />
        </main>

        {/* Barra de KPIs Inferior Fija */}
        <KpiSummaryBar
          summary={summary}
          onOpenPrint={() => setIsPrintOpen(true)}
          onOpenCashFlow={() => setIsCashFlowOpen(true)}
          onSave={handleSaveQuote}
          isSaving={isSaving}
        />

        {/* Modal de Pegado Rápido */}
        <QuickPasteModal
          isOpen={isPasteOpen}
          onClose={() => setIsPasteOpen(false)}
          onItemsParsed={handleItemsParsed}
          defaultExchangeRate={exchangeRatePen}
          onOpenCodeGenerator={() => setIsCodeGenOpen(true)}
        />

        {/* Modal de Flujo de Caja SUNAT (IGV Aduanero + Percepción) */}
        <CashFlowModal
          isOpen={isCashFlowOpen}
          onClose={() => setIsCashFlowOpen(false)}
          summary={summary}
          exchangeRatePen={exchangeRatePen}
        />

        {/* Modal Historial de Cotizaciones desde Neon */}
        <QuoteHistoryModal
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          onSelectQuoteToView={(q) => {
            setCurrentQuoteCode(q.code);
            if (q.clientBusinessName) {
              setSelectedCustomer({
                ruc: q.clientRuc,
                businessName: q.clientBusinessName,
                address: q.clientAddress,
                paymentTerm: q.paymentTerm,
                paymentCondition: q.paymentCondition,
              });
            }
            if (q.items && q.items.length > 0) {
              setRawItems(
                q.items.map((it: any) => ({
                  id: it.id,
                  partNumber: it.partNumber,
                  description: it.description,
                  additionalDetails: it.additionalDetails || '',
                  imageUrl: it.imageUrl || '',
                  quantity: it.quantity,
                  baseUnitCostUsd: Number(it.baseUnitCostUsd),
                  adValoremRate: Number(it.adValoremRate),
                  marginRatePct: Number(it.marginRatePct),
                }))
              );
            }
            setIsPrintOpen(true);
          }}
        />
      </div>

      {/* Modal Proforma Oficial Idéntica a Bicode Control */}
      <BicodeProformaView
        isOpen={isPrintOpen}
        onClose={() => setIsPrintOpen(false)}
        summary={summary}
        customer={selectedCustomer}
        quoteNumber={currentQuoteCode}
      />

      {/* Modal Dashboard de Estadísticas por Mes */}
      <MonthlyDashboardModal
        isOpen={isDashboardOpen}
        onClose={() => setIsDashboardOpen(false)}
      />

      {/* Modal para importar inventario Excel / Keyfacil */}
      <ImportExcelModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
      />

      {/* Herramienta Asistente: Generador de Códigos SKU y Conversor Soles -> Dólares */}
      <CodeGeneratorModal
        isOpen={isCodeGenOpen}
        onClose={() => setIsCodeGenOpen(false)}
        defaultExchangeRate={exchangeRatePen}
        onImportToQuote={handleItemsParsed}
      />
    </div>
  );
}

