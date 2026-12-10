'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { AdminLayout } from '@/components/layout/admin-layout';
import { MealItem } from '@/lib/data-store';
import {
  CalendarDays,
  Plus,
  Trash2,
  Sun,
  Sunset,
  Search,
  Check,
  X,
  UtensilsCrossed,
  Clock,
} from 'lucide-react';

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'] as const;
type DayName = (typeof DAYS)[number];

const DAY_SHORT: Record<DayName, string> = {
  Senin: 'Sen',
  Selasa: 'Sel',
  Rabu: 'Rab',
  Kamis: 'Kam',
  Jumat: 'Jum',
};

const LUNCH_DELIVERY_TIME = '12:00 - 13:00 WIB';
const DINNER_DELIVERY_TIME = '18:00 - 19:00 WIB';

function parseMealDays(schedule?: string): DayName[] {
  const raw = (schedule || '').trim();
  if (!raw) return [];
  if (raw.toLowerCase() === 'setiap hari') {
    return [...DAYS];
  }
  const lower = raw.toLowerCase();
  return DAYS.filter((day) => lower.includes(day.toLowerCase()));
}

function serializeMealDays(days: DayName[]): string {
  const ordered = DAYS.filter((d) => days.includes(d));
  if (ordered.length === DAYS.length) return 'Setiap Hari';
  if (ordered.length === 1) return `Setiap Hari ${ordered[0]}`;
  if (ordered.length === 0) return 'Belum Dijadwalkan';
  return ordered.join(', ');
}

function isEveningMeal(deliveryTime?: string): boolean {
  const lower = (deliveryTime || '').toLowerCase();
  return (
    lower.includes('malam') ||
    lower.includes('sore') ||
    lower.includes('17:') ||
    lower.includes('17.') ||
    lower.includes('18:') ||
    lower.includes('18.') ||
    lower.includes('19:') ||
    lower.includes('19.') ||
    lower.includes('20:') ||
    lower.includes('20.')
  );
}

function getDefaultWibDay(): DayName {
  const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const utcDay = wibNow.getUTCDay();
  if (utcDay >= 1 && utcDay <= 5) {
    return DAYS[utcDay - 1];
  }
  return 'Senin';
}

export default function AdminMenuSchedulePage() {
  const [meals, setMeals] = useState<MealItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<DayName>(getDefaultWibDay);
  const [slotFilter, setSlotFilter] = useState<'Semua' | 'Siang' | 'Malam'>('Semua');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [showPickerModal, setShowPickerModal] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const getWeekDatesMap = () => {
    const now = new Date();
    const wibNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const utcDay = wibNow.getUTCDay();
    const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const map: Record<DayName, string> = {
      Senin: '',
      Selasa: '',
      Rabu: '',
      Kamis: '',
      Jumat: '',
    };
    DAYS.forEach((day, idx) => {
      const d = new Date(wibNow.getTime() + (diffToMonday + idx) * 24 * 60 * 60 * 1000);
      map[day] = `${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
    });
    return map;
  };

  const [weekDates, setWeekDates] = useState<Record<DayName, string>>(() => getWeekDatesMap());

  useEffect(() => {
    const timer = setInterval(() => {
      setWeekDates(getWeekDatesMap());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const fetchMeals = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/meals', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data)) {
        setMeals(json.data);
      }
    } catch (error) {
      console.error('Gagal memuat data menu:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMeals();
  }, [fetchMeals]);

  const updateMealSchedule = async (
    meal: MealItem,
    updates: { schedule?: string; deliveryTime?: string }
  ) => {
    setUpdatingId(meal.id);
    const prevMeals = meals;

    setMeals((curr) =>
      curr.map((m) =>
        m.id === meal.id
          ? {
              ...m,
              schedule: updates.schedule ?? m.schedule,
              deliveryTime: updates.deliveryTime ?? m.deliveryTime,
            }
          : m
      )
    );

    try {
      const res = await fetch(`/api/meals/${meal.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memperbarui jadwal menu');
      }
    } catch (error) {
      console.error(error);
      setMeals(prevMeals);
      alert('Gagal menyimpan perubahan jadwal menu ke server.');
    } finally {
      setUpdatingId(null);
    }
  };

  const toggleDayForMeal = (meal: MealItem, day: DayName) => {
    const currentDays = parseMealDays(meal.schedule);
    const exists = currentDays.includes(day);
    const nextDays = exists ? currentDays.filter((d) => d !== day) : [...currentDays, day];
    updateMealSchedule(meal, { schedule: serializeMealDays(nextDays) });
  };

  const setMealEveryday = (meal: MealItem) => {
    updateMealSchedule(meal, { schedule: 'Setiap Hari' });
  };

  const toggleMealSlot = (meal: MealItem, targetSlot: 'Siang' | 'Malam') => {
    const newDeliveryTime = targetSlot === 'Malam' ? DINNER_DELIVERY_TIME : LUNCH_DELIVERY_TIME;
    updateMealSchedule(meal, { deliveryTime: newDeliveryTime });
  };

  const mealsByDay = (day: DayName) =>
    meals.filter((m) => parseMealDays(m.schedule).includes(day));

  const selectedDayMeals = mealsByDay(selectedDay).filter((m) => {
    if (slotFilter === 'Siang') return !isEveningMeal(m.deliveryTime);
    if (slotFilter === 'Malam') return isEveningMeal(m.deliveryTime);
    return true;
  });

  const pickerFilteredMeals = meals.filter(
    (m) =>
      m.name.toLowerCase().includes(pickerSearch.toLowerCase()) ||
      m.category.toLowerCase().includes(pickerSearch.toLowerCase())
  );

  return (
    <AdminLayout>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-emerald-800" />
            <span>Jadwal Menu Mingguan</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur menu apa saja yang muncul pada hari Senin hingga Jumat serta sesi Makan Siang / Makan Malam.
          </p>
        </div>

        <button
          onClick={() => {
            setPickerSearch('');
            setShowPickerModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-lg shadow-xs transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Atur Menu Hari {selectedDay}</span>
        </button>
      </div>

      {/* Day Tabs (Senin - Minggu) */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {DAYS.map((day) => {
            const count = mealsByDay(day).length;
            const active = selectedDay === day;
            return (
              <button
                key={day}
                onClick={() => setSelectedDay(day)}
                className={`p-3 rounded-xl text-left transition-all border ${
                  active
                    ? 'bg-emerald-800 text-white border-emerald-800 shadow-xs'
                    : 'bg-slate-50/80 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-extrabold">{day}</span>
                    {weekDates[day] && (
                      <span className={`ml-1.5 text-[10px] font-semibold ${active ? 'text-emerald-200' : 'text-slate-400'}`}>
                        {weekDates[day]}
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {count}
                  </span>
                </div>
                <p className={`text-[10px] mt-1 ${active ? 'text-emerald-100' : 'text-slate-400'}`}>
                  {count === 0 ? 'Belum ada menu' : `${count} menu tampil`}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slot Filter & Info Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(['Semua', 'Siang', 'Malam'] as const).map((slot) => (
            <button
              key={slot}
              onClick={() => setSlotFilter(slot)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                slotFilter === slot
                  ? 'bg-emerald-800 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {slot === 'Siang' && <Sun className="w-3.5 h-3.5" />}
              {slot === 'Malam' && <Sunset className="w-3.5 h-3.5" />}
              <span>
                {slot === 'Semua'
                  ? `Semua Sesi (${mealsByDay(selectedDay).length})`
                  : slot === 'Siang'
                  ? 'Makan Siang'
                  : 'Makan Malam'}
              </span>
            </button>
          ))}
        </div>

        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>Checkout Siang: 00:00 - 11:00 WIB | Checkout Malam: 13:00 - 17:00 WIB</span>
        </div>
      </div>

      {/* Menu List for Selected Day */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200/80 p-12 text-center text-xs text-slate-400">
          Memuat jadwal menu...
        </div>
      ) : selectedDayMeals.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/80 p-12 text-center">
          <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-600">
            Belum ada menu yang dijadwalkan untuk hari {selectedDay}
            {slotFilter !== 'Semua' ? ` (${slotFilter})` : ''}.
          </p>
          <button
            onClick={() => setShowPickerModal(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Pilih Menu untuk Hari {selectedDay}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {selectedDayMeals.map((meal) => {
            const activeDays = parseMealDays(meal.schedule);
            const evening = isEveningMeal(meal.deliveryTime);
            const isSaving = updatingId === meal.id;

            return (
              <div
                key={meal.id}
                className={`bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col justify-between transition-opacity ${
                  isSaving ? 'opacity-60' : ''
                }`}
              >
                <div className="p-4 space-y-3">
                  {/* Meal Header */}
                  <div className="flex items-start gap-3">
                    <img
                      src={meal.imageUrl}
                      alt={meal.name}
                      className="w-16 h-16 rounded-lg object-cover bg-slate-100 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-slate-900 text-sm truncate">{meal.name}</h3>
                        <button
                          onClick={() => toggleDayForMeal(meal, selectedDay)}
                          disabled={isSaving}
                          title={`Hapus dari hari ${selectedDay}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {meal.category} &bull; {meal.calories} kkal &bull; Rp {meal.price.toLocaleString('id-ID')}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            evening
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-sky-50 text-sky-800 border border-sky-200'
                          }`}
                        >
                          {evening ? <Sunset className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
                          {evening ? 'Makan Malam' : 'Makan Siang'}
                        </span>
                        <span className="text-[10px] font-medium text-slate-500">
                          {meal.schedule}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Day Pills (Sen - Min) */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Hari Tampil
                      </span>
                      {activeDays.length < DAYS.length && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => setMealEveryday(meal)}
                          className="text-[10px] font-bold text-emerald-700 hover:underline"
                        >
                          Jadikan Setiap Hari
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {DAYS.map((day) => {
                        const checked = activeDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            disabled={isSaving}
                            onClick={() => toggleDayForMeal(meal, day)}
                            className={`py-1 rounded-md text-[10px] font-bold transition-colors ${
                              checked
                                ? 'bg-emerald-800 text-white'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            {DAY_SHORT[day]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Slot Switch */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Sesi Menu
                    </span>
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => toggleMealSlot(meal, 'Siang')}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors ${
                          !evening ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Siang
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => toggleMealSlot(meal, 'Malam')}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors ${
                          evening ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Malam
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Picker Modal for Selected Day */}
      {showPickerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-extrabold text-slate-900 text-base">
                  Pilih Menu untuk Hari {selectedDay}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Klik menu untuk menambahkan atau menghapusnya dari hari {selectedDay}.
                </p>
              </div>
              <button
                onClick={() => setShowPickerModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari nama atau kategori menu..."
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
            </div>

            <div className="p-3 overflow-y-auto space-y-2 flex-1">
              {pickerFilteredMeals.map((meal) => {
                const activeOnDay = parseMealDays(meal.schedule).includes(selectedDay);
                const isSaving = updatingId === meal.id;

                return (
                  <button
                    key={meal.id}
                    type="button"
                    disabled={isSaving}
                    onClick={() => toggleDayForMeal(meal, selectedDay)}
                    className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      activeOnDay
                        ? 'bg-emerald-50/60 border-emerald-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={meal.imageUrl}
                        alt={meal.name}
                        className="w-11 h-11 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{meal.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {meal.category} &bull; {meal.schedule}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        activeOnDay
                          ? 'bg-emerald-800 text-white'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {activeOnDay ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-100 flex justify-end bg-slate-50">
              <button
                onClick={() => setShowPickerModal(false)}
                className="px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
