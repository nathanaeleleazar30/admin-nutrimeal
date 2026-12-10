'use client';

import React, { useState, useRef, useEffect } from 'react';
import { AdminLayout } from '@/components/layout/admin-layout';
import {
  MessageSquare,
  Send,
  Search,
  Phone,
  CheckCircle2,
} from 'lucide-react';

interface ServiceTicket {
  id: string;
  category: 'Ubah Alamat' | 'Jadwal Makan' | 'Pause Langganan' | 'Cek Kurir' | 'Konsultasi Alergi' | 'Invoice';
  title: string;
  details: string;
  status: 'Diproses' | 'Terverifikasi' | 'Selesai';
}

interface ChatMessage {
  id: string;
  sender: 'admin' | 'customer';
  text: string;
  time: string;
  read: boolean;
  ticket?: ServiceTicket;
}

interface Conversation {
  id: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAvatar?: string | null;
  lastMessage: string;
  lastTime: string;
  unreadCount: number;
  isOnline: boolean;
  messages: ChatMessage[];
}

const initialConversations: Conversation[] = [];

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000')
  .replace(/\/api\/?$/, '')
  .replace(/\/$/, '');

function resolveAvatarUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return `${API_BASE}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function CustomerAvatar({
  name,
  avatarUrl,
  sizeClass = 'w-9 h-9 text-xs',
}: {
  name: string;
  avatarUrl?: string | null;
  sizeClass?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const src = !imgError ? resolveAvatarUrl(avatarUrl) : null;
  const initials = (name || 'PL').slice(0, 2).toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-emerald-800 text-white flex items-center justify-center font-black shrink-0`}
    >
      {initials}
    </div>
  );
}

export default function AdminChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>(initialConversations);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;

  // Sinkronisasi realtime data percakapan dari Express backend
  const fetchConversations = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/conversations`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setConversations(json.data);
          setSelectedConvId((prev) => {
            if (json.data.length === 0) return null;
            if (!prev) return json.data[0].id;
            const exists = json.data.some((c: Conversation) => c.id === prev);
            return exists ? prev : json.data[0].id;
          });
        }
      }
    } catch {
      // Jika server Express offline sementara, biarkan state terakhir
    }
  };

  useEffect(() => {
    fetchConversations();
    const interval = setInterval(fetchConversations, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedConv?.messages]);

  const handleSelectConv = async (convId: string) => {
    setSelectedConvId(convId);
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? { ...c, unreadCount: 0, messages: c.messages.map((m) => ({ ...m, read: true })) }
          : c
      )
    );
    try {
      await fetch(`${API_BASE}/api/chat/conversations/${convId}/read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ readerType: 'admin' }),
      });
    } catch (_) {}
  };

  const handleSend = async (customText?: string, ticketData?: ServiceTicket) => {
    const textToSend = customText ?? inputText.trim();
    if (!textToSend || !selectedConvId) return;

    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const newMessage: ChatMessage = {
      id: `m-${Date.now()}`,
      sender: 'admin',
      text: textToSend,
      time: timeStr,
      read: true,
      ticket: ticketData,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === selectedConvId
          ? {
              ...c,
              messages: [...c.messages, newMessage],
              lastMessage: textToSend,
              lastTime: timeStr,
            }
          : c
      )
    );
    if (!customText) setInputText('');

    try {
      await fetch(`${API_BASE}/api/chat/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: selectedConvId,
          customerId: selectedConv?.customerId,
          sender: 'admin',
          text: textToSend,
          time: timeStr,
          ticket: ticketData,
          customerName: selectedConv?.customerName,
          customerPhone: selectedConv?.customerPhone,
        }),
      });
      fetchConversations();
    } catch (err) {
      console.warn('Gagal sinkronisasi pesan ke server:', err);
    }
  };

  const filteredConvs = conversations.filter(
    (c) =>
      c.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.customerPhone.includes(searchQuery)
  );

  const totalUnread = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  return (
    <AdminLayout>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-emerald-800" />
            <span>Chat &amp; CS Pelanggan (NutriCare)</span>
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-500 text-white">
                {totalUnread} Baru
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Tangani layanan pelanggan, perubahan alamat, jeda langganan, dan koordinasi pengiriman langsung.
          </p>
        </div>
      </div>

      {/* Chat Layout */}
      <div className="flex h-[calc(100vh-220px)] min-h-[500px] bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Sidebar: Conversation List */}
        <div className="w-72 shrink-0 border-r border-slate-100 flex flex-col">
          {/* Search */}
          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari pelanggan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-700"
              />
            </div>
          </div>

          {/* Conversation Items */}
          <div className="flex-1 overflow-y-auto">
            {filteredConvs.length === 0 ? (
              <p className="p-4 text-xs text-slate-400 text-center">Belum ada percakapan masuk.</p>
            ) : (
              filteredConvs.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => handleSelectConv(conv.id)}
                  className={`w-full text-left px-4 py-3.5 border-b border-slate-50 hover:bg-slate-50 transition-colors ${
                    selectedConvId === conv.id ? 'bg-emerald-50 border-l-2 border-l-emerald-700' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <CustomerAvatar
                      name={conv.customerName}
                      avatarUrl={conv.customerAvatar}
                      sizeClass="w-9 h-9 text-xs"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-slate-900 truncate">{conv.customerName}</p>
                        <span className="text-[10px] text-slate-400 shrink-0">{conv.lastTime}</span>
                      </div>
                      <div className="flex items-center justify-between mt-0.5">
                        <p className="text-[11px] text-slate-500 truncate">{conv.lastMessage}</p>
                        {conv.unreadCount > 0 && (
                          <span className="ml-1 shrink-0 w-4 h-4 rounded-full bg-emerald-700 text-white text-[9px] font-bold flex items-center justify-center">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Main Chat Area */}
        {selectedConv ? (
          <div className="flex-1 flex flex-col">
            {/* Chat Header */}
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <CustomerAvatar
                  name={selectedConv.customerName}
                  avatarUrl={selectedConv.customerAvatar}
                  sizeClass="w-9 h-9 text-xs"
                />
                <div>
                  <p className="text-sm font-bold text-slate-900">{selectedConv.customerName}</p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    <span>{selectedConv.customerPhone || '-'}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedConv.customerPhone && (
                  <a
                    href={`https://wa.me/${selectedConv.customerPhone.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                )}
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {selectedConv.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.sender === 'admin' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.sender === 'customer' && (
                    <div className="mr-2 mt-auto">
                      <CustomerAvatar
                        name={selectedConv.customerName}
                        avatarUrl={selectedConv.customerAvatar}
                        sizeClass="w-7 h-7 text-[10px]"
                      />
                    </div>
                  )}
                  <div
                    className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-xs leading-relaxed ${
                      msg.sender === 'admin'
                        ? 'bg-emerald-800 text-white rounded-br-sm'
                        : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                    }`}
                  >
                    <p>{msg.text}</p>

                    {msg.ticket && (
                      <div className="mt-2.5 p-3 rounded-xl bg-emerald-900/40 border border-emerald-500/40 text-emerald-100 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-[10px] tracking-wider uppercase text-emerald-300">
                            TIKET LAYANAN #{msg.ticket.id}
                          </span>
                          <span className="px-2 py-0.2 rounded-full text-[9px] font-bold bg-emerald-500 text-white">
                            {msg.ticket.status}
                          </span>
                        </div>
                        <p className="font-bold text-white text-xs">{msg.ticket.title}</p>
                        <p className="text-[11px] text-emerald-200">{msg.ticket.details}</p>
                      </div>
                    )}

                    <p
                      className={`text-[10px] mt-1 text-right flex items-center justify-end gap-1 ${
                        msg.sender === 'admin' ? 'text-emerald-200' : 'text-slate-400'
                      }`}
                    >
                      <span>{msg.time}</span>
                      {msg.sender === 'admin' && (
                        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-300" />
                      )}
                    </p>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <div className="px-4 py-3 border-t border-slate-100">
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <input
                  type="text"
                  placeholder="Ketik balasan CS NutriCare atau instruksi kurir..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                  className="flex-1 bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none"
                />
                <button
                  onClick={() => handleSend()}
                  disabled={!inputText.trim()}
                  className="w-8 h-8 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white flex items-center justify-center disabled:opacity-40 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <MessageSquare className="w-12 h-12 text-slate-200 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-400">Pilih percakapan</p>
              <p className="text-xs text-slate-300 mt-1">
                Klik salah satu pelanggan untuk membuka percakapan
              </p>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
