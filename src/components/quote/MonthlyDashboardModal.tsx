'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  getMonthlyDashboardStats,
  MonthlyStatBucket,
} from '@/services/quote-actions';
import {
  BarChart3,
  X,
  RefreshCw,
  TrendingUp,
  DollarSign,
  FileText,
  Percent,
  Building2,
  Calendar,
} from 'lucide-react';

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

const fmtUsd = (val: number) =>
  `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function MonthlyDashboardModal({ isOpen, onClose }: Props) {
  const [months, setMonths] = useState<MonthlyStatBucket[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | 'ALL'>('ALL');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchStats = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    const res = await getMonthlyDashboardStats();
    if (res.success) {
      setMonths(res.months);
      setYears(res.years);
      if (res.months.length > 0) {
        setSelectedMonthKey((prev) =>
          prev && res.months.some((m) => m.monthKey === prev) ? prev : res.months[0].monthKey
        );
      }
    } else {
      setErrorMsg(res.error || 'No se pudieron cargar las estadísticas.');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      fetchStats();
    }
  }, [isOpen]);

  const filteredMonths = useMemo(() => {
    if (selectedYear === 'ALL') return months;
    return months.filter((m) => m.year === selectedYear);
  }, [months, selectedYear]);

  // Orden cronológico (izq -> der) para el gráfico de barras
  const chartMonths = useMemo(
    () => [...filteredMonths].sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
    [filteredMonths]
  );

  const activeMonth = useMemo(() => {
    if (filteredMonths.length === 0) return null;
    return (
      filteredMonths.find((m) => m.monthKey === selectedMonthKey) || filteredMonths[0]
    );
  }, [filteredMonths, selectedMonthKey]);

  const periodTotals = useMemo(() => {
    const quotesCount = filteredMonths.reduce((acc, m) => acc + m.quotesCount, 0);
    const importacionCount = filteredMonths.reduce((acc, m) => acc + m.importacionCount, 0);
    const nacionalCount = filteredMonths.reduce((acc, m) => acc + m.nacionalCount, 0);
    const subtotalGravadoUsd = filteredMonths.reduce((acc, m) => acc + m.subtotalGravadoUsd, 0);
    const totalAmountUsd = filteredMonths.reduce((acc, m) => acc + m.totalAmountUsd, 0);
    const totalCostLandedUsd = filteredMonths.reduce((acc, m) => acc + m.totalCostLandedUsd, 0);
    const grossProfitUsd = filteredMonths.reduce((acc, m) => acc + m.grossProfitUsd, 0);
    const avgMarginPct =
      subtotalGravadoUsd > 0 ? (grossProfitUsd / subtotalGravadoUsd) * 100 : 0;
    return {
      quotesCount,
      importacionCount,
      nacionalCount,
      subtotalGravadoUsd,
      totalAmountUsd,
      totalCostLandedUsd,
      grossProfitUsd,
      avgMarginPct,
    };
  }, [filteredMonths]);

  const maxChartValue = useMemo(() => {
    const maxVal = chartMonths.reduce(
      (max, m) => Math.max(max, m.subtotalGravadoUsd, m.totalAmountUsd),
      0
    );
    return maxVal > 0 ? maxVal : 1;
  }, [chartMonths]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col rounded-[36px] border border-[#1d4034] bg-[#0f261f] p-6 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d4034] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#57cc99]/40 bg-[#57cc99]/20 text-[#57cc99]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Dashboard de Estadísticas por Mes
              </h2>
              <p className="text-xs text-[#a8b5b0]">
                Evolución mensual de proformas, ventas netas, costos landed y utilidad proyectada
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Filtro por Año */}
            {years.length > 0 && (
              <div className="flex items-center gap-1 rounded-full border border-[#1d4034] bg-[#081a14] p-1">
                <button
                  type="button"
                  onClick={() => setSelectedYear('ALL')}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    selectedYear === 'ALL'
                      ? 'bg-[#57cc99] text-[#0b241c]'
                      : 'text-[#a8b5b0] hover:text-white'
                  }`}
                >
                  Todos
                </button>
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setSelectedYear(y)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                      selectedYear === y
                        ? 'bg-[#57cc99] text-[#0b241c]'
                        : 'text-[#a8b5b0] hover:text-white'
                    }`}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={fetchStats}
              disabled={isLoading}
              className="rounded-full bg-[#081a14] border border-[#1d4034] p-2 text-[#57cc99] hover:bg-[#1d4034] transition-colors"
              title="Actualizar estadísticas"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-[#081a14] border border-[#1d4034] p-2 text-[#a8b5b0] hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="mt-4 flex-1 overflow-y-auto space-y-5 pr-1">
          {isLoading ? (
            <div className="py-16 text-center text-xs text-[#a8b5b0]">
              Calculando estadísticas mensuales desde Neon PostgreSQL...
            </div>
          ) : errorMsg ? (
            <div className="py-16 text-center text-xs text-rose-400">
              ⚠️ {errorMsg}
            </div>
          ) : filteredMonths.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#a8b5b0]">
              <Calendar className="mx-auto mb-2 h-8 w-8 text-[#57cc99]/40" />
              No hay cotizaciones guardadas para mostrar estadísticas.
            </div>
          ) : (
            <>
              {/* KPI Cards del Periodo */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#1d4034] bg-[#143028] p-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#a8b5b0]">
                    <span>Total Cotizado (Inc. IGV)</span>
                    <DollarSign className="h-4 w-4 text-[#57cc99]" />
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-black text-white">
                    {fmtUsd(periodTotals.totalAmountUsd)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#a8b5b0]">
                    En {filteredMonths.length}{' '}
                    {filteredMonths.length === 1 ? 'mes registrado' : 'meses registrados'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#1d4034] bg-[#143028] p-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#a8b5b0]">
                    <span>Venta Neta (Sin IGV)</span>
                    <TrendingUp className="h-4 w-4 text-[#80ed99]" />
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-black text-[#80ed99]">
                    {fmtUsd(periodTotals.subtotalGravadoUsd)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#a8b5b0]">
                    Costo Landed: {fmtUsd(periodTotals.totalCostLandedUsd)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#1d4034] bg-[#143028] p-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#a8b5b0]">
                    <span>Utilidad Bruta</span>
                    <Percent className="h-4 w-4 text-[#57cc99]" />
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-black text-[#57cc99]">
                    {fmtUsd(periodTotals.grossProfitUsd)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#a8b5b0]">
                    Margen promedio:{' '}
                    <span className="font-mono font-bold text-white">
                      {periodTotals.avgMarginPct.toFixed(1)}%
                    </span>
                  </p>
                </div>

                <div className="rounded-2xl border border-[#1d4034] bg-[#143028] p-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-[#a8b5b0]">
                    <span>Proformas Emitidas</span>
                    <FileText className="h-4 w-4 text-[#57cc99]" />
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-black text-white">
                    {periodTotals.quotesCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#a8b5b0]">
                    Importación: <span className="text-white font-semibold">{periodTotals.importacionCount}</span> · Nacional:{' '}
                    <span className="text-white font-semibold">{periodTotals.nacionalCount}</span>
                  </p>
                </div>
              </div>

              {/* Gráfico de Barras Mensual */}
              <div className="rounded-3xl border border-[#1d4034] bg-[#143028] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                      Comparativa Mensual (USD)
                    </h3>
                    <p className="text-[11px] text-[#a8b5b0]">
                      Haz clic en cualquier mes para ver su detalle de clientes y proformas
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-[11px]">
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#57cc99]" />
                      Venta Neta
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#80ed99]/50 border border-[#80ed99]" />
                      Utilidad Bruta
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto pb-2">
                  <div className="flex h-52 min-w-[480px] items-end gap-3 border-b border-[#1d4034] px-2 pt-6">
                    {chartMonths.map((m) => {
                      const netHeightPct = Math.max(
                        4,
                        Math.round((m.subtotalGravadoUsd / maxChartValue) * 100)
                      );
                      const profitHeightPct = Math.max(
                        m.grossProfitUsd > 0 ? 4 : 0,
                        Math.round((m.grossProfitUsd / maxChartValue) * 100)
                      );
                      const isSelected = activeMonth?.monthKey === m.monthKey;

                      return (
                        <button
                          key={m.monthKey}
                          type="button"
                          onClick={() => setSelectedMonthKey(m.monthKey)}
                          className={`group flex flex-1 flex-col items-center justify-end h-full rounded-t-xl px-1.5 pt-2 transition-colors ${
                            isSelected ? 'bg-[#081a14]/80 ring-1 ring-[#57cc99]/50' : 'hover:bg-[#081a14]/40'
                          }`}
                          title={`${m.label}: Venta Neta ${fmtUsd(m.subtotalGravadoUsd)} | Utilidad ${fmtUsd(m.grossProfitUsd)}`}
                        >
                          <div className="flex w-full max-w-[56px] items-end justify-center gap-1 h-36">
                            <div
                              style={{ height: `${netHeightPct}%` }}
                              className="w-1/2 rounded-t-md bg-[#57cc99] transition-all group-hover:brightness-110"
                            />
                            <div
                              style={{ height: `${profitHeightPct}%` }}
                              className="w-1/2 rounded-t-md bg-[#80ed99]/40 border border-[#80ed99]/70 transition-all group-hover:bg-[#80ed99]/60"
                            />
                          </div>
                          <div className="mt-2 pb-1.5 text-center">
                            <span
                              className={`block text-[11px] font-bold ${
                                isSelected ? 'text-[#57cc99]' : 'text-slate-300'
                              }`}
                            >
                              {m.label}
                            </span>
                            <span className="block font-mono text-[9px] text-[#a8b5b0]">
                              {m.quotesCount} cot.
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Tabla Mensual + Detalle del Mes Seleccionado */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Tabla por Mes */}
                <div className="rounded-3xl border border-[#1d4034] bg-[#143028] p-5 lg:col-span-7">
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-white">
                    Resumen por Mes
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1d4034] text-[10px] font-semibold uppercase text-[#57cc99]">
                          <th className="pb-2 pl-2">Mes</th>
                          <th className="pb-2 text-center">Proformas</th>
                          <th className="pb-2 text-right">Costo Landed</th>
                          <th className="pb-2 text-right">Venta Neta</th>
                          <th className="pb-2 text-right">Total Inc. IGV</th>
                          <th className="pb-2 text-right">Utilidad</th>
                          <th className="pb-2 pr-2 text-right">Margen</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1d4034]/60">
                        {filteredMonths.map((m) => {
                          const isSelected = activeMonth?.monthKey === m.monthKey;
                          return (
                            <tr
                              key={m.monthKey}
                              onClick={() => setSelectedMonthKey(m.monthKey)}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#57cc99]/15 text-white'
                                  : 'hover:bg-[#081a14]/50 text-slate-300'
                              }`}
                            >
                              <td className="py-2.5 pl-2 font-bold">
                                <span className={isSelected ? 'text-[#57cc99]' : 'text-white'}>
                                  {m.label}
                                </span>
                              </td>
                              <td className="py-2.5 text-center font-mono">
                                <span className="rounded-full bg-[#081a14] px-2 py-0.5 text-[10px] font-bold text-slate-200 border border-[#1d4034]">
                                  {m.quotesCount}
                                </span>
                              </td>
                              <td className="py-2.5 text-right font-mono text-slate-400">
                                {fmtUsd(m.totalCostLandedUsd)}
                              </td>
                              <td className="py-2.5 text-right font-mono font-semibold text-white">
                                {fmtUsd(m.subtotalGravadoUsd)}
                              </td>
                              <td className="py-2.5 text-right font-mono text-slate-300">
                                {fmtUsd(m.totalAmountUsd)}
                              </td>
                              <td className="py-2.5 text-right font-mono font-bold text-[#80ed99]">
                                {fmtUsd(m.grossProfitUsd)}
                              </td>
                              <td className="py-2.5 pr-2 text-right font-mono font-bold text-[#57cc99]">
                                {m.avgMarginPct.toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Detalle del Mes Seleccionado */}
                <div className="rounded-3xl border border-[#1d4034] bg-[#143028] p-5 lg:col-span-5 flex flex-col gap-4">
                  {activeMonth && (
                    <>
                      <div className="flex items-center justify-between border-b border-[#1d4034] pb-2.5">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#57cc99]">
                            Detalle del Mes
                          </span>
                          <h3 className="text-sm font-bold text-white">{activeMonth.label}</h3>
                        </div>
                        <div className="text-right font-mono">
                          <span className="block text-xs font-bold text-[#80ed99]">
                            {fmtUsd(activeMonth.totalAmountUsd)}
                          </span>
                          <span className="text-[10px] text-[#a8b5b0]">
                            {activeMonth.quotesCount} proformas
                          </span>
                        </div>
                      </div>

                      {/* Top Clientes del Mes */}
                      <div>
                        <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#a8b5b0]">
                          <Building2 className="h-3.5 w-3.5 text-[#57cc99]" /> Top Clientes ({activeMonth.label})
                        </h4>
                        <div className="space-y-1.5">
                          {activeMonth.topClients.map((c) => (
                            <div
                              key={c.clientRuc || c.clientBusinessName}
                              className="flex items-center justify-between rounded-xl border border-[#1d4034]/70 bg-[#081a14]/70 px-3 py-2 text-[11px]"
                            >
                              <div className="min-w-0 pr-2">
                                <p className="truncate font-semibold text-slate-200">
                                  {c.clientBusinessName}
                                </p>
                                <p className="font-mono text-[10px] text-[#a8b5b0]">
                                  {c.quotesCount} {c.quotesCount === 1 ? 'proforma' : 'proformas'}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono font-bold text-[#57cc99]">
                                {fmtUsd(c.totalUsd)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Lista de Proformas del Mes */}
                      <div>
                        <h4 className="mb-2 text-[11px] font-bold uppercase text-[#a8b5b0]">
                          Proformas de {activeMonth.label}
                        </h4>
                        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                          {activeMonth.quotes.map((q) => (
                            <div
                              key={q.id}
                              className="flex items-center justify-between rounded-xl border border-[#1d4034]/60 bg-[#081a14]/50 px-3 py-1.5 text-[11px]"
                            >
                              <div className="min-w-0 pr-2">
                                <span className="font-mono font-bold text-white">{q.code}</span>
                                <span className="ml-2 text-[10px] text-[#a8b5b0] truncate">
                                  {q.clientBusinessName}
                                </span>
                              </div>
                              <span className="shrink-0 font-mono font-semibold text-[#80ed99]">
                                {fmtUsd(q.totalAmountUsd)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
