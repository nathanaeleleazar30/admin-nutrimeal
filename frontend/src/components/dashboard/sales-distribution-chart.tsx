'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { ChevronDown } from 'lucide-react';

type PeriodOption = 'Hari' | 'Minggu' | 'Bulan' | 'Tahun';

interface OrderRecord {
  id: string;
  portionsCount?: number;
  totalPrice?: number;
  status?: string;
  paymentStatus?: string;
  createdAt?: string;
}

interface ChartBucket {
  label: string;
  fullName: string;
  portions: number;
  revenue: number;
  revenueDisplay: string;
  heightPercent: number;
}

const ID_DAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ID_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatRevenueShort(amount: number): string {
  if (amount <= 0) return 'Rp 0';
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    return `Rp ${jt % 1 === 0 ? jt.toFixed(0) : jt.toFixed(1)} Jt`;
  }
  if (amount >= 1_000) {
    const rb = Math.round(amount / 1_000);
    return `Rp ${rb} Rb`;
  }
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function toWibDate(dateInput?: string | Date): Date {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + 7 * 3600 * 1000);
  return new Date(d.getTime() + 7 * 3600 * 1000);
}

function getWibYmd(wibDate: Date): string {
  const y = wibDate.getUTCFullYear();
  const m = String(wibDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wibDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SalesDistributionChart() {
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('Hari');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeIdx, setActiveIdx] = useState<number>(6);

  useEffect(() => {
    async function loadOrders() {
      try {
        const res = await fetch('/api/orders', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            setOrders(json.data);
          }
        }
      } catch {
        // Biarkan kosong jika gagal terhubung
      }
    }
    loadOrders();
  }, []);

  const confirmedOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'Dibatalkan' &&
          o.status !== 'Menunggu Pembayaran' &&
          (o.paymentStatus === 'Lunas' || o.paymentStatus === 'COD')
      ),
    [orders]
  );

  const { buckets, yLabels } = useMemo(() => {
    const nowWib = toWibDate();
    const rawBuckets: Array<{
      key: string;
      label: string;
      fullName: string;
      portions: number;
      revenue: number;
    }> = [];

    if (selectedPeriod === 'Hari') {
      // 5 hari operasional terakhir (Senin - Jumat, mengecualikan Sabtu & Minggu)
      const weekdayDates: Date[] = [];
      let offset = 0;
      while (weekdayDates.length < 5 && offset < 14) {
        const d = new Date(nowWib.getTime() - offset * 24 * 3600 * 1000);
        const dayIdx = d.getUTCDay(); // 0=Min, 6=Sab
        if (dayIdx !== 0 && dayIdx !== 6) {
          weekdayDates.unshift(d);
        }
        offset += 1;
      }
      for (const d of weekdayDates) {
        const ymd = getWibYmd(d);
        const dayShort = ID_DAYS_SHORT[d.getUTCDay()];
        const dateNum = d.getUTCDate();
        const monthShort = ID_MONTHS_SHORT[d.getUTCMonth()];
        rawBuckets.push({
          key: ymd,
          label: `${dayShort} ${dateNum}`,
          fullName: `${dayShort}, ${dateNum} ${monthShort} ${d.getUTCFullYear()}`,
          portions: 0,
          revenue: 0,
        });
      }
      for (const o of confirmedOrders) {
        const ymd = getWibYmd(toWibDate(o.createdAt));
        const target = rawBuckets.find((b) => b.key === ymd);
        if (target) {
          target.portions += Number(o.portionsCount || 1);
          target.revenue += Number(o.totalPrice || 0);
        }
      }
    } else if (selectedPeriod === 'Minggu') {
      // 4 minggu terakhir (Minggu 1..4)
      for (let w = 3; w >= 0; w -= 1) {
        const end = new Date(nowWib.getTime() - w * 7 * 24 * 3600 * 1000);
        const start = new Date(end.getTime() - 6 * 24 * 3600 * 1000);
        const startYmd = getWibYmd(start);
        const endYmd = getWibYmd(end);
        const label = w === 0 ? 'Minggu Ini' : `${start.getUTCDate()}-${end.getUTCDate()} ${ID_MONTHS_SHORT[end.getUTCMonth()]}`;
        rawBuckets.push({
          key: `${startYmd}..${endYmd}`,
          label,
          fullName: `${start.getUTCDate()} ${ID_MONTHS_SHORT[start.getUTCMonth()]} - ${end.getUTCDate()} ${ID_MONTHS_SHORT[end.getUTCMonth()]} ${end.getUTCFullYear()}`,
          portions: 0,
          revenue: 0,
        });
      }
      for (const o of confirmedOrders) {
        const ymd = getWibYmd(toWibDate(o.createdAt));
        for (const b of rawBuckets) {
          const [startYmd, endYmd] = b.key.split('..');
          if (ymd >= startYmd && ymd <= endYmd) {
            b.portions += Number(o.portionsCount || 1);
            b.revenue += Number(o.totalPrice || 0);
            break;
          }
        }
      }
    } else if (selectedPeriod === 'Bulan') {
      // 8 bulan terakhir
      const curY = nowWib.getUTCFullYear();
      const curM = nowWib.getUTCMonth();
      for (let i = 7; i >= 0; i -= 1) {
        const dt = new Date(Date.UTC(curY, curM - i, 1));
        const y = dt.getUTCFullYear();
        const m = dt.getUTCMonth();
        const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
        rawBuckets.push({
          key: ym,
          label: ID_MONTHS_SHORT[m],
          fullName: `${ID_MONTHS_FULL[m]} ${y}`,
          portions: 0,
          revenue: 0,
        });
      }
      for (const o of confirmedOrders) {
        const d = toWibDate(o.createdAt);
        const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const target = rawBuckets.find((b) => b.key === ym);
        if (target) {
          target.portions += Number(o.portionsCount || 1);
          target.revenue += Number(o.totalPrice || 0);
        }
      }
    } else {
      // Per Tahun (3 tahun terakhir)
      const curY = nowWib.getUTCFullYear();
      for (let y = curY - 2; y <= curY; y += 1) {
        rawBuckets.push({
          key: String(y),
          label: String(y),
          fullName: `Tahun ${y}`,
          portions: 0,
          revenue: 0,
        });
      }
      for (const o of confirmedOrders) {
        const y = String(toWibDate(o.createdAt).getUTCFullYear());
        const target = rawBuckets.find((b) => b.key === y);
        if (target) {
          target.portions += Number(o.portionsCount || 1);
          target.revenue += Number(o.totalPrice || 0);
        }
      }
    }

    const maxPortions = Math.max(...rawBuckets.map((b) => b.portions), 0);
    const scaleMax = maxPortions > 0 ? Math.ceil(maxPortions / 5) * 5 : 10;

    const computed: ChartBucket[] = rawBuckets.map((b) => ({
      label: b.label,
      fullName: b.fullName,
      portions: b.portions,
      revenue: b.revenue,
      revenueDisplay: formatRevenueShort(b.revenue),
      heightPercent: b.portions > 0 ? Math.max(12, Math.round((b.portions / scaleMax) * 100)) : 6,
    }));

    const step = scaleMax / 5;
    const labels = [5, 4, 3, 2, 1, 0].map((mult) => {
      const val = Math.round(step * mult);
      return val >= 1000 ? `${(val / 1000).toFixed(1)}k` : String(val);
    });

    return { buckets: computed, yLabels: labels };
  }, [confirmedOrders, selectedPeriod]);

  useEffect(() => {
    setActiveIdx(Math.max(0, buckets.length - 1));
  }, [buckets.length, selectedPeriod]);

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col">
      {/* Chart Header */}
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-bold text-slate-900 tracking-tight">
          Performa Penjualan &amp; Distribusi Porsi
        </h2>

        <div className="relative">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value as PeriodOption)}
            className="appearance-none pl-3 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none hover:border-slate-300 focus:ring-1 focus:ring-emerald-700 cursor-pointer shadow-2xs"
          >
            <option value="Hari">Hari</option>
            <option value="Minggu">Minggu</option>
            <option value="Bulan">Bulan</option>
            <option value="Tahun">Tahun</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Main Chart Canvas with Y-Axis and Bars */}
      <div className="relative pt-16 pb-2">
        <div className="flex items-end gap-3 sm:gap-6 h-60">
          {/* Y-Axis scale */}
          <div className="flex flex-col justify-between h-full text-[11px] text-slate-400 font-medium pb-6 select-none shrink-0 w-7">
            {yLabels.map((lbl, i) => (
              <span key={`${lbl}-${i}`}>{lbl}</span>
            ))}
          </div>

          {/* Bars Container */}
          <div className="flex-1 flex items-end justify-between h-full gap-2 sm:gap-4 relative pb-6 border-b border-slate-100">
            {/* Background subtle grid lines */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none pb-6 opacity-40">
              <div className="border-b border-dashed border-slate-200 w-full"></div>
              <div className="border-b border-dashed border-slate-200 w-full"></div>
              <div className="border-b border-dashed border-slate-200 w-full"></div>
              <div className="border-b border-dashed border-slate-200 w-full"></div>
              <div className="border-b border-dashed border-slate-200 w-full"></div>
            </div>

            {buckets.map((item, idx) => {
              const isActive = activeIdx === idx;

              return (
                <div
                  key={item.label}
                  className="flex-1 flex flex-col items-center h-full justify-end relative group cursor-pointer"
                  onClick={() => setActiveIdx(idx)}
                >
                  {/* Floating Tooltip above active bar */}
                  {isActive && (
                    <div className="absolute -top-16 z-20 pointer-events-none animate-in fade-in zoom-in-95 duration-150">
                      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-3 min-w-[145px] text-left">
                        <p className="font-bold text-slate-900 text-xs mb-1 whitespace-nowrap">
                          {item.fullName}
                        </p>
                        <div className="space-y-0.5 text-[11px]">
                          <div className="flex items-center gap-1.5 text-slate-600">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                            <span>Total Porsi:</span>
                            <span className="font-bold text-slate-900 ml-auto">{item.portions}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-600">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>Omset:</span>
                            <span className="font-bold text-emerald-700 ml-auto">{item.revenueDisplay}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* The Rounded Pill Bar */}
                  <div className="w-full max-w-[44px] flex items-end justify-center h-full">
                    <div
                      style={{
                        height: `${item.heightPercent}%`,
                        ...(isActive
                          ? {
                              backgroundImage: `repeating-linear-gradient(
                                45deg,
                                #10b981,
                                #10b981 8px,
                                #059669 8px,
                                #059669 16px
                              )`,
                            }
                          : {}),
                      }}
                      className={`w-full rounded-2xl transition-all duration-300 ${
                        isActive
                          ? 'shadow-md shadow-emerald-500/20 ring-2 ring-emerald-500/30'
                          : 'bg-slate-100/90 hover:bg-slate-200/90'
                      }`}
                    />
                  </div>

                  {/* X-Axis Label */}
                  <span
                    className={`absolute -bottom-6 text-[11px] font-medium whitespace-nowrap ${
                      isActive ? 'text-slate-900 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
