'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { AdminLayout } from '@/components/layout/admin-layout';
import { CateringOrder } from '@/lib/data-store';
import {
  Calendar,
  Sun,
  Sunset,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Package,
  Truck,
  CheckCircle,
  Circle,
  Flame,
} from 'lucide-react';

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];
const ID_DAYS_FROM_UTC = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

interface DeliverySlot {
  id: string;
  sourceType: 'order' | 'subscription';
  customerName: string;
  customerPhone: string;
  address: string;
  addressDetail?: string;
  menuName: string;
  menuDetail: string;
  batch: 'Pagi/Siang' | 'Sore/Malam';
  time: string;
  portions: number;
  courier: string;
  status: 'Antri' | 'Dimasak' | 'Siap Kirim' | 'Dikirim' | 'Terkirim';
  paymentStatus: string;
}

interface DailyQueueItem {
  selection_id: string;
  subscription_id: string;
  customer_name: string;
  customer_phone: string;
  package_name: string;
  total_portions: number;
  remaining_portions: number;
  address: string;
  delivery_batch: 'Pagi/Siang' | 'Sore/Malam';
  meal_name: string;
  selection_source: string;
  delivery_status: string;
}

function getCurrentWibWeekDays(): Array<{ day: string; ymd: string; dateLabel: string; isToday: boolean }> {
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
  const jsDay = nowWib.getUTCDay(); // 0=Sun..6=Sat
  const monOffset = (jsDay + 6) % 7; // 0=Mon..6=Sun
  const todayYmd = `${nowWib.getUTCFullYear()}-${String(nowWib.getUTCMonth() + 1).padStart(2, '0')}-${String(
    nowWib.getUTCDate()
  ).padStart(2, '0')}`;

  return DAYS.map((dayName, idx) => {
    const dt = new Date(Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth(), nowWib.getUTCDate() - monOffset + idx));
    const ymd = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
    return {
      day: dayName,
      ymd,
      dateLabel: `${dt.getUTCDate()} ${ID_MONTHS_SHORT[dt.getUTCMonth()]}`,
      isToday: ymd === todayYmd,
    };
  });
}

function getDefaultOperationalDay(): string {
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
  const name = ID_DAYS_FROM_UTC[nowWib.getUTCDay()];
  return DAYS.includes(name) ? name : 'Senin';
}

function getWibYmdFromIso(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const wib = new Date(dt.getTime() + 7 * 3600 * 1000);
  return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, '0')}-${String(
    wib.getUTCDate()
  ).padStart(2, '0')}`;
}

function getWibDayNameFromIso(iso?: string): string {
  if (!iso) return 'Senin';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Senin';
  const wib = new Date(dt.getTime() + 7 * 3600 * 1000);
  const name = ID_DAYS_FROM_UTC[wib.getUTCDay()];
  return DAYS.includes(name) ? name : 'Senin';
}

function isSubscriptionPurchaseOrder(o: CateringOrder): boolean {
  const pkgDetailLower = String(o.packageDetail || '').toLowerCase();
  const pkgNameLower = String(o.packageName || '').toLowerCase();
  return (
    !pkgDetailLower.includes('porsi menu katering') &&
    (pkgNameLower.startsWith('paket ') ||
      pkgDetailLower.includes('siang & malam') ||
      pkgDetailLower.includes('box ('))
  );
}

function mapOrderStatusToSlotStatus(
  status: string
): 'Antri' | 'Dimasak' | 'Siap Kirim' | 'Dikirim' | 'Terkirim' {
  switch (status) {
    case 'Diproses':
      return 'Dimasak';
    case 'Dikirim':
      return 'Dikirim';
    case 'Selesai':
      return 'Terkirim';
    default:
      return 'Antri';
  }
}

function mapQueueStatusToSlotStatus(
  status: string
): 'Antri' | 'Dimasak' | 'Siap Kirim' | 'Dikirim' | 'Terkirim' {
  switch (status) {
    case 'Siap Disiapkan':
      return 'Siap Kirim';
    case 'Dalam Pengiriman':
      return 'Dikirim';
    case 'Terkirim':
      return 'Terkirim';
    default:
      return 'Antri';
  }
}

const statusColors: Record<string, string> = {
  Antri: 'bg-slate-100 text-slate-600',
  Dimasak: 'bg-amber-100 text-amber-700',
  'Siap Kirim': 'bg-sky-100 text-sky-700',
  Dikirim: 'bg-emerald-100 text-emerald-700',
  Terkirim: 'bg-emerald-800 text-white',
};

const statusIcon: Record<string, React.ReactNode> = {
  Antri: <Circle className="w-3 h-3" />,
  Dimasak: <Flame className="w-3 h-3" />,
  'Siap Kirim': <Package className="w-3 h-3" />,
  Dikirim: <Truck className="w-3 h-3" />,
  Terkirim: <CheckCircle className="w-3 h-3" />,
};

export default function AdminSchedulePage() {
  const weekDays = useMemo(() => getCurrentWibWeekDays(), []);
  const [selectedDay, setSelectedDay] = useState<string>(getDefaultOperationalDay);
  const [batchFilter, setBatchFilter] = useState<'Semua' | 'Pagi/Siang' | 'Sore/Malam'>('Semua');
  const [orders, setOrders] = useState<CateringOrder[]>([]);
  const [dailyQueueByDate, setDailyQueueByDate] = useState<Record<string, DailyQueueItem[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAllData() {
      try {
        const queuePromises = weekDays.map(async (wd) => {
          const res = await fetch(`/api/subscriptions/daily-queue?date=${wd.ymd}`, {
            cache: 'no-store',
          });
          if (!res.ok) return { ymd: wd.ymd, items: [] as DailyQueueItem[] };
          const json = await res.json();
          return {
            ymd: wd.ymd,
            items: json?.success && Array.isArray(json?.data?.items) ? (json.data.items as DailyQueueItem[]) : [],
          };
        });

        const [ordersRes, ...queueResults] = await Promise.all([
          fetch('/api/orders', { cache: 'no-store' }),
          ...queuePromises,
        ]);

        if (ordersRes.ok) {
          const json = await ordersRes.json();
          if (json.success && Array.isArray(json.data)) {
            setOrders(json.data);
          }
        }

        const qMap: Record<string, DailyQueueItem[]> = {};
        for (const q of queueResults) {
          qMap[q.ymd] = q.items;
        }
        setDailyQueueByDate(qMap);
      } catch (err) {
        console.warn('Gagal memuat jadwal pengiriman dari backend:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAllData();
  }, [weekDays]);

  const slotsByDay = useMemo(() => {
    const map: Record<string, DeliverySlot[]> = {};
    for (const wd of weekDays) {
      map[wd.day] = [];
    }

    // 1. Pesanan Menu Biasa Lunas pada minggu WIB berjalan
    const eligibleRegularOrders = orders.filter(
      (o) =>
        !isSubscriptionPurchaseOrder(o) &&
        o.status !== 'Menunggu Pembayaran' &&
        o.status !== 'Dibatalkan' &&
        (o.paymentStatus === 'Lunas' || o.paymentStatus === 'COD')
    );

    for (const o of eligibleRegularOrders) {
      const orderYmd = getWibYmdFromIso(o.createdAt);
      const matchedWeekDay = weekDays.find((wd) => wd.ymd === orderYmd);
      const dayName = matchedWeekDay
        ? matchedWeekDay.day
        : DAYS.includes(o.day || '')
        ? (o.day as string)
        : getWibDayNameFromIso(o.createdAt);

      if (!map[dayName]) continue;
      map[dayName].push({
        id: o.id,
        sourceType: 'order',
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        address: o.customerAddress,
        addressDetail: o.addressDetail,
        menuName: o.menuName || o.packageName,
        menuDetail: o.menuDetail || o.packageDetail,
        batch: o.deliveryBatch === 'Sore/Malam' ? 'Sore/Malam' : 'Pagi/Siang',
        time:
          o.deliverySchedule ||
          (o.deliveryBatch === 'Sore/Malam' ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB'),
        portions: o.portionsCount || 1,
        courier: o.courierName || 'Kurir NutriMeal',
        status: mapOrderStatusToSlotStatus(o.status),
        paymentStatus: o.paymentStatus || 'Lunas',
      });
    }

    // 2. Pengiriman Langganan Harian (subscription_daily_selections) per tanggal pada minggu WIB berjalan
    for (const wd of weekDays) {
      const qItems = dailyQueueByDate[wd.ymd] || [];
      for (const item of qItems) {
        map[wd.day].push({
          id: item.selection_id,
          sourceType: 'subscription',
          customerName: item.customer_name,
          customerPhone: item.customer_phone,
          address: item.address || 'Alamat belum dilengkapi',
          menuName: item.meal_name,
          menuDetail: `${item.package_name} (Sisa ${item.remaining_portions}/${item.total_portions} Porsi)`,
          batch: item.delivery_batch === 'Sore/Malam' ? 'Sore/Malam' : 'Pagi/Siang',
          time: item.delivery_batch === 'Sore/Malam' ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB',
          portions: 1,
          courier: 'Kurir Langganan NutriMeal',
          status: mapQueueStatusToSlotStatus(item.delivery_status),
          paymentStatus: 'Langganan Aktif',
        });
      }
    }

    return map;
  }, [orders, dailyQueueByDate, weekDays]);

  const dayIndex = DAYS.indexOf(selectedDay);
  const selectedWeekInfo = weekDays.find((wd) => wd.day === selectedDay) || weekDays[0];
  const daySlots = slotsByDay[selectedDay] || [];
  const slots = daySlots.filter((s) => batchFilter === 'Semua' || s.batch === batchFilter);

  const siangSlots = daySlots.filter((s) => s.batch === 'Pagi/Siang');
  const soreSlots = daySlots.filter((s) => s.batch === 'Sore/Malam');

  const prevDay = () => setSelectedDay(DAYS[Math.max(0, dayIndex - 1)]);
  const nextDay = () => setSelectedDay(DAYS[Math.min(DAYS.length - 1, dayIndex + 1)]);

  return (
    <AdminLayout>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Calendar className="w-6 h-6 text-emerald-800" />
            <span>Jadwal Pengiriman Harian</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Terintegrasi real-time dengan pesanan menu Lunas (QRIS) dan antrean kiriman langganan harian per tanggal WIB.
          </p>
        </div>
      </div>

      {/* Day Navigator */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-3">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={prevDay}
            disabled={dayIndex === 0}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4 text-slate-600" />
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto flex-1 justify-center">
            {weekDays.map((wd) => {
              const count = (slotsByDay[wd.day] || []).length;
              return (
                <button
                  key={wd.day}
                  onClick={() => setSelectedDay(wd.day)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex flex-col items-center min-w-[85px] ${
                    selectedDay === wd.day
                      ? 'bg-emerald-800 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span>
                    {wd.day}
                    {wd.isToday ? ' (Hari ini)' : ''}
                  </span>
                  <span
                    className={`text-[10px] font-semibold mt-0.5 ${
                      selectedDay === wd.day ? 'text-emerald-200' : 'text-slate-400'
                    }`}
                  >
                    {wd.dateLabel} &bull; {count} antar
                  </span>
                </button>
              );
            })}
          </div>

          <button
            onClick={nextDay}
            disabled={dayIndex === DAYS.length - 1}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4">
          <p className="text-[11px] text-slate-500 font-semibold">Total Pengiriman</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{daySlots.length}</p>
          <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
            {selectedDay}, {selectedWeekInfo?.dateLabel}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4">
          <p className="text-[11px] text-slate-500 font-semibold">Batch Pagi/Siang</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{siangSlots.length}</p>
          <p className="text-[11px] text-sky-700 font-medium mt-0.5">Kirim 12:00 - 13:00 WIB</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4">
          <p className="text-[11px] text-slate-500 font-semibold">Batch Sore/Malam</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{soreSlots.length}</p>
          <p className="text-[11px] text-amber-700 font-medium mt-0.5">Kirim 18:00 - 19:00 WIB</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4">
          <p className="text-[11px] text-slate-500 font-semibold">Total Porsi</p>
          <p className="text-2xl font-black text-slate-900 mt-1">
            {daySlots.reduce((acc, s) => acc + s.portions, 0)}
          </p>
          <p className="text-[11px] text-slate-500 font-medium mt-0.5">Box akan disiapkan</p>
        </div>
      </div>

      {/* Batch Filter */}
      <div className="flex items-center gap-1.5">
        {(['Semua', 'Pagi/Siang', 'Sore/Malam'] as const).map((batch) => (
          <button
            key={batch}
            onClick={() => setBatchFilter(batch)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
              batchFilter === batch
                ? 'bg-emerald-800 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {batch === 'Pagi/Siang' && <Sun className="w-3.5 h-3.5" />}
            {batch === 'Sore/Malam' && <Sunset className="w-3.5 h-3.5" />}
            {batch === 'Semua' && <Calendar className="w-3.5 h-3.5" />}
            <span>{batch}</span>
          </button>
        ))}
      </div>

      {/* Delivery Slots */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200/80 p-12 text-center text-xs text-slate-400">
          Memuat antrean jadwal pengiriman...
        </div>
      ) : slots.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/80 p-12 text-center">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-500">
            Tidak ada pengiriman terkonfirmasi hari {selectedDay} ({selectedWeekInfo?.dateLabel})
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {batchFilter !== 'Semua'
              ? `untuk batch ${batchFilter}`
              : 'Pesanan yang belum dibayar atau dibatalkan tidak dimasukkan ke jadwal.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {slots.map((slot) => (
            <div
              key={slot.id}
              className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 hover:shadow-md transition-shadow"
            >
              {/* Slot Header */}
              <div className="flex items-center justify-between mb-3 gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                      slot.batch === 'Sore/Malam'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {slot.batch === 'Sore/Malam' ? (
                      <Sunset className="w-3 h-3" />
                    ) : (
                      <Sun className="w-3 h-3" />
                    )}
                    {slot.batch}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${statusColors[slot.status]}`}
                  >
                    {statusIcon[slot.status]}
                    {slot.status}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      slot.sourceType === 'subscription'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {slot.paymentStatus}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[11px] text-slate-500 shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>{slot.time}</span>
                </div>
              </div>

              {/* Customer */}
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-full bg-emerald-800 text-white text-xs font-black flex items-center justify-center shrink-0">
                  {slot.customerName.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900">{slot.customerName}</p>
                  <p className="text-[11px] text-slate-400">
                    #{slot.id} &bull; {slot.customerPhone}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-emerald-800">{slot.portions}x Porsi</p>
                </div>
              </div>

              {/* Menu */}
              <div className="mt-3 p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-xs">
                <p className="font-bold text-slate-900">{slot.menuName}</p>
                <p className="text-slate-500 mt-0.5">{slot.menuDetail}</p>
              </div>

              {/* Address & Courier */}
              <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{slot.address}</span>
                    {slot.addressDetail && (
                      <span className="text-emerald-700 font-medium ml-1">&bull; {slot.addressDetail}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-700">{slot.courier}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}
