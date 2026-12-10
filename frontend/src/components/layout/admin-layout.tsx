'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000')
  .replace(/\/api\/?$/, '')
  .replace(/\/$/, '');

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Kirim heartbeat kehadiran Admin ke backend selama dashboard Web Admin terbuka
  useEffect(() => {
    const pingPresence = () => {
      fetch(`${API_BASE}/api/chat/admin-presence`, {
        method: 'POST',
        keepalive: true,
      }).catch(() => {});
    };

    pingPresence();
    const timer = setInterval(pingPresence, 20000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      {/* Global Sticky Topbar with Logo & NutriMeal Brand */}
      <Topbar onMenuToggle={() => setMobileMenuOpen(!mobileMenuOpen)} />

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10">
            <Sidebar isMobileOverlay />
          </div>
        </div>
      )}

      {/* Body: Sidebar + Main Content */}
      <div className="flex-1 flex min-w-0">
        <div className="hidden md:block">
          <Sidebar />
        </div>

        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6 min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
