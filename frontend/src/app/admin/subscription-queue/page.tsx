'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AdminLayout } from '@/components/layout/admin-layout';
import {
  ClipboardList,
  Lock,
  Unlock,
  CheckCircle2,
  ChefHat,
  Truck,
  Sparkles,
  UserCheck,
  CalendarClock,
  Phone,
  MapPin,
  RefreshCw,
  Sun,
  Moon,
  Clock,
  AlertCircle,
} from 'lucide-react';

interface KitchenSummaryItem {
  meal_id: string;
  meal_name: string;
  delivery_batch: 'Pagi/Siang' | 'Sore/Malam';
  portions: number;
}

interface DailyQueueItem {
  selection_id: string;
  subscription_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  package_name: string;
  meal_slot: string;
  total_portions: number;
  remaining_portions: number;
  total_days: number;
  days_remaining: number;
  address: string;
  delivery_date: string;
  delivery_batch: 'Pagi/Siang' | 'Sore/Malam';
  meal_id: string;
  meal_name: string;
  meal_image?: string;
  meal_category?: string;
  selection_source: 'customer' | 'auto_best_seller' | 'single_schedule';
  delivery_status: 'Menunggu Cutoff' | 'Siap Disiapkan' | 'Dalam Pengiriman' | 'Terkirim' | 'Dijeda';
  is_locked: boolean;
}

interface LockStatus {
  lunch_locked: boolean;
  dinner_locked: boolean;
  lunch_cutoff?: string;
  dinner_cutoff?: string;
}

function getTodayWib(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function SubscriptionQueuePage() {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayWib);
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [cutoffFilter, setCutoffFilter] = useState<'ALL' | 'OPEN' | 'LOCKED'>('ALL');
  const [items, setItems] = useState<DailyQueueItem[]>([]);
  const [kitchenSummary, setKitchenSummary] = useState<KitchenSummaryItem[]>([]);
  const [lockStatus, setLockStatus] = useState<LockStatus>({ lunch_locked: false, dinner_locked: false });
  const [currentTimeWib, setCurrentTimeWib] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lockingBatch, setLockingBatch] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchQueue = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ date: selectedDate });
      if (batchFilter !== 'ALL') {
        params.set('batch', batchFilter);
      }
      const res = await fetch(`/api/subscriptions/daily-queue?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (json.success && json.data) {
        setItems(json.data.items || []);
        setKitchenSummary(json.data.kitchen_summary || []);
        setLockStatus(json.data.lock_status || { lunch_locked: false, dinner_locked: false });
        setCurrentTimeWib(json.data.current_time_wib || '');
      }
    } catch (error) {
      console.error('Failed to load daily queue:', error);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, batchFilter]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (cutoffFilter === 'OPEN') return !item.is_locked;
      if (cutoffFilter === 'LOCKED') return item.is_locked;
      return true;
    });
  }, [items, cutoffFilter]);

  const aggregatedSummary = useMemo(() => {
    const map = new Map<string, { meal_name: string; lunch: number; dinner: number; total: number }>();
    for (const row of kitchenSummary) {
      if (cutoffFilter !== 'ALL') {
        const isRowLocked =
          row.delivery_batch === 'Pagi/Siang' ? lockStatus.lunch_locked : lockStatus.dinner_locked;
        if (cutoffFilter === 'OPEN' && isRowLocked) continue;
        if (cutoffFilter === 'LOCKED' && !isRowLocked) continue;
      }
      const key = row.meal_name || row.meal_id;
      const existing = map.get(key) || { meal_name: key, lunch: 0, dinner: 0, total: 0 };
      if (row.delivery_batch === 'Pagi/Siang') existing.lunch += Number(row.portions || 0);
      else existing.dinner += Number(row.portions || 0);
      existing.total += Number(row.portions || 0);
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [kitchenSummary, cutoffFilter, lockStatus]);

  const totalPortions = useMemo(
    () => filteredItems.length,
    [filteredItems]
  );

  const handleLockSession = async (targetBatch: 'Pagi/Siang' | 'Sore/Malam') => {
    try {
      setLockingBatch(targetBatch);
      setBannerMsg(null);
      const res = await fetch('/api/subscriptions/daily-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedDate, batch: targetBatch }),
      });
      const json = await res.json();
      if (json.success) {
        setBannerMsg({
          type: 'success',
          text:
            json.message ||
            `Sesi ${targetBatch === 'Pagi/Siang' ? 'Makan Siang' : 'Makan Malam'} berhasil dikunci & Best Seller diterapkan.`,
        });
        await fetchQueue();
      } else {
        setBannerMsg({ type: 'error', text: json.message || 'Gagal mengunci sesi.' });
      }
    } catch {
      setBannerMsg({ type: 'error', text: 'Terjadi kesalahan koneksi saat mengunci sesi.' });
    } finally {
      setLockingBatch(null);
    }
  };

  const handleUpdateStatus = async (
    selectionId: string,
    deliveryStatus: DailyQueueItem['delivery_status']
  ) => {
    try {
      setBusyId(selectionId);
      setBannerMsg(null);
      const res = await fetch('/api/subscriptions/daily-queue', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selection_id: selectionId, delivery_status: deliveryStatus }),
      });
      const json = await res.json();
      if (json.success) {
        setBannerMsg({
          type: 'success',
          text:
            deliveryStatus === 'Terkirim'
              ? 'Pesanan langganan ditandai Terkirim & kuota porsi customer telah diperbarui.'
              : `Status berhasil diubah menjadi "${deliveryStatus}".`,
        });
        await fetchQueue();
      } else {
        setBannerMsg({ type: 'error', text: json.message || 'Gagal memperbarui status pengiriman.' });
      }
    } catch {
      setBannerMsg({ type: 'error', text: 'Gagal menghubungi server.' });
    } finally {
      setBusyId(null);
    }
  };

  const renderSourceBadge = (source: DailyQueueItem['selection_source']) => {
    switch (source) {
      case 'customer':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <UserCheck className="h-3.5 w-3.5" /> Dipilih Customer
          </span>
        );
      case 'auto_best_seller':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
            <Sparkles className="h-3.5 w-3.5" /> Auto Best Seller
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            <CalendarClock className="h-3.5 w-3.5" /> Jadwal Tunggal
          </span>
        );
    }
  };

  const renderStatusBadge = (status: DailyQueueItem['delivery_status']) => {
    switch (status) {
      case 'Menunggu Cutoff':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 border border-amber-200">
            <Clock className="h-3.5 w-3.5" /> Menunggu Cutoff
          </span>
        );
      case 'Siap Disiapkan':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 border border-sky-200">
            <ChefHat className="h-3.5 w-3.5" /> Siap Disiapkan
          </span>
        );
      case 'Dalam Pengiriman':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 border border-indigo-200">
            <Truck className="h-3.5 w-3.5" /> Dikirim
          </span>
        );
      case 'Terkirim':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" /> Selesai / Terkirim
          </span>
        );
      case 'Dijeda':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 border border-slate-200">
            Dijeda
          </span>
        );
      default:
        return null;
    }
  };

  const lockButtonBatch: 'Pagi/Siang' | 'Sore/Malam' =
    batchFilter === 'Sore/Malam' ? 'Sore/Malam' : 'Pagi/Siang';

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800">
              <ClipboardList className="h-6 w-6 text-emerald-600" /> Antrean Pengiriman Langganan Harian
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Rekap operasional dapur & kurir per sesi. Pilihan menu otomatis dikunci dan diterapkan Best Seller setelah jam cutoff (11:00 WIB Siang / 17:00 WIB Malam).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {currentTimeWib && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-xs">
                <Clock className="h-3.5 w-3.5 text-emerald-600" />
                <span>Waktu Server: {currentTimeWib}</span>
              </div>
            )}
            <button
              onClick={fetchQueue}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {bannerMsg && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              bannerMsg.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerMsg.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{bannerMsg.text}</span>
            </div>
            <button
              onClick={() => setBannerMsg(null)}
              className="text-xs font-semibold opacity-70 hover:opacity-100"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Filter Bar + Bulk Cutoff Actions */}
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:flex lg:items-center lg:gap-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Tanggal Kirim (WIB)</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Sesi Pengiriman</label>
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
                <option value="ALL">Semua Sesi (Siang & Malam)</option>
                <option value="Pagi/Siang">Makan Siang • 12:00-13:00 WIB</option>
                <option value="Sore/Malam">Makan Malam • 18:00-19:00 WIB</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Status Cutoff</label>
              <select
                value={cutoffFilter}
                onChange={(e) => setCutoffFilter(e.target.value as 'ALL' | 'OPEN' | 'LOCKED')}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
                <option value="ALL">Semua Status Cutoff</option>
                <option value="OPEN">Masih Bisa Dipilih</option>
                <option value="LOCKED">Terkunci - Siap Masak</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {batchFilter === 'ALL' ? (
              <>
                <button
                  onClick={() => handleLockSession('Pagi/Siang')}
                  disabled={lockingBatch !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {lockingBatch === 'Pagi/Siang'
                    ? 'Memproses...'
                    : 'Kunci Siang & Terapkan Best Seller'}
                </button>
                <button
                  onClick={() => handleLockSession('Sore/Malam')}
                  disabled={lockingBatch !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-slate-900 disabled:opacity-60"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {lockingBatch === 'Sore/Malam'
                    ? 'Memproses...'
                    : 'Kunci Malam & Terapkan Best Seller'}
                </button>
              </>
            ) : (
              <button
                onClick={() => handleLockSession(lockButtonBatch)}
                disabled={lockingBatch !== null}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                {lockingBatch
                  ? 'Mengunci Sesi...'
                  : 'Kunci Sesi & Terapkan Best Seller'}
              </button>
            )}
          </div>
        </div>

        {/* Cutoff Status Pills */}
        <div className="flex flex-wrap gap-3">
          <div
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              lockStatus.lunch_locked
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <Sun className="h-4 w-4" />
            <span>Makan Siang (Cutoff 11:00 WIB):</span>
            <span className="inline-flex items-center gap-1">
              {lockStatus.lunch_locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {lockStatus.lunch_locked ? 'Terkunci - Siap Masak' : 'Masih Bisa Dipilih'}
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              lockStatus.dinner_locked
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <Moon className="h-4 w-4" />
            <span>Makan Malam (Cutoff 17:00 WIB):</span>
            <span className="inline-flex items-center gap-1">
              {lockStatus.dinner_locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {lockStatus.dinner_locked ? 'Terkunci - Siap Masak' : 'Masih Bisa Dipilih'}
            </span>
          </div>
        </div>

        {/* Kitchen Summary Cards */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-600">
              <ChefHat className="h-4 w-4 text-emerald-600" />
              Ringkasan Rekap Dapur ({totalPortions} Total Porsi Langganan)
            </h2>
          </div>

          {aggregatedSummary.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              Belum ada porsi langganan yang dijadwalkan untuk filter tanggal & sesi ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
              {aggregatedSummary.map((menu) => (
                <div
                  key={menu.meal_name}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-800">{menu.meal_name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Siang: <span className="font-semibold text-slate-700">{menu.lunch}</span> • Malam:{' '}
                      <span className="font-semibold text-slate-700">{menu.dinner}</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center border border-emerald-100">
                    <div className="text-lg font-bold text-emerald-700">{menu.total}</div>
                    <div className="text-[10px] font-semibold uppercase text-emerald-600">porsi</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Customer Daily Queue Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-4">
            <h3 className="text-base font-bold text-slate-800">
              Daftar Kiriman Pelanggan Langganan ({filteredItems.length})
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Pelanggan & WA</th>
                  <th className="px-5 py-3.5">Paket & Sisa Kuota</th>
                  <th className="px-5 py-3.5">Alamat Kirim</th>
                  <th className="px-5 py-3.5">Sesi & Menu Dikirim</th>
                  <th className="px-5 py-3.5">Sumber Pilihan</th>
                  <th className="px-5 py-3.5">Status Pengiriman</th>
                  <th className="px-5 py-3.5 text-right">Aksi Dapur / Kurir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                      Memuat antrean langganan harian...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      Tidak ada kiriman langganan pada tanggal dan filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const isDelivered = item.delivery_status === 'Terkirim';
                    const isRowBusy = busyId === item.selection_id;
                    return (
                      <tr key={item.selection_id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4 align-top">
                          <div className="font-semibold text-slate-800">{item.customer_name}</div>
                          <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                            <Phone className="h-3.5 w-3.5 text-emerald-600" />
                            <span>{item.customer_phone || '-'}</span>
                          </div>
                        </td>

                        <td className="px-5 py-4 align-top">
                          <div className="font-medium text-slate-800">{item.package_name}</div>
                          <div className="mt-1 inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                            {item.remaining_portions}/{item.total_portions} Porsi
                          </div>
                        </td>

                        <td className="max-w-xs px-5 py-4 align-top">
                          <div className="flex items-start gap-1.5 text-xs text-slate-600">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>{item.address || 'Alamat belum dilengkapi'}</span>
                          </div>
                        </td>

                        <td className="px-5 py-4 align-top">
                          <div className="mb-1 inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {item.delivery_batch === 'Pagi/Siang' ? (
                              <>
                                <Sun className="h-3 w-3 text-amber-500" /> Siang (12:00-13:00)
                              </>
                            ) : (
                              <>
                                <Moon className="h-3 w-3 text-indigo-500" /> Malam (18:00-19:00)
                              </>
                            )}
                          </div>
                          <div className="font-semibold text-slate-800">{item.meal_name}</div>
                        </td>

                        <td className="px-5 py-4 align-top">{renderSourceBadge(item.selection_source)}</td>

                        <td className="px-5 py-4 align-top">{renderStatusBadge(item.delivery_status)}</td>

                        <td className="px-5 py-4 align-top text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {!isDelivered && (
                              <>
                                {item.delivery_status !== 'Siap Disiapkan' && (
                                  <button
                                    onClick={() => handleUpdateStatus(item.selection_id, 'Siap Disiapkan')}
                                    disabled={isRowBusy}
                                    className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                                  >
                                    Siapkan
                                  </button>
                                )}
                                {item.delivery_status !== 'Dalam Pengiriman' && (
                                  <button
                                    onClick={() => handleUpdateStatus(item.selection_id, 'Dalam Pengiriman')}
                                    disabled={isRowBusy}
                                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                  >
                                    Kirim
                                  </button>
                                )}
                                <button
                                  onClick={() => handleUpdateStatus(item.selection_id, 'Terkirim')}
                                  disabled={isRowBusy}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Tandai Terkirim
                                </button>
                              </>
                            )}
                            {isDelivered && (
                              <span className="text-xs font-medium text-emerald-700">Kuota terpotong</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
