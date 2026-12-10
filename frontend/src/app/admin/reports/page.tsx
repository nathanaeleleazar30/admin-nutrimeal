'use client';

import React, { useEffect, useState } from 'react';
import { AdminLayout } from '@/components/layout/admin-layout';
import { WeeklySalesChart } from '@/components/dashboard/weekly-sales-chart';
import { DonutPackageSales } from '@/components/dashboard/donut-package-sales';
import { PrintReportModal } from '@/components/modals/print-report-modal';
import { BarChart3, Printer, TrendingUp, Calendar, CheckCircle2 } from 'lucide-react';

export default function AdminReportsPage() {
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAnalytics() {
      try {
        const res = await fetch('/api/analytics', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            setAnalytics(json.data);
          }
        }
      } catch (err) {
        console.warn('Gagal memuat laporan analitik:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAnalytics();
  }, []);

  const monthlyRevenue = Number(analytics?.kpi?.monthlyRevenue ?? 0);
  const totalSoldPortions = Number(analytics?.packageDonut?.totalSoldPortions ?? 0);
  const paidOrdersCount = Number(analytics?.kpi?.paidOrdersCount ?? 0);
  const dailyAverage = analytics?.kpi?.dailyRevenueAverage || 'Rp 0';
  const currentDateWib = analytics?.currentDateWib || '';

  const regularSales = analytics?.regularMenuSales || {
    totalPortions: 0,
    totalRevenue: 0,
    totalOrders: 0,
    categories: [],
  };
  const subscriptionSales = analytics?.subscriptionSales || {
    totalPortions: 0,
    totalRevenue: 0,
    totalOrders: 0,
    categories: [],
  };

  return (
    <AdminLayout>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-800" />
            <span>Laporan Penjualan &amp; Omset</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Analisis pendapatan katering berstatus pembayaran Lunas serta pemisahan pesanan menu biasa dan paket langganan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentDateWib && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-xs">
              <Calendar className="w-3.5 h-3.5 text-emerald-700" />
              {currentDateWib}
            </span>
          )}
          <button
            onClick={() => setIsPrintModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold shadow-xs"
          >
            <Printer className="w-4 h-4 text-emerald-300" />
            <span>Cetak Rekap Laporan</span>
          </button>
        </div>
      </div>

      {/* Summary Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Total Pendapatan (Lunas)</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">
            {loading ? 'Memuat...' : `Rp ${monthlyRevenue.toLocaleString('id-ID')}`}
          </p>
          <span className="inline-block mt-2 text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
            Rata-rata: {dailyAverage}
          </span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Pesan Menu Biasa</span>
            <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">
            {loading ? 'Memuat...' : `${Number(regularSales.totalPortions || 0).toLocaleString('id-ID')} Porsi`}
          </p>
          <span className="inline-block mt-2 text-[11px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded">
            Rp {Number(regularSales.totalRevenue || 0).toLocaleString('id-ID')} ({regularSales.totalOrders || 0} Order)
          </span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Paket Langganan</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">
            {loading ? 'Memuat...' : `${Number(subscriptionSales.totalOrders || 0).toLocaleString('id-ID')} Paket`}
          </p>
          <span className="inline-block mt-2 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
            Rp {Number(subscriptionSales.totalRevenue || 0).toLocaleString('id-ID')}
          </span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-semibold">Total Transaksi Lunas</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">
            {loading ? 'Memuat...' : `${paidOrdersCount.toLocaleString('id-ID')} Order`}
          </p>
          <span className="inline-block mt-2 text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
            {totalSoldPortions.toLocaleString('id-ID')} Total Item / Porsi
          </span>
        </div>
      </div>

      {/* Main Chart (Mingguan / Bulanan / Kuartal Real-time) */}
      <div>
        <WeeklySalesChart
          data={analytics?.weeklySales}
          salesByPeriod={analytics?.salesByPeriod}
        />
      </div>

      {/* Separated Breakdown: Pesan Menu Biasa vs Paket Langganan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <DonutPackageSales
          title="Penjualan Menu Biasa (Keranjang / Harian)"
          subtitle={`Rp ${Number(regularSales.totalRevenue || 0).toLocaleString('id-ID')}`}
          totalPortions={Number(regularSales.totalPortions ?? 0)}
          categories={regularSales.categories}
        />
        <DonutPackageSales
          title="Penjualan Paket Langganan"
          subtitle={`Rp ${Number(subscriptionSales.totalRevenue || 0).toLocaleString('id-ID')}`}
          totalPortions={Number(subscriptionSales.totalOrders ?? 0)}
          categories={subscriptionSales.categories}
          centerLabel="PAKET TERJUAL"
          emptyText="Belum ada pembelian paket langganan Lunas."
        />
      </div>

      <PrintReportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        analytics={analytics}
      />
    </AdminLayout>
  );
}
