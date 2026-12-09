'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  UtensilsCrossed,
  Package,
  ShoppingBag,
  Users,
  BarChart3,
  Leaf,
  LogOut,
  Bell,
  MessageSquare,
  Calendar,
  CalendarDays,
  ClipboardList,
  HelpCircle,
  Ticket,
} from 'lucide-react';

const mainMenuItems = [
  {
    name: 'Dashboard',
    href: '/',
    icon: LayoutDashboard,
  },
  {
    name: 'Kelola Menu',
    href: '/admin/menu',
    icon: UtensilsCrossed,
  },
  {
    name: 'Jadwal Menu Mingguan',
    href: '/admin/menu-schedule',
    icon: CalendarDays,
  },
  {
    name: 'Paket Langganan',
    href: '/admin/packages',
    icon: Package,
  },
  {
    name: 'Antrean Langganan',
    href: '/admin/subscription-queue',
    icon: ClipboardList,
  },
  {
    name: 'Kelola Pesanan',
    href: '/admin/orders',
    icon: ShoppingBag,
  },
  {
    name: 'Jadwal Pengiriman',
    href: '/admin/schedule',
    icon: Calendar,
  },
  {
    name: 'Voucher & Promo',
    href: '/admin/vouchers',
    icon: Ticket,
  },
  {
    name: 'Data Pelanggan',
    href: '/admin/customers',
    icon: Users,
  },
  {
    name: 'Chat & CS Pelanggan',
    href: '/admin/chat',
    icon: MessageSquare,
  },
  {
    name: 'Notifikasi',
    href: '/admin/notifications',
    icon: Bell,
  },
  {
    name: 'Laporan Penjualan',
    href: '/admin/reports',
    icon: BarChart3,
  },
];

const systemMenuItems = [
  {
    name: 'FAQ & Bantuan',
    href: '/admin/faq',
    icon: HelpCircle,
  },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 bg-white border-r border-slate-200/80 flex flex-col shrink-0 sticky top-0 h-screen select-none">
      {/* Brand Header */}
      <div className="p-4 flex items-center gap-3 border-b border-slate-100">
        <div className="w-10 h-10 rounded-xl overflow-hidden border border-slate-100 shadow-sm shrink-0 bg-white flex items-center justify-center">
          <Image
            src="/logo.png"
            alt="NutriMeal Admin Logo"
            width={40}
            height={40}
            className="w-full h-full object-cover"
            priority
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-extrabold text-lg text-slate-900 tracking-tight">Nutri</span>
          <span className="font-extrabold text-lg text-emerald-400 bg-slate-950 px-2 py-0.5 rounded-lg tracking-tight leading-tight">
            Meal
          </span>
        </div>
      </div>

      {/* Navigation Sections */}
      <div className="flex-1 py-4 px-3 space-y-6 overflow-y-auto">
        {/* Menu Utama */}
        <div>
          <h2 className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
            Menu Utama
          </h2>
          <nav className="space-y-1">
            {mainMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname?.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-emerald-700 text-white shadow-sm font-semibold'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white' : 'text-slate-500'
                    }`}
                  />
                  <span className="flex-1">{item.name}</span>
                  {'badge' in item && (item as any).badge ? (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-500 text-white">
                      {(item as any).badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sistem */}
        <div>
          <h2 className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
            Sistem
          </h2>
          <nav className="space-y-1">
            {systemMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname?.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-emerald-700 text-white shadow-sm font-semibold'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white' : 'text-slate-500'
                    }`}
                  />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer Profile or Status */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/50">
        <Link
          href="/admin/login"
          className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
        >
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Server API Aktif</span>
          </div>
          <LogOut className="w-3.5 h-3.5 text-slate-400" />
        </Link>
      </div>
    </aside>
  );
}
