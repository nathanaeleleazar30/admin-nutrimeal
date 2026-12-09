'use client';

import React, { useState, useEffect } from 'react';
import { AdminLayout } from '@/components/layout/admin-layout';
import { CateringPackage, ActiveSubscription } from '@/lib/data-store';
import {
  Package,
  PlusCircle,
  Users,
  Check,
  Edit,
  Trash2,
  X,
  Save,
  TrendingUp,
  Clock,
  PauseCircle,
  PlayCircle,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Phone,
  Sparkles,
  History,
} from 'lucide-react';

type PackageType = 'Harian' | 'Mingguan' | 'Bulanan' | 'Prasmanan / Event';
type TargetAudience = 'Personal' | 'Korporat / Kantor' | 'Keluarga';
type MealSlotType = 'Siang & Malam' | 'Makan Siang' | 'Makan Malam';

interface SubscriptionHistoryItem {
  id: string;
  delivery_date: string;
  delivery_batch: 'Pagi/Siang' | 'Sore/Malam';
  meal_id: string;
  meal_name?: string;
  selection_source: 'customer' | 'auto_best_seller' | 'single_schedule';
  delivery_status: string;
}

const COLOR_OPTIONS = [
  { label: 'Hijau Emerald', value: '#059669' },
  { label: 'Biru Langit', value: '#0284c7' },
  { label: 'Kuning Amber', value: '#d97706' },
  { label: 'Merah', value: '#dc2626' },
  { label: 'Ungu', value: '#7c3aed' },
  { label: 'Pink', value: '#db2777' },
];

export default function AdminPackagesPage() {
  const [activeTab, setActiveTab] = useState<'catalog' | 'subscriptions'>('catalog');
  const [packages, setPackages] = useState<CateringPackage[]>([]);
  const [subscriptions, setSubscriptions] = useState<ActiveSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<CateringPackage | null>(null);

  // Form states for package
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<PackageType>('Mingguan');
  const [formDescription, setFormDescription] = useState('');
  const [formPrice, setFormPrice] = useState(350000);
  const [formPortions, setFormPortions] = useState('10 Porsi');
  const [formTotalDays, setFormTotalDays] = useState(5);
  const [formTotalPortions, setFormTotalPortions] = useState(10);
  const [formMealSlot, setFormMealSlot] = useState<MealSlotType>('Siang & Malam');
  const [formTarget, setFormTarget] = useState<TargetAudience>('Personal');
  const [formMeals, setFormMeals] = useState('');
  const [formColor, setFormColor] = useState('#059669');

  // History modal state
  const [historySub, setHistorySub] = useState<ActiveSubscription | null>(null);
  const [historyItems, setHistoryItems] = useState<SubscriptionHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchData = async () => {
    try {
      const [resPkg, resSub] = await Promise.all([
        fetch('/api/packages'),
        fetch('/api/subscriptions'),
      ]);
      const dataPkg = await resPkg.json();
      const dataSub = await resSub.json();
      if (dataPkg.success && dataPkg.data) setPackages(dataPkg.data);
      if (dataSub.success && dataSub.data) setSubscriptions(dataSub.data);
    } catch {
      console.error('Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openAddModal = () => {
    setEditingPkg(null);
    setFormName('');
    setFormType('Mingguan');
    setFormDescription('');
    setFormPrice(175000);
    setFormPortions('14x Makan (Siang & Malam)');
    setFormTotalDays(7);
    setFormTotalPortions(14);
    setFormMealSlot('Siang & Malam');
    setFormTarget('Personal');
    setFormMeals('');
    setFormColor('#059669');
    setIsModalOpen(true);
  };

  const openEditModal = (pkg: CateringPackage) => {
    setEditingPkg(pkg);
    setFormName(pkg.name);
    setFormType(pkg.type);
    setFormDescription(pkg.description);
    setFormPrice(pkg.price);
    setFormPortions(pkg.portions);
    setFormTotalDays(pkg.totalDays ?? 30);
    setFormTotalPortions(pkg.totalPortions ?? pkg.portionCount ?? 60);
    setFormMealSlot(pkg.mealSlot ?? 'Siang & Malam');
    setFormTarget(pkg.targetAudience);
    setFormMeals(pkg.includedMeals.join(', '));
    setFormColor(pkg.color);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: formName,
      type: formType,
      description: formDescription,
      price: formPrice,
      portions: formPortions,
      portionCount: formTotalPortions,
      totalDays: formTotalDays,
      totalPortions: formTotalPortions,
      mealSlot: formMealSlot,
      targetAudience: formTarget,
      includedMeals: formMeals.split(',').map((m) => m.trim()).filter(Boolean),
      color: formColor,
      salesCount: editingPkg?.salesCount || 0,
      percentage: editingPkg?.percentage || 0,
    };

    if (editingPkg) {
      await fetch(`/api/packages/${editingPkg.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } else {
      await fetch('/api/packages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    fetchData();
    setIsModalOpen(false);
  };

  const handleDelete = async (id: string) => {
    if (confirm('Yakin ingin menghapus paket katering ini? Pelanggan yang aktif berlangganan tidak akan terpengaruh.')) {
      await fetch(`/api/packages/${id}`, { method: 'DELETE' });
      setPackages((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const handleToggleSubStatus = async (sub: ActiveSubscription) => {
    if (sub.status === 'Selesai') return;
    const newStatus = sub.status === 'Aktif' ? 'Dijeda' : 'Aktif';
    const reason =
      newStatus === 'Dijeda'
        ? prompt('Masukkan alasan jeda langganan (contoh: Cuti pelanggan, permintaan pause):') || 'Permintaan pelanggan'
        : undefined;

    try {
      const res = await fetch('/api/subscriptions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sub.id,
          status: newStatus,
          pauseReason: reason,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSubscriptions((prev) =>
          prev.map((s) => (s.id === sub.id ? data.data : s))
        );
      }
    } catch {
      alert('Gagal memperbarui status langganan');
    }
  };

  const openHistoryModal = async (sub: ActiveSubscription) => {
    setHistorySub(sub);
    setHistoryItems([]);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/subscriptions/${sub.id}/history`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.data) {
        setHistoryItems(data.data.history || []);
      }
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <AdminLayout>
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Package className="w-6 h-6 text-emerald-800" />
            <span>Manajemen Paket & Langganan Katering</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Konfigurasi paket katalog langganan dan pantau status langganan aktif, jeda cuti, dan jadwal jam antar pelanggan.
          </p>
        </div>

        {activeTab === 'catalog' && (
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold shadow-xs self-start sm:self-auto active:scale-95 transition-all"
          >
            <PlusCircle className="w-4 h-4 text-emerald-300" />
            <span>Tambah Paket Baru</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-6">
        <button
          onClick={() => setActiveTab('catalog')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'catalog'
              ? 'border-emerald-800 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Katalog Paket ({packages.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('subscriptions')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'subscriptions'
              ? 'border-emerald-800 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Langganan Aktif Pelanggan ({subscriptions.length})</span>
        </button>
      </div>

      {/* TAB 1: KATALOG PAKET */}
      {activeTab === 'catalog' && (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total Paket', value: packages.length, color: 'text-slate-900' },
              {
                label: 'Paket Personal',
                value: packages.filter((p) => p.targetAudience === 'Personal').length,
                color: 'text-emerald-700',
              },
              {
                label: 'Paket Korporat',
                value: packages.filter((p) => p.targetAudience === 'Korporat / Kantor').length,
                color: 'text-sky-700',
              },
              {
                label: 'Paket Keluarga',
                value: packages.filter((p) => p.targetAudience === 'Keluarga').length,
                color: 'text-amber-700',
              },
            ].map((stat) => (
              <div key={stat.label} className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-3.5">
                <p className="text-[11px] text-slate-500 font-semibold">{stat.label}</p>
                <p className={`text-2xl font-black mt-1 ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {loading ? (
            <div className="py-12 text-center text-slate-400 text-xs">Memuat paket katering...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between hover:shadow-md transition-shadow relative overflow-hidden"
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-1.5"
                    style={{ backgroundColor: pkg.color }}
                  />

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                          {pkg.type}
                        </span>
                        {pkg.isPopular && (
                          <span className="text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            Paling Populer
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                        <TrendingUp className="w-3 h-3" />
                        {pkg.percentage}% Penjualan
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 mt-2.5">{pkg.name}</h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{pkg.description}</p>

                    <div className="mt-4 p-3 bg-slate-50 rounded-lg space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Durasi &amp; Kuota:</span>
                        <span className="font-semibold text-slate-800">
                          {pkg.totalDays ?? '-'} Hari &bull; {pkg.totalPortions ?? pkg.portionCount} Porsi
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Sesi Makan:</span>
                        <span className="font-semibold text-slate-800">{pkg.mealSlot || 'Siang & Malam'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Pelanggan Aktif:</span>
                        <span className="font-bold text-emerald-700 flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {pkg.subscriberCount ?? 0} Subscriber
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Total Porsi Terjual:</span>
                        <span className="font-bold text-slate-900">
                          {pkg.salesCount.toLocaleString('id-ID')} Porsi
                        </span>
                      </div>
                    </div>

                    {pkg.includedMeals.length > 0 && (
                      <div className="mt-4">
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                          Menu Unggulan Paket:
                        </span>
                        <div className="space-y-1">
                          {pkg.includedMeals.map((mealName, idx) => (
                            <div key={idx} className="flex items-center gap-2 text-xs text-slate-600">
                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{mealName}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Harga Paket</span>
                      <span className="text-base font-black text-slate-900">
                        Rp {pkg.price.toLocaleString('id-ID')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEditModal(pkg)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors"
                        title="Edit Paket"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(pkg.id)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
                        title="Hapus Paket"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 2: LANGGANAN AKTIF PELANGGAN */}
      {activeTab === 'subscriptions' && (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs">
              <span className="font-bold text-emerald-900 block">
                Sinkronisasi Fitur "Langganan Saya" Aplikasi Mobile
              </span>
              <p className="text-emerald-700 mt-0.5">
                Admin dapat memantau sisa hari pengantaran, slot jam antar pilihan pelanggan (10:30–11:30, 11:30–13:00, 12:30–13:30 WIB), serta status jeda cuti katering saat pelanggan berhalangan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subscriptions.map((sub) => {
              const totalPortions = sub.totalPortions ?? sub.totalDays * (sub.mealSlot === 'Siang & Malam' ? 2 : 1);
              const remainingPortions = sub.remainingPortions ?? sub.daysRemaining * (sub.mealSlot === 'Siang & Malam' ? 2 : 1);
              const usedPortions = Math.max(0, totalPortions - remainingPortions);
              const progressPct = totalPortions > 0 ? Math.min(100, Math.round((usedPortions / totalPortions) * 100)) : 0;

              return (
              <div
                key={sub.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-slate-900">{sub.customerName}</span>
                        <span
                          className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                            sub.status === 'Aktif'
                              ? 'bg-emerald-100 text-emerald-800'
                              : sub.status === 'Dijeda'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {sub.status === 'Aktif'
                            ? '● AKTIF'
                            : sub.status === 'Dijeda'
                            ? '⏸ DIJEDA (CUTI)'
                            : '✓ SELESAI'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{sub.customerPhone}</span>
                      </div>
                    </div>

                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                      {sub.packageName}
                    </span>
                  </div>

                  {/* Progress Pemakaian Porsi */}
                  <div className="mt-4 rounded-xl bg-slate-50 p-3 border border-slate-100">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-600">Progress Kuota Porsi</span>
                      <span className="font-black text-emerald-800">
                        {remainingPortions} / {totalPortions} Porsi Tersisa
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Detail Grid */}
                  <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 text-[11px] block">Slot Menu:</span>
                      <span className="font-bold text-slate-800">{sub.mealSlot}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px] block">Jam Pengantaran:</span>
                      <span className="font-bold text-slate-800 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-emerald-700" />
                        {sub.deliveryTimeSlot}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px] block">Periode Langganan:</span>
                      <span className="font-semibold text-slate-700 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        {sub.startDate} s.d. {sub.endDate}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px] block">Sisa Hari Pengantaran:</span>
                      <span className="font-black text-emerald-800">
                        {sub.daysRemaining} dari {sub.totalDays} Hari
                      </span>
                    </div>
                  </div>

                  {sub.status === 'Dijeda' && sub.pauseReason && (
                    <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <div>
                        <span className="font-bold">Catatan Jeda:</span> {sub.pauseReason}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate max-w-[180px]" title={sub.address}>
                    📍 {sub.address}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openHistoryModal(sub)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Riwayat Harian</span>
                    </button>

                    {sub.status !== 'Selesai' && (
                      <button
                        onClick={() => handleToggleSubStatus(sub)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          sub.status === 'Aktif'
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                            : 'bg-emerald-800 text-white hover:bg-emerald-900'
                        }`}
                      >
                        {sub.status === 'Aktif' ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>Jeda Langganan</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>Aktifkan Kembali</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Tambah/Edit Paket */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-emerald-800" />
                <h2 className="font-extrabold text-sm text-slate-800">
                  {editingPkg ? 'Edit Paket Langganan' : 'Tambah Paket Langganan'}
                </h2>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Nama Paket *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Paket Sehat Diet Mingguan"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Durasi Paket *</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as PackageType)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 bg-white"
                  >
                    <option value="Harian">Harian (Trial)</option>
                    <option value="Mingguan">Mingguan (5 - 7 Hari)</option>
                    <option value="Bulanan">Bulanan (30 Hari Lengkap)</option>
                    <option value="Prasmanan / Event">Prasmanan / Event</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Target Konsumen *</label>
                  <select
                    value={formTarget}
                    onChange={(e) => setFormTarget(e.target.value as TargetAudience)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 bg-white"
                  >
                    <option value="Personal">Personal / Individu</option>
                    <option value="Korporat / Kantor">Korporat / Kantor</option>
                    <option value="Keluarga">Keluarga (Family)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Harga Paket (Rp) *</label>
                  <input
                    type="number"
                    required
                    min="10000"
                    step="5000"
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Label Jumlah Porsi *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: 10 Porsi (Siang & Malam)"
                    value={formPortions}
                    onChange={(e) => setFormPortions(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Total Hari *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={formTotalDays}
                    onChange={(e) => setFormTotalDays(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Total Porsi *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={formTotalPortions}
                    onChange={(e) => setFormTotalPortions(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Sesi Makan *</label>
                  <select
                    value={formMealSlot}
                    onChange={(e) => setFormMealSlot(e.target.value as MealSlotType)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 bg-white"
                  >
                    <option value="Siang & Malam">Siang &amp; Malam</option>
                    <option value="Makan Siang">Makan Siang</option>
                    <option value="Makan Malam">Makan Malam</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Deskripsi Paket</label>
                <textarea
                  rows={2}
                  placeholder="Penjelasan keunggulan nutrisi paket katering..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Menu Unggulan (Pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  placeholder="Grilled Chicken, Pepes Tongkol, Beef Veggie"
                  value={formMeals}
                  onChange={(e) => setFormMeals(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Aksen Warna Kartu</label>
                <div className="flex items-center gap-2">
                  {COLOR_OPTIONS.map((col) => (
                    <button
                      key={col.value}
                      type="button"
                      onClick={() => setFormColor(col.value)}
                      className={`w-7 h-7 rounded-full border-2 transition-all ${
                        formColor === col.value ? 'scale-110 border-slate-800 shadow-xs' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: col.value }}
                      title={col.label}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Paket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Riwayat Pengiriman Harian Pelanggan */}
      {historySub && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-sm font-black text-slate-800 flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-700" />
                  Riwayat Pengiriman Harian
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {historySub.customerName} &bull; {historySub.packageName}
                </p>
              </div>
              <button
                onClick={() => setHistorySub(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
              {historyLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Memuat riwayat pengiriman...</div>
              ) : historyItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Belum ada riwayat pilihan atau pengiriman harian tercatat untuk langganan ini.
                </div>
              ) : (
                historyItems.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-800">
                        {h.meal_name || h.meal_id}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {h.delivery_date} &bull; {h.delivery_batch === 'Pagi/Siang' ? 'Makan Siang' : 'Makan Malam'} &bull;{' '}
                        {h.selection_source === 'customer'
                          ? 'Dipilih Customer'
                          : h.selection_source === 'auto_best_seller'
                          ? 'Auto Best Seller'
                          : 'Jadwal Tunggal'}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        h.delivery_status === 'Terkirim'
                          ? 'bg-emerald-100 text-emerald-800'
                          : h.delivery_status === 'Dalam Pengiriman'
                          ? 'bg-indigo-100 text-indigo-800'
                          : h.delivery_status === 'Siap Disiapkan'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {h.delivery_status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
