'use client';

import { useState } from 'react';
import { QuoteSummary } from '@/services/pricing-engine';
import { numberToLetters } from '@/utils/number-to-letters';
import { cleanPartNumber } from '@/utils/quote-parser';
import { SelectedCustomer } from './CustomerSelector';
import { Printer, X, Edit3 } from 'lucide-react';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  summary: QuoteSummary;
  customer: SelectedCustomer;
  quoteNumber?: string;
  issueDate?: string;
  dueDate?: string;
  deliveryTime?: string;
  currency?: string;
};

function addDaysToDate(dateStr: string, days: number): string {
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const date = new Date(year, month, day);
      date.setDate(date.getDate() + days);
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  } catch {
    // fallback
  }
  return dateStr;
}

function parseDaysFromTerm(term: string): number {
  if (!term) return 0;
  const upper = term.toUpperCase().trim();
  if (upper === 'CONTADO') return 0;
  const daysMatch = upper.match(/(\d+)\s*D[IÍ]AS?/);
  if (daysMatch) return parseInt(daysMatch[1], 10);
  if (upper.includes('CONTADO') && !upper.includes('CRÉDITO') && !upper.includes('CREDITO')) {
    return 0;
  }
  const match = upper.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

function parseCreditPctFromText(text: string): number | null {
  if (!text) return null;
  const upper = text.toUpperCase();
  const credMatch = upper.match(/(\d+)\s*%\s*(?:CR[EÉ]DITO|A\s*\d+\s*D)/);
  if (credMatch) return Math.min(100, Math.max(0, parseInt(credMatch[1], 10)));
  const contMatch = upper.match(/(\d+)\s*%\s*CONTADO/);
  if (contMatch) return Math.min(100, Math.max(0, 100 - parseInt(contMatch[1], 10)));
  return null;
}

export function BicodeProformaView({
  isOpen,
  onClose,
  summary,
  customer,
  quoteNumber: initialQuoteNumber = '0001-0000928',
  issueDate: initialIssueDate,
  dueDate: initialDueDate,
  deliveryTime: initialDeliveryTime = '21 DÍAS',
  currency: initialCurrency = 'DOLARES AMERICANOS',
}: Props) {
  // Inicialización de fechas reactivas según el plazo
  const initialTerm = customer.paymentTerm || '60 DÍAS';
  const initialDays = parseDaysFromTerm(initialTerm);
  const todayStr = initialIssueDate || new Date().toISOString().split('T')[0];
  const calculatedInitialDue = initialDueDate || (initialDays > 0 ? addDaysToDate(todayStr, initialDays) : todayStr);
  const initialParsedPct =
    parseCreditPctFromText(initialTerm) ??
    parseCreditPctFromText(customer.paymentCondition || '') ??
    (initialDays === 0 && initialTerm.toUpperCase().trim() === 'CONTADO' ? 0 : 100);

  // Estados locales editables en vivo
  const [quoteNumber, setQuoteNumber] = useState(initialQuoteNumber);
  const [issueDate, setIssueDate] = useState(todayStr);
  const [dueDate, setDueDate] = useState(calculatedInitialDue);
  const [deliveryTime, setDeliveryTime] = useState(initialDeliveryTime);
  const [currency, setCurrency] = useState(initialCurrency);
  const [paymentTerm, setPaymentTerm] = useState(initialTerm);
  const [paymentCondition, setPaymentCondition] = useState(
    customer.paymentCondition || (initialDays > 0 ? 'CRÉDITO' : 'CONTADO')
  );
  const [creditPct, setCreditPct] = useState<number>(initialParsedPct);
  const [showTariffCodes, setShowTariffCodes] = useState(true);

  // Handlers reactivos para sincronizar Plazo de Pago con Fecha de Vencimiento y Detalle Crédito
  const handlePaymentTermChange = (newTerm: string) => {
    setPaymentTerm(newTerm);
    const upper = newTerm.toUpperCase().trim();
    const days = parseDaysFromTerm(newTerm);
    const parsedPct = parseCreditPctFromText(newTerm);

    if (upper === 'CONTADO') {
      setPaymentCondition('CONTADO');
      setCreditPct(0);
      setDueDate(issueDate);
    } else if (parsedPct !== null && parsedPct < 100) {
      const contadoPct = 100 - parsedPct;
      setPaymentCondition(`${contadoPct}% CONTADO / ${parsedPct}% CRÉDITO`);
      setCreditPct(parsedPct);
      setDueDate(days > 0 ? addDaysToDate(issueDate, days) : issueDate);
    } else if (days > 0) {
      setPaymentCondition('CRÉDITO');
      setCreditPct(100);
      setDueDate(addDaysToDate(issueDate, days));
    }
  };

  const handleMixedPaymentPreset = (contadoPct = 50, days = 30) => {
    const credPct = 100 - contadoPct;
    setPaymentTerm(`${contadoPct}% CONTADO / ${credPct}% ${days} DÍAS`);
    setPaymentCondition(`${contadoPct}% CONTADO / ${credPct}% CRÉDITO`);
    setCreditPct(credPct);
    setDueDate(addDaysToDate(issueDate, days));
  };

  const handleIssueDateChange = (newIssueDate: string) => {
    setIssueDate(newIssueDate);
    const days = parseDaysFromTerm(paymentTerm);
    if (days > 0) {
      setDueDate(addDaysToDate(newIssueDate, days));
    } else if (paymentCondition.toUpperCase().includes('CONTADO')) {
      setDueDate(newIssueDate);
    }
  };

  if (!isOpen) return null;

  const isSoles = currency === 'SOLES';
  const currencySymbol = isSoles ? 'S/' : 'US$';
  const totalAmount = isSoles ? summary.totalFinalPen : summary.totalFinalUsd;
  const subtotalAmount = isSoles ? summary.subtotalNetPen : summary.subtotalNetUsd;
  const igvAmount = isSoles ? summary.totalIgvPen : summary.totalIgvUsd;

  // Si es CONTADO puro (sin parte a crédito), no debe mostrar Detalle Crédito
  const upperCond = paymentCondition.toUpperCase().trim();
  const isContado =
    upperCond === 'CONTADO' ||
    (upperCond.includes('CONTADO') &&
      !upperCond.includes('CRÉDITO') &&
      !upperCond.includes('CREDITO') &&
      creditPct <= 0);
  const isMixedPayment = !isContado && creditPct > 0 && creditPct < 100;
  const pendingCreditAmount = Number(((totalAmount * creditPct) / 100).toFixed(2));

  const montoEnLetras = numberToLetters(totalAmount, currency);

  // Manejo de Impresión con Nombre de Archivo Estándar Bicode
  const handlePrint = () => {
    const originalTitle = document.title;
    // Formato exacto requerido: 20603355807-PF-0002-001
    const cleanCode = quoteNumber
      .trim()
      .replace(/^20603355807-PF-?/i, '')
      .replace(/^PF-?/i, '');
    const pdfFileName = `20603355807-PF-${cleanCode}`;
    document.title = pdfFileName;
    window.print();
    setTimeout(() => {
      document.title = originalTitle;
    }, 1500);
  };

  return (
    <div
      id="proforma-modal-container"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 print:static print:inset-auto print:p-0 print:m-0 print:bg-white print:block print:w-full print:h-auto print:max-h-none print:overflow-visible"
    >
      
      {/* Estilos estrictos de impresión A4 */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm 10mm;
          }
          *, *:before, *:after {
            box-sizing: border-box !important;
          }
          html, body {
            background: white !important;
            background-color: white !important;
            color: black !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          #__next, main {
            height: auto !important;
            min-height: 0 !important;
          }
          #proforma-modal-container {
            position: static !important;
            inset: auto !important;
            display: block !important;
            background: transparent !important;
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            box-shadow: none !important;
          }
          #proforma-sheet {
            box-shadow: none !important;
            border-radius: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            overflow: visible !important;
          }
          tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .avoid-break {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Contenedor A4 Proporcional */}
      <div
        id="proforma-sheet"
        className="relative max-h-[95vh] w-full max-w-[210mm] overflow-y-auto rounded-xl bg-white p-8 font-sans text-slate-800 shadow-2xl print:max-h-none print:w-full print:max-w-none print:min-h-0 print:h-auto print:rounded-none print:p-0 print:shadow-none print:m-0"
      >
        
        {/* Barra superior de controles (Oculta en Impresión) */}
        <div className="mb-4 flex flex-wrap items-center justify-between border-b pb-3 print:hidden gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 text-sm">Proforma Oficial Bicode Control</span>
            <span className="flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              <Edit3 className="h-3 w-3" /> Campos resaltados editables
            </span>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 font-semibold cursor-pointer ml-2">
              <input
                type="checkbox"
                checked={showTariffCodes}
                onChange={(e) => setShowTariffCodes(e.target.checked)}
                className="rounded text-[#1b5e54] focus:ring-0 cursor-pointer"
              />
              P. Arancelaria (SUNAT)
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 rounded-full bg-[#1b5e54] px-6 py-2 text-xs font-bold text-white hover:bg-[#144740] shadow-md transition-all"
            >
              <Printer className="h-4 w-4" /> Imprimir / Exportar a PDF (A4)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-slate-100 p-2 text-slate-500 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Encabezado: Logo Bicode + Recuadro RUC */}
        <div className="flex justify-between items-start gap-4">
          <div className="flex gap-3.5 items-start">
            <div className="h-20 w-20 flex-shrink-0 flex items-center justify-center">
              <img
                src="/bicode-logo.png"
                alt="Logo Bicode Control"
                className="h-full w-full object-contain"
              />
            </div>

            <div className="text-[11px] space-y-0.5 leading-tight">
              <h2 className="text-sm font-black tracking-tight text-slate-900">BICODE CONTROL E.I.R.L.</h2>
              <p className="text-slate-600">PRINCIPAL » MZA. B LOTE. 1 RES. PROYECTO</p>
              <p className="text-slate-600">MARTINETE LIMA - LIMA - LIMA</p>
              <p className="text-slate-600">E-mail: sales@bicodecontrol.com</p>
              <p className="text-slate-600">Teléfono: 995466310</p>
            </div>
          </div>

          {/* Caja Oficial de Proforma con Número Editable */}
          <div className="w-64 border border-slate-800 text-center">
            <div className="py-1 text-xs font-bold tracking-wide text-slate-900 border-b border-slate-800">
              RUC 20603355807
            </div>
            <div className="bg-[#eaf4f2] py-1.5 text-sm font-black tracking-widest text-[#1b5e54] border-b border-slate-800">
              PROFORMA
            </div>
            <div className="py-0.5 px-2">
              <input
                type="text"
                value={quoteNumber}
                onChange={(e) => setQuoteNumber(e.target.value)}
                className="w-full text-center font-mono text-sm font-bold tracking-wider text-slate-900 bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:border-[#1b5e54] focus:outline-none print:border-none"
              />
            </div>
          </div>
        </div>

        {/* Datos del Cliente y Metadatos Editables */}
        <div className="mt-4 border-t border-b border-slate-300 py-2.5 text-[11px] grid grid-cols-12 gap-y-1.5 gap-x-2">
          {/* Documento */}
          <div className="col-span-8 flex items-center">
            <span className="w-24 font-bold text-slate-900">DOCUMENTO</span>
            <span className="font-mono font-medium">RUC {customer.ruc || '20605524126'}</span>
          </div>

          {/* Fecha Emisión Editable */}
          <div className="col-span-4 flex items-center">
            <span className="w-36 font-bold text-slate-900">FECHA EMISIÓN</span>
            <input
              type="text"
              value={issueDate}
              onChange={(e) => handleIssueDateChange(e.target.value)}
              className="font-mono bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:outline-none print:border-none w-28 text-slate-900"
            />
          </div>

          {/* Cliente */}
          <div className="col-span-8 flex items-start">
            <span className="w-24 font-bold text-slate-900 flex-shrink-0">CLIENTE</span>
            <span className="font-bold text-slate-900 uppercase break-words whitespace-normal leading-tight flex-1">
              {customer.businessName || 'HEINEKEN PERU S.A.C.'}
            </span>
          </div>

          {/* Fecha Vencimiento Editable */}
          <div className="col-span-4 flex items-center">
            <span className="w-36 font-bold text-slate-900">FECHA VENCIMIENTO</span>
            <input
              type="text"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="font-mono bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:outline-none print:border-none w-28 text-slate-900"
            />
          </div>

          {/* Dirección */}
          <div className="col-span-8 flex items-start">
            <span className="w-24 font-bold text-slate-900 flex-shrink-0">DIRECCIÓN</span>
            <span className="text-slate-700 text-[10px] leading-snug break-words whitespace-normal flex-1">
              {customer.address || 'AV. CIRCUNVALACIÓN GOLF LOS I NRO. 154 INT. 1702 - SURCO'}
            </span>
          </div>

          {/* Moneda Editable */}
          <div className="col-span-4 flex items-center">
            <span className="w-36 font-bold text-slate-900">MONEDA</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="font-bold text-slate-900 bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:outline-none cursor-pointer print:hidden"
            >
              <option value="DOLARES AMERICANOS">DOLARES AMERICANOS</option>
              <option value="SOLES">SOLES</option>
            </select>
            <span className="hidden print:inline font-bold text-slate-900">
              {currency}
            </span>
          </div>
        </div>

        {/* Tabla Oficial de Repuestos (Cabecera Teal #24695c) */}
        <div className="mt-3">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#24695c] text-white font-bold text-[10px]">
                <th className="py-1.5 px-2 text-center w-8">Nº</th>
                <th className="py-1.5 px-2 w-20">UNIDAD</th>
                <th className="py-1.5 px-2 w-28">CÓDIGO</th>
                <th className="py-1.5 px-3">DESCRIPCIÓN</th>
                <th className="py-1.5 px-2 text-right w-14">CANT.</th>
                <th className="py-1.5 px-2 text-right w-20">V. UNIT.</th>
                <th className="py-1.5 px-2 text-right w-28 whitespace-nowrap">TOTAL INC. IGV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 border-b border-slate-300">
              {summary.items.map((it, idx) => {
                const unitVal = isSoles ? it.unitSalePriceNetPen : it.unitSalePriceNetUsd;
                const totalVal = isSoles ? it.totalSalePriceWithIgvPen : it.totalSalePriceWithIgvUsd;

                return (
                  <tr key={it.id} className="text-slate-800 align-top">
                    <td className="py-2 px-2 text-center text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-2 text-slate-600 font-semibold text-[10px]">UNIDADES</td>
                    <td className="py-2 px-2 font-mono text-slate-900">
                      <div className="font-bold">{cleanPartNumber(it.partNumber)}</div>
                      {showTariffCodes && it.hsCode && (
                        <div className="text-[9px] font-sans font-medium text-slate-500 whitespace-nowrap">
                          P.A. {it.hsCode}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-700 text-[10px] leading-tight">
                      <div className="flex items-start gap-2">
                        {it.imageUrl && (
                          <img
                            src={it.imageUrl}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded border border-slate-200 object-contain bg-white"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="uppercase">{it.description}</div>
                          {it.additionalDetails && it.additionalDetails.trim() && (
                            <div className="mt-1 whitespace-pre-line text-[9px] leading-snug text-slate-600">
                              {it.additionalDetails}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-mono">{it.quantity.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right font-mono font-medium">{unitVal.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">
                      {totalVal.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Monto en Letras */}
        <div className="mt-2.5 bg-slate-50 border-t border-b border-slate-200 py-1 px-3 text-[10px] font-bold text-slate-700 uppercase">
          {montoEnLetras}
        </div>

        {/* Totales Fiscales */}
        <div className="mt-2.5 flex justify-end">
          <div className="w-64 space-y-1 text-[11px]">
            <div className="flex justify-between py-0.5">
              <span className="font-bold text-slate-700">GRAVADO</span>
              <span className="font-mono font-bold">{currencySymbol} {subtotalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="font-bold text-slate-700">I.G.V. 18%</span>
              <span className="font-mono font-bold">{currencySymbol} {igvAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between border-t-2 border-slate-900 pt-1 text-xs">
              <span className="font-black text-slate-900">TOTAL</span>
              <span className="font-mono font-black text-slate-900">{currencySymbol} {totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        {/* Bloque Comercial con Campos Editables */}
        <div className="avoid-break mt-4 border-t border-slate-300 pt-3 text-[10px] space-y-1.5 text-slate-700">
          <div className="grid grid-cols-12 gap-y-1 gap-x-2 items-center">
            
            {/* Plazo de Entrega Editable */}
            <div className="col-span-3 font-bold text-slate-900">PLAZO DE ENTREGA</div>
            <div className="col-span-9 font-medium">
              <input
                type="text"
                value={deliveryTime}
                onChange={(e) => setDeliveryTime(e.target.value)}
                className="w-full bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:outline-none print:border-none text-slate-800"
              />
            </div>

            {/* Plazo de Pago Editable */}
            <div className="col-span-3 font-bold text-slate-900">PLAZO DE PAGO</div>
            <div className="col-span-9 font-medium">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={paymentTerm}
                  onChange={(e) => handlePaymentTermChange(e.target.value)}
                  className="min-w-[200px] flex-1 max-w-xs bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:outline-none print:border-none text-slate-800 uppercase"
                />
                <div className="flex flex-wrap gap-1 print:hidden text-[10px]">
                  {['CONTADO', '15 DÍAS', '30 DÍAS', '45 DÍAS', '60 DÍAS'].map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => handlePaymentTermChange(term)}
                      className={`rounded px-2 py-0.5 border transition-all ${
                        paymentTerm.toUpperCase() === term
                          ? 'bg-[#1b5e54] text-white border-[#1b5e54] font-bold shadow-sm'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {term}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleMixedPaymentPreset(50, 30)}
                    className={`rounded px-2 py-0.5 border transition-all ${
                      isMixedPayment
                        ? 'bg-[#1b5e54] text-white border-[#1b5e54] font-bold shadow-sm'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    }`}
                    title="50% al Contado y 50% a Crédito 30 días"
                  >
                    50% Contado / 50% 30D
                  </button>
                </div>
              </div>
            </div>

            {/* Condición de Pago Editable */}
            <div className="col-span-3 font-bold text-slate-900">CONDICIÓN DE PAGO</div>
            <div className="col-span-9 font-bold text-slate-900 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={paymentCondition}
                onChange={(e) => {
                  const val = e.target.value;
                  setPaymentCondition(val);
                  const upper = val.toUpperCase().trim();
                  const parsedPct = parseCreditPctFromText(val);
                  if (parsedPct !== null) {
                    setCreditPct(parsedPct);
                  } else if (upper === 'CONTADO') {
                    handlePaymentTermChange('CONTADO');
                  } else if (upper.includes('CRÉDITO') || upper.includes('CREDITO')) {
                    setCreditPct(100);
                  }
                }}
                className="min-w-[200px] flex-1 max-w-xs bg-transparent border-b border-dashed border-slate-300 hover:border-slate-800 focus:outline-none print:border-none text-slate-900 font-bold uppercase"
              />
              <div className="flex flex-wrap gap-1 print:hidden text-[10px]">
                <button
                  type="button"
                  onClick={() => handlePaymentTermChange('CONTADO')}
                  className={`rounded px-2.5 py-0.5 border transition-all ${
                    isContado ? 'bg-emerald-700 text-white border-emerald-700 font-bold' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  Contado
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const currentDays = parseDaysFromTerm(paymentTerm);
                    handlePaymentTermChange(currentDays > 0 ? `${currentDays} DÍAS` : '30 DÍAS');
                  }}
                  className={`rounded px-2.5 py-0.5 border transition-all ${
                    !isContado && !isMixedPayment ? 'bg-[#1b5e54] text-white border-[#1b5e54] font-bold' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  Crédito
                </button>
                <button
                  type="button"
                  onClick={() => handleMixedPaymentPreset(50, parseDaysFromTerm(paymentTerm) || 30)}
                  className={`rounded px-2.5 py-0.5 border transition-all ${
                    isMixedPayment ? 'bg-[#1b5e54] text-white border-[#1b5e54] font-bold' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  50% Contado / 50% Crédito
                </button>
              </div>
            </div>

            {/* Detalle Crédito (Solo si NO es CONTADO puro) */}
            {!isContado && (
              <>
                <div className="col-span-3 font-bold text-slate-900 self-start pt-0.5">DETALLE CRÉDITO</div>
                <div className="col-span-9 space-y-0.5 text-[10px]">
                  <div className="flex flex-wrap items-center gap-3">
                    <p>NÚMERO DE CUOTAS: 1</p>
                    <label className="inline-flex items-center gap-1 text-[9.5px] text-slate-500 print:hidden">
                      <span>% Crédito:</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={creditPct}
                        onChange={(e) => {
                          const pct = Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 100));
                          setCreditPct(pct);
                        }}
                        className="w-12 rounded border border-slate-300 px-1 py-0.5 text-center font-mono font-bold text-slate-800"
                      />
                      <span>%</span>
                    </label>
                  </div>
                  <p className="font-bold">
                    MONTO NETO PENDIENTE DE PAGO: {currencySymbol} {pendingCreditAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    {isMixedPayment && (
                      <span className="ml-1.5 font-normal text-slate-500">
                        ({creditPct}% del total; {100 - creditPct}% al contado: {currencySymbol} {(totalAmount - pendingCreditAmount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                      </span>
                    )}
                  </p>
                  <p>
                    1- FECHA DE VENCIMIENTO: {dueDate} MONTO: {pendingCreditAmount.toFixed(2)} {currency.toUpperCase()}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Cuentas Bancarias Oficiales Bicode Control */}
          <div className="mt-3 pt-2 border-t border-slate-200">
            <span className="font-bold text-slate-900 block mb-1">CUENTAS BANCARIAS</span>
            <div className="space-y-0.5 font-mono text-[9.5px] text-slate-600">
              <p>Cuenta Soles BCP : Cuenta Nro.: 191-97813480-0-92 CCI: 00219119781348009255</p>
              <p>Cuenta Soles Scotiabank : Cuenta Nro.: 207-0381237</p>
              <p>Cuenta Dólares Scotiabank Nro.: 207-0627772 CCI: 009-017-212070627772-54</p>
              <p>Cuenta Detracciones Soles BN Nro.: 00-048-075703</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="avoid-break mt-3 border-t pt-1.5 text-center text-[9px] text-slate-400">
          Documento emitido desde www.bicodecontrol.com | Cotizador QuickQuote Industrial
        </div>
      </div>
    </div>
  );
}
