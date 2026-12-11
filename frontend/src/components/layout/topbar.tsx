'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import {
  Calendar,
  Bell,
  Package,
  UtensilsCrossed,
  Ticket,
  Layers,
  Menu,
  CheckCheck,
  MessageSquare,
} from 'lucide-react';

interface AdminNotificationItem {
  id: number;
  type: 'order' | 'menu' | 'voucher' | 'package' | 'customer' | 'chat' | 'system';
  title: string;
  body: string;
  route: string;
  is_read: boolean;
  created_at: string;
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

export function Topbar({ onMenuToggle }: { onMenuToggle?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [todayLabel, setTodayLabel] = useState('');
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [adminProfile, setAdminProfile] = useState<{
    name: string;
    email: string;
    role: string;
  } | null>(null);

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.success && json.data) {
          setAdminProfile(json.data);
        }
      })
      .catch(() => {});
  }, []);

  const handleLogout = async () => {
    setShowProfileMenu(false);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Abaikan error network
    }
    router.replace('/admin/login');
    router.refresh();
  };

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-notifications', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.success) {
        setNotifications(Array.isArray(json.data) ? json.data : []);
        setUnreadCount(Number(json.unreadCount || 0));
      }
    } catch {
      // Abaikan sementara jika backend belum aktif
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 15_000);
    const onRefresh = () => {
      loadNotifications();
    };
    window.addEventListener('nutrimeal:refresh-notifications', onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('nutrimeal:refresh-notifications', onRefresh);
    };
  }, [loadNotifications, pathname]);

  const markAsRead = async (item: AdminNotificationItem) => {
    if (!item.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch('/api/admin-notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      }).catch(() => {});
    }
    setShowNotifications(false);
    if (item.route) {
      router.push(item.route);
    }
  };

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    await fetch('/api/admin-notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => {});
  };

  useEffect(() => {
    const updateDate = () => {
      const formatted = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date());
      setTodayLabel(formatted);
    };
    updateDate();
    const timer = setInterval(updateDate, 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="h-[72px] bg-white border-b border-slate-200/80 px-6 flex items-center justify-between sticky top-0 z-30 shadow-xs">
      {/* Left: Mobile Toggle & NutriMeal Brand Logo */}
      <div className="flex items-center gap-3.5">
        {onMenuToggle && (
          <button
            onClick={onMenuToggle}
            className="md:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Toggle Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <Link href="/" className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl overflow-hidden border border-slate-200/80 shadow-xs shrink-0 bg-white flex items-center justify-center">
            <Image
              src="/logo.png"
              alt="NutriMeal Admin Logo"
              width={44}
              height={44}
              className="w-full h-full object-cover"
              priority
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-black text-2xl text-slate-900 tracking-tight">Nutri</span>
            <span className="font-black text-2xl text-emerald-400 bg-slate-950 px-2.5 py-0.5 rounded-lg tracking-tight leading-tight">
              Meal
            </span>
          </div>
        </Link>
        <div className="hidden lg:flex items-center gap-3 pl-3 ml-1 border-l border-slate-200 h-8">
          <span className="text-xs font-semibold text-slate-500 tracking-wide">
            Portal Manajemen Katering Sehat &amp; Langganan
          </span>
        </div>
      </div>

      {/* Right: Date Chip, Notification, User Profile */}
      <div className="flex items-center gap-3">
        {/* Date Chip */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200/80 rounded-lg text-xs font-medium text-slate-700">
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <span>Hari ini : <span className="font-semibold text-slate-900">{todayLabel || '...'}</span></span>
        </div>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            onClick={() => {
              const next = !showNotifications;
              setShowNotifications(next);
              if (next) loadNotifications();
            }}
            className="relative p-2 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Notifikasi"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs z-50">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-semibold text-slate-900">Aktivitas &amp; Notifikasi</span>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <>
                      <span className="text-[10px] bg-red-50 text-red-600 px-1.5 py-0.5 rounded-full font-bold">
                        {unreadCount} Baru
                      </span>
                      <button
                        onClick={markAllRead}
                        title="Tandai semua sudah dibaca"
                        className="text-[10px] text-emerald-700 hover:underline font-semibold inline-flex items-center gap-0.5"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>Dibaca</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100 mt-2 max-h-72 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="py-6 text-center text-slate-400 text-[11px]">
                    Belum ada aktivitas terbaru.
                  </div>
                ) : (
                  notifications.map((item) => {
                    const iconEl =
                      item.type === 'order' ? (
                        <Package className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : item.type === 'menu' ? (
                        <UtensilsCrossed className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                      ) : item.type === 'voucher' ? (
                        <Ticket className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      ) : item.type === 'chat' ? (
                        <MessageSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      ) : (
                        <Layers className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                      );

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => markAsRead(item)}
                        className={`w-full text-left py-2.5 px-1.5 rounded-lg flex items-start gap-2.5 hover:bg-slate-50 transition-colors ${
                          !item.is_read ? 'bg-emerald-50/40' : ''
                        }`}
                      >
                        {iconEl}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-slate-800 truncate">{item.title}</p>
                            {!item.is_read && (
                              <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 line-clamp-2">{item.body}</p>
                          <span className="text-[10px] text-slate-400">
                            {formatRelativeTime(item.created_at)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="pt-2 mt-2 border-t border-slate-100 text-center">
                <Link
                  href="/admin/notifications"
                  onClick={() => setShowNotifications(false)}
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                >
                  Lihat semua notifikasi →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <div className="relative">
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center gap-3 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <div className="w-8 h-8 rounded-full bg-emerald-800 border border-emerald-900 flex items-center justify-center text-xs font-bold text-white overflow-hidden shadow-xs">
              <span className="select-none">
                {(adminProfile?.name || 'AD').slice(0, 2).toUpperCase()}
              </span>
            </div>
            <div className="text-left hidden sm:block">
              <p className="text-xs font-bold text-slate-800 leading-tight">
                {adminProfile?.name || 'Admin'}
              </p>
              <p className="text-[10px] text-emerald-700 font-semibold">
                {adminProfile?.role === 'superadmin' ? 'Superadmin NutriMeal' : 'Admin NutriMeal'}
              </p>
            </div>
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 text-xs z-50">
              <div className="px-3 py-2 border-b border-slate-100">
                <p className="font-bold text-slate-800">{adminProfile?.name || 'Admin'}</p>
                <p className="text-[10px] text-slate-500">{adminProfile?.email || '-'}</p>
                <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  DATABASE CONNECTED
                </span>
              </div>
              <Link
                href="/admin/settings"
                onClick={() => setShowProfileMenu(false)}
                className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 text-slate-700 block transition-colors"
              >
                Pengaturan Katering
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-3 py-2 rounded-lg hover:bg-red-50 text-red-600 block transition-colors"
              >
                Keluar (Logout)
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
