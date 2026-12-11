'use client';

import React, { useState, useEffect } from 'react';
import { X, PlusCircle, Utensils, QrCode } from 'lucide-react';
import { CateringOrder, CustomerType, MealItem, CateringPackage, VoucherPromo, Customer } from '@/lib/data-store';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOrderCreated: (order: CateringOrder) => void;
}

const OPERATIONAL_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];

function getShiftFromDeliveryTime(deliveryTime?: string): {
  batch: 'Pagi/Siang' | 'Sore/Malam';
  schedule: string;
} {
  const lower = String(deliveryTime || '').toLowerCase();
  const isEvening =
    lower.includes('malam') ||
    lower.includes('sore') ||
    lower.includes('18:') ||
    lower.includes('17:');
  return isEvening
    ? { batch: 'Sore/Malam', schedule: '18:00 - 19:00 WIB' }
    : { batch: 'Pagi/Siang', schedule: '12:00 - 13:00 WIB' };
}

export function NewOrderModal({ isOpen, onClose, onOrderCreated }: NewOrderModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [orderKind, setOrderKind] = useState<'meal' | 'package'>('meal');
  const [meals, setMeals] = useState<MealItem[]>([]);
  const [packages, setPackages] = useState<CateringPackage[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vouchers, setVouchers] = useState<VoucherPromo[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');

  const [formData, setFormData] = useState<{
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    addressDetail: string;
    customerType: CustomerType;
    menuName: string;
    menuDetail: string;
    portionsCount: number;
    deliverySchedule: string;
    deliveryBatch: 'Pagi/Siang' | 'Sore/Malam';
    day: string;
    paymentStatus: 'Lunas' | 'Menunggu Pembayaran';
    totalPrice: number;
    notes: string;
    voucherCode: string;
  }>({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    addressDetail: '',
    customerType: 'Personal',
    menuName: '',
    menuDetail: '',
    portionsCount: 1,
    deliverySchedule: '12:00 - 13:00 WIB',
    deliveryBatch: 'Pagi/Siang',
    day: 'Senin',
    paymentStatus: 'Lunas',
    totalPrice: 0,
    notes: '',
    voucherCode: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    async function loadMasterData() {
      setLoadingOptions(true);
      try {
        const [mealsRes, pkgRes, custRes, vocRes] = await Promise.allSettled([
          fetch('/api/meals?include_inactive=0', { cache: 'no-store' }),
          fetch('/api/packages', { cache: 'no-store' }),
          fetch('/api/customers', { cache: 'no-store' }),
          fetch('/api/vouchers', { cache: 'no-store' }),
        ]);

        let fetchedMeals: MealItem[] = [];
        if (mealsRes.status === 'fulfilled' && mealsRes.value.ok) {
          const j = await mealsRes.value.json();
          if (j.success && Array.isArray(j.data)) fetchedMeals = j.data;
        }

        let fetchedPackages: CateringPackage[] = [];
        if (pkgRes.status === 'fulfilled' && pkgRes.value.ok) {
          const j = await pkgRes.value.json();
          if (j.success && Array.isArray(j.data)) fetchedPackages = j.data;
        }

        let fetchedCustomers: Customer[] = [];
        if (custRes.status === 'fulfilled' && custRes.value.ok) {
          const j = await custRes.value.json();
          if (j.success && Array.isArray(j.data)) fetchedCustomers = j.data;
        }

        let fetchedVouchers: VoucherPromo[] = [];
        if (vocRes.status === 'fulfilled' && vocRes.value.ok) {
          const j = await vocRes.value.json();
          if (j.success && Array.isArray(j.data)) fetchedVouchers = j.data;
        }

        if (!active) return;
        setMeals(fetchedMeals);
        setPackages(fetchedPackages);
        setCustomers(fetchedCustomers);
        setVouchers(fetchedVouchers);

        if (fetchedMeals.length > 0) {
          const first = fetchedMeals[0];
          const shift = getShiftFromDeliveryTime(first.deliveryTime);
          const unitPrice = Number(first.price || 0);
          setFormData((prev) => ({
            ...prev,
            menuName: prev.menuName || first.name,
            menuDetail:
              prev.menuDetail || `${first.category} • ${first.calories} kkal (${prev.portionsCount} Porsi)`,
            deliveryBatch: shift.batch,
            deliverySchedule: shift.schedule,
            totalPrice: prev.totalPrice || unitPrice * prev.portionsCount,
          }));
        }
      } finally {
        if (active) setLoadingOptions(false);
      }
    }
    loadMasterData();
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setFormData((prev) => ({
        ...prev,
        customerName: found.name || prev.customerName,
        customerPhone: found.phone || prev.customerPhone,
        customerAddress: found.address || prev.customerAddress,
        customerType: found.type || 'Personal',
      }));
    }
  };

  const handleOrderKindChange = (kind: 'meal' | 'package') => {
    setOrderKind(kind);
    if (kind === 'meal' && meals.length > 0) {
      const first = meals[0];
      const shift = getShiftFromDeliveryTime(first.deliveryTime);
      setFormData((prev) => ({
        ...prev,
        menuName: first.name,
        menuDetail: `${first.category} • ${first.calories} kkal (1 Porsi)`,
        portionsCount: 1,
        deliveryBatch: shift.batch,
        deliverySchedule: shift.schedule,
        totalPrice: Number(first.price || 0),
      }));
    } else if (kind === 'package' && packages.length > 0) {
      const firstPkg = packages[0];
      const isNightOnly = firstPkg.mealSlot === 'Makan Malam';
      setFormData((prev) => ({
        ...prev,
        menuName: firstPkg.name,
        menuDetail: firstPkg.portions || `${firstPkg.totalPortions ?? 10} Porsi (${firstPkg.mealSlot || 'Siang & Malam'})`,
        portionsCount: 1,
        deliveryBatch: isNightOnly ? 'Sore/Malam' : 'Pagi/Siang',
        deliverySchedule: isNightOnly ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB',
        totalPrice: Number(firstPkg.price || 0),
        voucherCode: '',
      }));
    }
  };

  const handleMenuChange = (selectedName: string) => {
    if (orderKind === 'package') {
      const pkg = packages.find((p) => p.name === selectedName);
      const isNightOnly = pkg?.mealSlot === 'Makan Malam';
      setFormData((prev) => ({
        ...prev,
        menuName: selectedName,
        menuDetail: pkg?.portions || 'Paket Langganan NutriMeal',
        deliveryBatch: isNightOnly ? 'Sore/Malam' : 'Pagi/Siang',
        deliverySchedule: isNightOnly ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB',
        totalPrice: Number(pkg?.price || 0),
      }));
      return;
    }

    const found = meals.find((m) => m.name === selectedName);
    const unitPrice = Number(found?.price || 0);
    const shift = getShiftFromDeliveryTime(found?.deliveryTime);
    setFormData((prev) => ({
      ...prev,
      menuName: selectedName,
      menuDetail: `${found?.category || 'Menu'} • ${found?.calories || 0} kkal (${prev.portionsCount} Porsi)`,
      deliveryBatch: shift.batch,
      deliverySchedule: shift.schedule,
      totalPrice: unitPrice * prev.portionsCount,
    }));
  };

  const handlePortionsChange = (qty: number) => {
    const validQty = Math.max(1, qty);
    if (orderKind === 'package') {
      const pkg = packages.find((p) => p.name === formData.menuName);
      setFormData((prev) => ({
        ...prev,
        portionsCount: validQty,
        totalPrice: Number(pkg?.price || 0) * validQty,
      }));
      return;
    }

    const found = meals.find((m) => m.name === formData.menuName);
    const unitPrice = Number(found?.price || 0);
    setFormData((prev) => ({
      ...prev,
      portionsCount: validQty,
      menuDetail: `${found?.category || 'Menu'} • ${found?.calories || 0} kkal (${validQty} Porsi)`,
      totalPrice: unitPrice * validQty,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          customerId: selectedCustomerId || undefined,
          paymentMethod: 'QRIS',
          packageName: formData.menuName,
          packageDetail: formData.menuDetail,
          courierNotes: [
            formData.addressDetail ? `Titik serah: ${formData.addressDetail}` : '',
            formData.voucherCode ? `Voucher Promo: ${formData.voucherCode}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.data) {
        onOrderCreated(data.data);
        onClose();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('nutrimeal:refresh-notifications'));
          window.alert(
            data.data.paymentStatus === 'Lunas'
              ? `Pesanan #${data.data.id} berhasil disimpan! Notifikasi "Pesanan telah diterima, terima kasih sudah memesan" telah dikirim ke pelanggan.`
              : `Pesanan #${data.data.id} berhasil disimpan dengan status Menunggu Pembayaran.`
          );
        }
      } else {
        alert(data?.message || 'Gagal membuat pesanan katering.');
      }
    } catch {
      alert('Gagal membuat pesanan katering.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Utensils className="w-4 h-4 text-emerald-800" />
              <span>Entri Pesanan Menu Katering</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Terintegrasi dengan katalog menu &amp; paket database (Pembayaran QRIS Only)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Quick Pick Registered Customer */}
          {customers.length > 0 && (
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Pilih Pelanggan Terdaftar (Opsional)
              </label>
              <select
                value={selectedCustomerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
              >
                <option value="">-- Input Manual Pelanggan Baru --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone || c.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Nama Pelanggan *</label>
            <input
              type="text"
              required
              placeholder="Contoh: Abdulloh Hammad"
              value={formData.customerName}
              onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Nomor WhatsApp / Telp *</label>
              <input
                type="tel"
                required
                placeholder="08xxxxxxxxxx"
                value={formData.customerPhone}
                onChange={(e) => setFormData({ ...formData, customerPhone: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Tipe Pelanggan</label>
              <select
                value={formData.customerType}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    customerType: e.target.value as CustomerType,
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
              >
                <option value="Personal">Personal</option>
                <option value="Korporat / Kantor">Korporat / Kantor</option>
                <option value="Keluarga">Keluarga</option>
              </select>
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Alamat Pengiriman Lengkap *</label>
            <input
              type="text"
              required
              placeholder="Contoh: Jl. Dieng / Jl. Veteran, Malang..."
              value={formData.customerAddress}
              onChange={(e) => setFormData({ ...formData, customerAddress: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Patokan Titik Serah / Drop Point Kurir</label>
            <input
              type="text"
              placeholder="Contoh: Dekat Pos Satpam / Lobby Gedung"
              value={formData.addressDetail}
              onChange={(e) => setFormData({ ...formData, addressDetail: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs"
            />
          </div>

          {/* Menu / Package Selection from Live Database */}
          <div className="p-3.5 bg-emerald-50/50 border border-emerald-100 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-emerald-900 block text-xs">
                Pilihan Item Pesanan:
              </span>
              <div className="inline-flex rounded-lg bg-white border border-emerald-200 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => handleOrderKindChange('meal')}
                  className={`px-2.5 py-1 rounded-md ${
                    orderKind === 'meal' ? 'bg-emerald-800 text-white' : 'text-slate-600'
                  }`}
                >
                  Menu Harian
                </button>
                <button
                  type="button"
                  onClick={() => handleOrderKindChange('package')}
                  className={`px-2.5 py-1 rounded-md ${
                    orderKind === 'package' ? 'bg-emerald-800 text-white' : 'text-slate-600'
                  }`}
                >
                  Paket Langganan
                </button>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                {orderKind === 'package' ? 'Pilih Paket Langganan *' : 'Pilih Menu Sehat *'}
              </label>
              <select
                required
                value={formData.menuName}
                onChange={(e) => handleMenuChange(e.target.value)}
                disabled={loadingOptions}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
              >
                {loadingOptions ? (
                  <option value="">Memuat daftar dari database...</option>
                ) : orderKind === 'package' ? (
                  packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.name}>
                      {pkg.name} - Rp {Number(pkg.price || 0).toLocaleString('id-ID')}
                    </option>
                  ))
                ) : (
                  meals.map((opt) => (
                    <option key={opt.id} value={opt.name}>
                      {opt.name} ({opt.schedule}) - Rp {Number(opt.price || 0).toLocaleString('id-ID')}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  {orderKind === 'package' ? 'Jumlah Paket' : 'Jumlah Porsi / Box'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={formData.portionsCount}
                  onChange={(e) => handlePortionsChange(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Hari Pengiriman</label>
                <select
                  value={formData.day}
                  onChange={(e) => setFormData({ ...formData, day: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
                >
                  {OPERATIONAL_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Detail Porsi &amp; Keterangan</label>
              <input
                type="text"
                value={formData.menuDetail}
                onChange={(e) => setFormData({ ...formData, menuDetail: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Shift Batch Pengiriman</label>
              <select
                value={formData.deliveryBatch}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    deliveryBatch: e.target.value as 'Pagi/Siang' | 'Sore/Malam',
                    deliverySchedule:
                      e.target.value === 'Pagi/Siang' ? '12:00 - 13:00 WIB' : '18:00 - 19:00 WIB',
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
              >
                <option value="Pagi/Siang">Makan Siang (12:00 - 13:00 WIB)</option>
                <option value="Sore/Malam">Makan Malam (18:00 - 19:00 WIB)</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Total Biaya (Rp) *</label>
              <input
                type="number"
                required
                min={1}
                value={formData.totalPrice}
                onChange={(e) => setFormData({ ...formData, totalPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs font-bold text-emerald-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Metode Pembayaran</label>
              <div className="w-full px-3 py-2 border border-emerald-200 rounded-lg bg-emerald-50/70 text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5" />
                <span>QRIS Only (Non-Tunai)</span>
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Status Pembayaran QRIS</label>
              <select
                value={formData.paymentStatus}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    paymentStatus: e.target.value as 'Lunas' | 'Menunggu Pembayaran',
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white"
              >
                <option value="Lunas">Lunas (Sudah Bayar QRIS)</option>
                <option value="Menunggu Pembayaran">Menunggu Pembayaran</option>
              </select>
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Voucher Promo (Opsional)</label>
            <select
              value={formData.voucherCode}
              onChange={(e) => setFormData({ ...formData, voucherCode: e.target.value })}
              disabled={orderKind === 'package'}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs bg-white font-mono disabled:bg-slate-100"
            >
              <option value="">-- Tanpa Voucher --</option>
              {vouchers.map((v) => (
                <option key={v.id} value={v.code}>
                  {v.code} ({v.title})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Catatan Dapur / Alergi (Opsional)</label>
            <input
              type="text"
              placeholder="Contoh: Less oil, dressing terpisah, tanpa bawang"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-700 text-xs"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading || !formData.menuName}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white font-semibold disabled:opacity-50"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{loading ? 'Menyimpan...' : 'Simpan Pesanan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
