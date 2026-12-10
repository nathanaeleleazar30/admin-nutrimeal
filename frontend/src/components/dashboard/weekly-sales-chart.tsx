'use client';

import React, { useState } from 'react';

export interface SalesChartItem {
  day: string;
  shortLabel?: string;
  dateLabel?: string;
  isToday?: boolean;
  diet: number;
  kantor: number;
  family: number;
  event: number;
  regularPortions?: number;
  subscriptionPortions?: number;
  revenue?: number;
  total: number;
}

export interface SalesByPeriod {
  Mingguan: SalesChartItem[];
  Bulanan: SalesChartItem[];
  Kuartal: SalesChartItem[];
}

export function WeeklySalesChart({
  data,
  salesByPeriod,
}: {
  data?: SalesChartItem[];
  salesByPeriod?: SalesByPeriod;
}) {
  const [activeTab, setActiveTab] = useState<'Mingguan' | 'Bulanan' | 'Kuartal'>('Mingguan');
  const [hoveredDay, setHoveredDay] = useState<SalesChartItem | null>(null);

  const fallbackWeekly: SalesChartItem[] = data || [
    { day: 'Sen', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
    { day: 'Sel', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
    { day: 'Rab', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
    { day: 'Kam', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
    { day: 'Jum', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
    { day: 'Sab', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
    { day: 'Min', diet: 0, kantor: 0, family: 0, event: 0, total: 0 },
  ];

  const chartData: SalesChartItem[] =
    (salesByPeriod && salesByPeriod[activeTab]) || fallbackWeekly;

  const maxTotal = Math.max(1, ...chartData.map((d) => d.total));

  const titleByTab: Record<'Mingguan' | 'Bulanan' | 'Kuartal', string> = {
    Mingguan: 'Laporan Ringkasan Penjualan Mingguan',
    Bulanan: 'Laporan Ringkasan Penjualan Bulanan',
    Kuartal: 'Laporan Ringkasan Penjualan Kuartal',
  };

  return (
    <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs flex flex-col justify-between h-full">
      {/* Header & Tabs */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{titleByTab[activeTab]}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Berdasarkan tanggal transaksi pelanggan Lunas (Waktu Indonesia Barat / Real-time)
            </p>
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg text-xs font-semibold self-start sm:self-auto">
            {(['Mingguan', 'Bulanan', 'Kuartal'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => {
                  setActiveTab(tab);
                  setHoveredDay(null);
                }}
                className={`px-3 py-1 rounded-md transition-all ${
                  activeTab === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 mt-4 text-[11px] font-medium text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-800"></span>
            <span>Menu Harian &amp; Diet</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
            <span>Paket Kantor</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-700"></span>
            <span>Paket Family</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500"></span>
            <span>Prasmanan / Event</span>
          </div>
        </div>
      </div>

      {/* Chart Area */}
      <div className="mt-8 pt-4 pb-2 border-b border-slate-100 relative">
        {/* Tooltip when hovered */}
        {hoveredDay && (
          <div className="absolute top-0 right-4 bg-slate-900 text-white p-2.5 rounded-lg shadow-lg text-[11px] z-10 pointer-events-none animate-fadeIn">
            <p className="font-bold text-emerald-300">{hoveredDay.day}</p>
            <div className="space-y-0.5 mt-1 text-slate-300">
              <p>
                Total: <b className="text-white">{hoveredDay.total} porsi/item</b>
              </p>
              {hoveredDay.revenue !== undefined && (
                <p>
                  Omset: <b className="text-emerald-300">Rp {Number(hoveredDay.revenue).toLocaleString('id-ID')}</b>
                </p>
              )}
              {(hoveredDay.regularPortions !== undefined ||
                hoveredDay.subscriptionPortions !== undefined) && (
                <p>
                  Menu Biasa: {hoveredDay.regularPortions ?? 0} &bull; Langganan:{' '}
                  {hoveredDay.subscriptionPortions ?? 0}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Grid lines */}
        <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-20">
          <div className="border-b border-dashed border-slate-400 w-full"></div>
          <div className="border-b border-dashed border-slate-400 w-full"></div>
          <div className="border-b border-dashed border-slate-400 w-full"></div>
        </div>

        {/* Stacked Columns */}
        <div className="flex items-end justify-between gap-2 h-52 relative z-0 px-2">
          {chartData.map((item, idx) => {
            const isToday = Boolean(item.isToday || item.day.includes('Hari ini'));
            const totalHeightPercent = item.total > 0 ? Math.max(8, (item.total / maxTotal) * 100) : 0;

            const dietPercent = item.total > 0 ? (item.diet / item.total) * 100 : 0;
            const kantorPercent = item.total > 0 ? (item.kantor / item.total) * 100 : 0;
            const familyPercent = item.total > 0 ? (item.family / item.total) * 100 : 0;
            const eventPercent = item.total > 0 ? (item.event / item.total) * 100 : 0;

            const primaryLabel = item.shortLabel || item.day.split(' ')[0];
            const secondaryLabel =
              item.dateLabel ||
              (item.day.includes('(') ? item.day.split('(')[1].split(')')[0] : '');

            return (
              <div
                key={idx}
                className="flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
                onMouseEnter={() => setHoveredDay(item)}
                onMouseLeave={() => setHoveredDay(null)}
              >
                {item.total > 0 && (
                  <span className="text-[10px] font-bold text-slate-600 mb-1">
                    {item.total}
                  </span>
                )}

                {/* Column Bar Container */}
                <div
                  className={`w-full max-w-[36px] rounded-t-md overflow-hidden flex flex-col-reverse transition-all duration-300 ${
                    isToday
                      ? 'ring-2 ring-emerald-500 ring-offset-2 shadow-md'
                      : 'hover:brightness-105'
                  }`}
                  style={{ height: `${totalHeightPercent}%` }}
                >
                  <div
                    style={{ height: `${eventPercent}%` }}
                    className="bg-slate-500 w-full"
                    title={`Event: ${item.event}`}
                  />
                  <div
                    style={{ height: `${familyPercent}%` }}
                    className="bg-amber-700 w-full"
                    title={`Family: ${item.family}`}
                  />
                  <div
                    style={{ height: `${kantorPercent}%` }}
                    className="bg-emerald-600 w-full"
                    title={`Kantor: ${item.kantor}`}
                  />
                  <div
                    style={{ height: `${dietPercent}%` }}
                    className="bg-emerald-800 w-full"
                    title={`Menu Harian / Diet: ${item.diet}`}
                  />
                </div>

                {/* Day / Period Label */}
                <div className="mt-3 text-center">
                  <span
                    className={`block text-[10px] leading-tight ${
                      isToday
                        ? 'font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded'
                        : 'text-slate-600 font-medium'
                    }`}
                  >
                    {primaryLabel}
                  </span>
                  {secondaryLabel && (
                    <span className="text-[9px] text-slate-400 block mt-0.5">
                      {secondaryLabel}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
