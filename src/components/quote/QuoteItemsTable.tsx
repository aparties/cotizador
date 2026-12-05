'use client';

import { useState, useRef } from 'react';
import { CalculatedItem, RawItemInput, MARGIN_PROFILES, CalculationOrigin } from '@/services/pricing-engine';
import { Trash2, Plus, Percent, List, ListOrdered, ImagePlus, X, FileText, ChevronUp } from 'lucide-react';
import { ProductAutocomplete } from './ProductAutocomplete';
import { classifySunatTariff } from '@/utils/sunat-tariffs';

type Props = {
  rawItems: RawItemInput[];
  calculatedItems: CalculatedItem[];
  onUpdateItem: (id: string, updates: Partial<RawItemInput>) => void;
  onDeleteItem: (id: string) => void;
  onAddItem: () => void;
  onApplyBulkMargin: (marginPct: number) => void;
  onDeductIgvFromCosts?: () => void;
  origin?: CalculationOrigin;
  exchangeRatePen?: number;
  costCurrency?: 'USD' | 'PEN';
  onCostCurrencyChange?: (curr: 'USD' | 'PEN') => void;
};

export function QuoteItemsTable({
  rawItems,
  calculatedItems,
  onUpdateItem,
  onDeleteItem,
  onAddItem,
  onApplyBulkMargin,
  onDeductIgvFromCosts,
  origin = 'IMPORTACION',
  exchangeRatePen = 3.765,
  costCurrency = 'USD',
  onCostCurrencyChange,
}: Props) {
  const [customMarkup, setCustomMarkup] = useState('');
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const toggleDetails = (id: string) => {
    setExpandedDetails((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const formatListLines = (text: string, mode: 'bullets' | 'numbers'): string => {
    if (!text.trim()) {
      return mode === 'bullets' ? '• ' : '1. ';
    }
    const lines = text.split('\n');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    if (mode === 'bullets') {
      const allBulleted = nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*[•\-*]\s/.test(l));
      return lines
        .map((l) => {
          const stripped = l.replace(/^\s*(?:[•\-*]|\d+\.)\s*/, '');
          if (!stripped.trim() && !l.trim()) return '';
          return allBulleted ? stripped : `• ${stripped}`;
        })
        .join('\n');
    } else {
      const allNumbered = nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*\d+\.\s/.test(l));
      let counter = 1;
      return lines
        .map((l) => {
          const stripped = l.replace(/^\s*(?:[•\-*]|\d+\.)\s*/, '');
          if (!stripped.trim() && !l.trim()) return '';
          return allNumbered ? stripped : `${counter++}. ${stripped}`;
        })
        .join('\n');
    }
  };

  const handleDetailsKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    itemId: string,
    currentVal: string
  ) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const before = currentVal.slice(0, start);
    const after = currentVal.slice(end);
    const currentLine = before.split('\n').pop() || '';

    const bulletMatch = currentLine.match(/^(\s*[•\-*]\s)(.*)$/);
    const numMatch = currentLine.match(/^(\s*)(\d+)\.\s(.*)$/);

    if (bulletMatch) {
      e.preventDefault();
      if (!bulletMatch[2].trim()) {
        // Empty bullet line -> remove bullet prefix
        const newBefore = before.slice(0, before.length - currentLine.length);
        const next = newBefore + after;
        onUpdateItem(itemId, { additionalDetails: next });
        setTimeout(() => {
          target.selectionStart = target.selectionEnd = newBefore.length;
        }, 0);
      } else {
        const insertion = `\n${bulletMatch[1]}`;
        const next = before + insertion + after;
        onUpdateItem(itemId, { additionalDetails: next });
        setTimeout(() => {
          target.selectionStart = target.selectionEnd = start + insertion.length;
        }, 0);
      }
    } else if (numMatch) {
      e.preventDefault();
      if (!numMatch[3].trim()) {
        const newBefore = before.slice(0, before.length - currentLine.length);
        const next = newBefore + after;
        onUpdateItem(itemId, { additionalDetails: next });
        setTimeout(() => {
          target.selectionStart = target.selectionEnd = newBefore.length;
        }, 0);
      } else {
        const nextNum = parseInt(numMatch[2], 10) + 1;
        const insertion = `\n${numMatch[1]}${nextNum}. `;
        const next = before + insertion + after;
        onUpdateItem(itemId, { additionalDetails: next });
        setTimeout(() => {
          target.selectionStart = target.selectionEnd = start + insertion.length;
        }, 0);
      }
    }
  };

  const handleImageUpload = (itemId: string, file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const MAX_SIZE = 140;
        let { width, height } = img;
        if (width > MAX_SIZE || height > MAX_SIZE) {
          if (width > height) {
            height = Math.round((height * MAX_SIZE) / width);
            width = MAX_SIZE;
          } else {
            width = Math.round((width * MAX_SIZE) / height);
            height = MAX_SIZE;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed =
            file.type === 'image/png'
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', 0.82);
          onUpdateItem(itemId, { imageUrl: compressed });
        } else {
          onUpdateItem(itemId, { imageUrl: dataUrl });
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleApplyCustom = () => {
    const val = parseFloat(customMarkup);
    if (!isNaN(val) && val >= 0) {
      onApplyBulkMargin(val);
    }
  };
  return (
    <div className="rounded-[40px] border border-[#1d4034] bg-[#143028] p-6 shadow-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-white">Partidas / Repuestos ({rawItems.length})</span>
          <div className="flex items-center gap-1.5 rounded-full bg-[#081a14] p-1 border border-[#1d4034]">
            <span className="px-2 text-[10px] font-semibold text-[#57cc99] uppercase">Markup Masivo:</span>
            <button
              type="button"
              onClick={() => onApplyBulkMargin(MARGIN_PROFILES.DISTRIBUIDOR.markup)}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#a8b5b0] hover:bg-[#57cc99]/20 hover:text-white"
            >
              Lote 30%
            </button>
            <button
              type="button"
              onClick={() => onApplyBulkMargin(MARGIN_PROFILES.CLIENTE_FINAL.markup)}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#a8b5b0] hover:bg-[#57cc99]/20 hover:text-white"
            >
              Estándar 45%
            </button>
            <button
              type="button"
              onClick={() => onApplyBulkMargin(MARGIN_PROFILES.CRITICO_STOCK.markup)}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#a8b5b0] hover:bg-[#57cc99]/20 hover:text-white transition-colors"
            >
              Crítico 65%
            </button>

            {/* Campo Custom para otro porcentaje */}
            <div className="flex items-center gap-1 border-l border-[#1d4034] pl-2 pr-1">
              <span className="text-[10px] font-semibold text-[#a8b5b0]">Custom:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step="any"
                  placeholder="%"
                  value={customMarkup}
                  onChange={(e) => setCustomMarkup(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyCustom();
                    }
                  }}
                  className="w-14 rounded-full bg-[#143028] border border-[#1d4034] px-2 py-0.5 text-center font-mono text-[11px] font-bold text-white placeholder-emerald-100/30 focus:border-[#57cc99] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyCustom}
                  className="rounded-full bg-[#57cc99] px-2.5 py-0.5 text-[10px] font-bold text-[#0b241c] hover:bg-[#80ed99] transition-all"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {onDeductIgvFromCosts && (
            <button
              type="button"
              onClick={onDeductIgvFromCosts}
              className="flex items-center gap-1.5 rounded-full bg-[#081a14] border border-amber-500/40 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 hover:text-white transition-all shadow-sm"
              title="Divide los costos actuales entre 1.18 para descontar el IGV de compra y calcular el margen sobre el costo neto real"
            >
              <Percent className="h-3.5 w-3.5 text-amber-400" /> Descontar IGV 18% (÷ 1.18)
            </button>
          )}

          <button
            type="button"
            onClick={onAddItem}
            className="flex items-center gap-1.5 rounded-full bg-[#081a14] border border-[#1d4034] px-4 py-2 text-xs font-bold text-[#57cc99] hover:bg-[#57cc99]/20"
          >
            <Plus className="h-4 w-4" /> Agregar Fila
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1d4034] text-[11px] font-semibold uppercase text-[#57cc99]">
              <th className="pb-3 pl-2 w-48">Part Number (Autocompleta)</th>
              <th className="pb-3">Descripción Técnica</th>
              <th className="pb-3 text-center w-20">Cant.</th>
              <th className="pb-3 w-36">
                <div className="flex items-center justify-between pr-2">
                  <span title={origin === 'NACIONAL' ? 'Costo de Compra Local' : 'Costo FOB Unitario'}>
                    {origin === 'NACIONAL' ? 'Costo Local' : 'Costo FOB'}
                  </span>
                  {onCostCurrencyChange && (
                    <div className="flex rounded-lg bg-[#081a14] p-0.5 border border-[#1d4034] ml-1">
                      <button
                        type="button"
                        onClick={() => onCostCurrencyChange('USD')}
                        className={`px-1.5 py-0.5 text-[9px] font-bold rounded transition-colors ${
                          costCurrency === 'USD'
                            ? 'bg-[#57cc99] text-[#0b241c]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                        title="Ver y editar costos en Dólares ($)"
                      >
                        $
                      </button>
                      <button
                        type="button"
                        onClick={() => onCostCurrencyChange('PEN')}
                        className={`px-1.5 py-0.5 text-[9px] font-bold rounded transition-colors ${
                          costCurrency === 'PEN'
                            ? 'bg-[#57cc99] text-[#0b241c]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                        title="Ver y editar costos en Soles (S/.)"
                      >
                        S/
                      </button>
                    </div>
                  )}
                </div>
              </th>
              <th className="pb-3 w-20">Arancel</th>
              <th className="pb-3 w-28">Landed Unit</th>
              <th className="pb-3 w-24">% Margen</th>
              <th className="pb-3 w-28 text-right">P. Venta Net</th>
              <th className="pb-3 w-28 text-right pr-2">Total Net</th>
              <th className="pb-3 w-10 text-center"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1d4034]/60">
            {calculatedItems.map((calc) => {
              const raw = rawItems.find((r) => r.id === calc.id);
              if (!raw) return null;

              const itemCurrency =
                raw.currencyCost || costCurrency || (origin === 'NACIONAL' ? 'PEN' : 'USD');
              const rate = exchangeRatePen || 3.765;

              const displayVal =
                itemCurrency === 'PEN'
                  ? raw.baseUnitCostPen !== undefined
                    ? raw.baseUnitCostPen === 0
                      ? ''
                      : raw.baseUnitCostPen
                    : raw.baseUnitCostUsd === 0
                    ? ''
                    : Number((raw.baseUnitCostUsd * rate).toFixed(2))
                  : raw.baseUnitCostUsd === 0
                  ? ''
                  : raw.baseUnitCostUsd;

              return (
                <tr key={calc.id} className="group hover:bg-[#081a14]/40 transition-colors">
                  <td className="py-2.5 pl-2 align-top">
                    <ProductAutocomplete
                      value={raw.partNumber}
                      onChange={(val) => {
                        const tariff = classifySunatTariff(val, raw.description);
                        onUpdateItem(calc.id, {
                          partNumber: val,
                          adValoremRate: tariff.adValoremRate,
                          hsCode: tariff.hsCode,
                        });
                      }}
                      onSelectProduct={(p) => {
                        const tariff = classifySunatTariff(p.partNumber, p.description);
                        onUpdateItem(calc.id, {
                          partNumber: p.partNumber,
                          description: p.description,
                          adValoremRate: tariff.adValoremRate,
                          hsCode: tariff.hsCode,
                          ...(p.price > 0 ? { baseUnitCostUsd: p.price } : {}),
                        });
                      }}
                    />
                  </td>

                  <td className="py-2.5 align-top">
                    <input
                      type="text"
                      value={raw.description}
                      onChange={(e) => {
                        const newDesc = e.target.value;
                        const tariff = classifySunatTariff(raw.partNumber, newDesc);
                        onUpdateItem(calc.id, {
                          description: newDesc,
                          adValoremRate: tariff.adValoremRate,
                          hsCode: tariff.hsCode,
                        });
                      }}
                      className="w-full min-w-[200px] rounded-xl border border-transparent bg-transparent px-2 py-1 text-slate-300 hover:border-[#1d4034] focus:border-[#57cc99] focus:bg-[#081a14] focus:outline-none"
                    />

                    {/* Opciones por fila: Detalles adicionales + Imagen pequeña */}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1">
                      <button
                        type="button"
                        onClick={() => toggleDetails(calc.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border transition-colors ${
                          raw.additionalDetails?.trim()
                            ? 'border-[#57cc99]/50 bg-[#57cc99]/15 text-[#57cc99]'
                            : 'border-[#1d4034] bg-[#081a14]/70 text-[#a8b5b0] hover:border-[#57cc99]/40 hover:text-white'
                        }`}
                        title="Agregar o editar detalles adicionales (lista con viñetas o números)"
                      >
                        <FileText className="h-2.5 w-2.5" />
                        {expandedDetails[calc.id]
                          ? 'Ocultar detalles'
                          : raw.additionalDetails?.trim()
                          ? 'Editar detalles'
                          : '+ Detalles'}
                      </button>

                      <input
                        ref={(el) => {
                          fileInputRefs.current[calc.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleImageUpload(calc.id, file);
                          }
                          e.target.value = '';
                        }}
                      />

                      {raw.imageUrl ? (
                        <div className="inline-flex items-center gap-1 rounded-full border border-[#57cc99]/40 bg-[#081a14] pl-1 pr-1.5 py-0.5">
                          <img
                            src={raw.imageUrl}
                            alt="Miniatura"
                            onClick={() => fileInputRefs.current[calc.id]?.click()}
                            className="h-5 w-5 rounded-full object-cover cursor-pointer border border-[#1d4034]"
                            title="Clic para cambiar imagen"
                          />
                          <button
                            type="button"
                            onClick={() => onUpdateItem(calc.id, { imageUrl: '' })}
                            className="text-[#a8b5b0] hover:text-rose-400 transition-colors"
                            title="Quitar imagen"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => fileInputRefs.current[calc.id]?.click()}
                          className="inline-flex items-center gap-1 rounded-full border border-[#1d4034] bg-[#081a14]/70 px-2 py-0.5 text-[10px] font-medium text-[#a8b5b0] hover:border-[#57cc99]/40 hover:text-white transition-colors"
                          title="Adjuntar imagen pequeña a esta fila"
                        >
                          <ImagePlus className="h-2.5 w-2.5" /> + Imagen
                        </button>
                      )}
                    </div>

                    {expandedDetails[calc.id] && (
                      <div className="mt-1.5 rounded-xl border border-[#1d4034] bg-[#081a14] p-2 shadow-inner">
                        <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[#1d4034]/70 pb-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateItem(calc.id, {
                                  additionalDetails: formatListLines(raw.additionalDetails || '', 'bullets'),
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#1d4034] bg-[#143028] px-1.5 py-0.5 text-[10px] font-semibold text-[#a8b5b0] hover:border-[#57cc99] hover:text-white transition-colors"
                              title="Aplicar o quitar viñetas (•)"
                            >
                              <List className="h-3 w-3 text-[#57cc99]" /> Viñetas
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateItem(calc.id, {
                                  additionalDetails: formatListLines(raw.additionalDetails || '', 'numbers'),
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#1d4034] bg-[#143028] px-1.5 py-0.5 text-[10px] font-semibold text-[#a8b5b0] hover:border-[#57cc99] hover:text-white transition-colors"
                              title="Aplicar o quitar lista numerada (1. 2. 3.)"
                            >
                              <ListOrdered className="h-3 w-3 text-[#57cc99]" /> Números
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleDetails(calc.id)}
                            className="inline-flex items-center gap-0.5 text-[10px] text-[#a8b5b0] hover:text-white"
                          >
                            <ChevronUp className="h-3 w-3" /> Cerrar
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={raw.additionalDetails || ''}
                          onChange={(e) => onUpdateItem(calc.id, { additionalDetails: e.target.value })}
                          onKeyDown={(e) => handleDetailsKeyDown(e, calc.id, raw.additionalDetails || '')}
                          placeholder="Detalles adicionales (usa Viñetas o Números para listas; Enter continúa la lista)..."
                          className="w-full resize-y rounded-lg bg-transparent text-[11px] leading-relaxed text-slate-200 placeholder-slate-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 text-center align-top">
                    <input
                      type="number"
                      min={1}
                      value={raw.quantity}
                      onChange={(e) => onUpdateItem(calc.id, { quantity: parseInt(e.target.value) || 1 })}
                      className="w-16 rounded-xl border border-[#1d4034] bg-[#081a14] px-2 py-1 text-center font-mono font-bold text-white focus:border-[#57cc99] focus:outline-none"
                    />
                  </td>

                  <td className="py-2.5">
                    <div className="flex flex-col gap-0.5">
                      <div className="relative flex items-center">
                        <button
                          type="button"
                          onClick={() => {
                            const nextCurr = itemCurrency === 'PEN' ? 'USD' : 'PEN';
                            if (nextCurr === 'PEN') {
                              const penVal =
                                raw.baseUnitCostPen !== undefined
                                  ? raw.baseUnitCostPen
                                  : Number((raw.baseUnitCostUsd * rate).toFixed(2));
                              onUpdateItem(calc.id, { currencyCost: 'PEN', baseUnitCostPen: penVal });
                            } else {
                              onUpdateItem(calc.id, { currencyCost: 'USD' });
                            }
                          }}
                          className={`absolute left-1.5 z-10 rounded px-1 text-[10px] font-bold transition-all ${
                            itemCurrency === 'PEN'
                              ? 'bg-[#57cc99]/20 text-[#57cc99] hover:bg-[#57cc99]/40'
                              : 'bg-slate-700/50 text-slate-300 hover:bg-slate-700'
                          }`}
                          title={`Costo en ${itemCurrency === 'PEN' ? 'Soles (S/.)' : 'Dólares ($)'}. Clic para cambiar.`}
                        >
                          {itemCurrency === 'PEN' ? 'S/' : '$'}
                        </button>
                        <input
                          type="number"
                          step="any"
                          value={displayVal}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            if (itemCurrency === 'PEN') {
                              onUpdateItem(calc.id, {
                                baseUnitCostPen: val,
                                baseUnitCostUsd: Number((val / rate).toFixed(4)),
                                currencyCost: 'PEN',
                              });
                            } else {
                              onUpdateItem(calc.id, {
                                baseUnitCostUsd: val,
                                baseUnitCostPen: Number((val * rate).toFixed(2)),
                                currencyCost: 'USD',
                              });
                            }
                          }}
                          placeholder="0.00"
                          className="w-28 rounded-xl border border-[#1d4034] bg-[#081a14] pl-9 pr-2 py-1 font-mono text-white text-xs focus:border-[#57cc99] focus:outline-none"
                        />
                      </div>
                      <span className="text-[9px] font-mono text-[#a8b5b0] pl-1">
                        {itemCurrency === 'PEN'
                          ? raw.baseUnitCostUsd > 0
                            ? `≈ $${raw.baseUnitCostUsd.toFixed(2)} USD`
                            : ''
                          : raw.baseUnitCostUsd > 0
                          ? `≈ S/ ${(raw.baseUnitCostUsd * rate).toFixed(2)}`
                          : ''}
                      </span>
                    </div>
                  </td>

                  <td className="py-2.5">
                    {origin === 'NACIONAL' ? (
                      <div className="flex flex-col items-start gap-0.5">
                        <span className="rounded-lg border border-[#1d4034]/70 bg-[#081a14]/60 px-2 py-1 text-[11px] font-mono text-slate-400">
                          0%
                        </span>
                        <span className="text-[9px] font-mono text-[#57cc99]/70">
                          Local (Sin arancel)
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-start gap-0.5">
                        <select
                          value={raw.adValoremRate}
                          onChange={(e) => onUpdateItem(calc.id, { adValoremRate: parseFloat(e.target.value) })}
                          className="rounded-xl border border-[#1d4034] bg-[#081a14] px-2 py-1 text-xs text-white focus:outline-none"
                          title="Tasa Arancelaria Ad-Valorem SUNAT"
                        >
                          <option value={0}>0%</option>
                          <option value={6}>6%</option>
                          <option value={11}>11%</option>
                        </select>
                        <span
                          className="text-[9px] font-mono text-[#57cc99]/80 truncate max-w-[85px] cursor-help"
                          title={`Partida Arancelaria SUNAT: ${calc.hsCode}`}
                        >
                          {calc.hsCode}
                        </span>
                      </div>
                    )}
                  </td>

                  <td className="py-2.5">
                    <span className="font-mono font-semibold text-[#80ed99]">
                      ${calc.landedUnitCostUsd.toFixed(2)}
                    </span>
                    <span className="block text-[10px] text-[#a8b5b0]">
                      {origin === 'NACIONAL' ? 'compra local (sin flete)' : `flete: +$${calc.proratedFreightUnitUsd.toFixed(2)}`}
                    </span>
                  </td>

                  <td className="py-2.5">
                    <div className="relative">
                      <input
                        type="number"
                        value={raw.marginRatePct}
                        onChange={(e) => onUpdateItem(calc.id, { marginRatePct: parseFloat(e.target.value) || 0 })}
                        className="w-18 rounded-xl border border-[#1d4034] bg-[#081a14] pl-2 pr-5 py-1 font-mono font-bold text-white focus:border-[#57cc99] focus:outline-none"
                      />
                      <span className="absolute right-2 top-1.5 text-[10px] text-[#57cc99]">%</span>
                    </div>
                  </td>

                  <td className="py-2.5 text-right font-mono font-bold text-white">
                    ${calc.unitSalePriceNetUsd.toFixed(2)}
                  </td>

                  <td className="py-2.5 pr-2 text-right font-mono font-bold text-[#57cc99]">
                    ${calc.totalSalePriceNetUsd.toFixed(2)}
                  </td>

                  <td className="py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => onDeleteItem(calc.id)}
                      className="rounded-lg p-1.5 text-[#a8b5b0] hover:bg-rose-500/20 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

