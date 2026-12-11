'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { AdminLayout } from '@/components/layout/admin-layout';
import {
  Bell,
  Package,
  CheckCircle2,
  MessageSquare,
  UtensilsCrossed,
  Ticket,
  Layers,
  X,
  Filter,
  BellOff,
  RefreshCw,
} from 'lucide-react';

type NotifCategory = 'Semua' | 'Pesanan' | 'Menu' | 'Voucher' | 'Chat' | 'Lainnya';

interface AdminNotificationRow {
  id: number;
  type: 'order' | 'menu' | 'voucher' | 'package' | 'customer' | 'chat' | 'system';
  title: string;
  body: string;
  route: string;
  is_read: boolean;
  created_at: string;
}

const categoryFilters: NotifCategory[] = ['Semua', 'Pesanan', 'Menu', 'Voucher', 'Chat', 'Lainnya'];

function mapTypeToCategory(type: AdminNotificationRow['type']): NotifCategory {
  if (type === 'order') return 'Pesanan';
  if (type === 'menu') return 'Menu';
  if (type === 'voucher') return 'Voucher';
  if (type === 'chat') return 'Chat';
  return 'Lainnya';
}

function formatRelativeTime(isoStr: string): string {
  const diffMs = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} menit yang lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam yang lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari yang lalu`;
}

const typeIcon: Record<string, React.ReactNode> = {
  order: <Package className="w-4 h-4 text-emerald-600" />,
  menu: <UtensilsCrossed className="w-4 h-4 text-sky-600" />,
  voucher: <Ticket className="w-4 h-4 text-amber-600" />,
  chat: <MessageSquare className="w-4 h-4 text-indigo-600" />,
  package: <Layers className="w-4 h-4 text-purple-600" />,
  customer: <Layers className="w-4 h-4 text-purple-600" />,
  system: <Layers className="w-4 h-4 text-slate-600" />,
};

const typeBg: Record<string, string> = {
  order: 'bg-emerald-50',
  menu: 'bg-sky-50',
  voucher: 'bg-amber-50',
  chat: 'bg-indigo-50',
  package: 'bg-purple-50',
  customer: 'bg-purple-50',
  system: 'bg-slate-100',
};

export default function AdminNotificationsPage() {
  const [notifications, setNotifications] = useState<AdminNotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<NotifCategory>('Semua');

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-notifications?limit=50', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data)) {
        setNotifications(json.data);
      }
    } catch {
      // Abaikan sementara jika server belum aktif
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 15_000);
    const onRefresh = () => {
      fetchNotifications();
    };
    window.addEventListener('nutrimeal:refresh-notifications', onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('nutrimeal:refresh-notifications', onRefresh);
    };
  }, [fetchNotifications]);

  const filtered = notifications.filter(
    (n) => categoryFilter === 'Semua' || mapTypeToCategory(n.type) === categoryFilter
  );

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await fetch('/api/admin-notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => {});
    window.dispatchEvent(new Event('nutrimeal:refresh-notifications'));
  };

  const markRead = async (id: number) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    await fetch('/api/admin-notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).catch(() => {});
    window.dispatchEvent(new Event('nutrimeal:refresh-notifications'));
  };

  const deleteNotif = async (id: number) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await fetch(`/api/admin-notifications?id=${id}`, {
      method: 'DELETE',
    }).catch(() => {});
    window.dispatchEvent(new Event('nutrimeal:refresh-notifications'));
  };

  return (
    <AdminLayout>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Bell className="w-6 h-6 text-emerald-800" />
            <span>Notifikasi &amp; Pemberitahuan</span>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-500 text-white">
                {unreadCount} Baru
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pantau pesanan baru masuk, penambahan menu &amp; voucher, serta pesan chat pelanggan secara real-time.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={fetchNotifications}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Tandai Semua Dibaca</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-1.5 overflow-x-auto">
        <Filter className="w-4 h-4 text-slate-400 shrink-0" />
        {categoryFilters.map((cat) => {
          const count =
            cat === 'Semua'
              ? notifications.length
              : notifications.filter((n) => mapTypeToCategory(n.type) === cat).length;
          return (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                categoryFilter === cat
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <span>{cat}</span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                  categoryFilter === cat ? 'bg-emerald-700 text-emerald-100' : 'bg-slate-200 text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Notification List */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-xs text-slate-400">
            Memuat riwayat notifikasi...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <BellOff className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-500">Belum ada notifikasi</p>
            <p className="text-xs text-slate-400 mt-1">
              Notifikasi pesanan masuk, menu baru, voucher, dan chat pelanggan akan muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((notif) => (
              <div
                key={notif.id}
                className={`px-5 py-4 flex items-start gap-3.5 transition-colors hover:bg-slate-50/60 ${
                  !notif.is_read ? 'bg-emerald-50/30' : ''
                }`}
              >
                {/* Icon */}
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    typeBg[notif.type] || typeBg.system
                  }`}
                >
                  {typeIcon[notif.type] || typeIcon.system}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p
                        className={`text-sm font-bold ${
                          !notif.is_read ? 'text-slate-900' : 'text-slate-700'
                        }`}
                      >
                        {notif.title}
                        {!notif.is_read && (
                          <span className="ml-2 inline-block w-2 h-2 rounded-full bg-emerald-500 align-middle" />
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{notif.body}</p>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      {!notif.is_read && (
                        <button
                          onClick={() => markRead(notif.id)}
                          title="Tandai dibaca"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => deleteNotif(notif.id)}
                        title="Hapus notifikasi"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 mt-1.5">
                    <span className="text-[11px] text-slate-400">
                      {formatRelativeTime(notif.created_at)}
                    </span>
                    {notif.route && (
                      <Link
                        href={notif.route}
                        onClick={() => !notif.is_read && markRead(notif.id)}
                        className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                      >
                        Buka halaman →
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Summary */}
      <div className="text-center text-xs text-slate-400 pb-2">
        Menampilkan <span className="font-semibold text-slate-600">{filtered.length}</span> notifikasi &bull;{' '}
        <span className="font-semibold text-emerald-700">{unreadCount} belum dibaca</span>
      </div>
    </AdminLayout>
  );
}
