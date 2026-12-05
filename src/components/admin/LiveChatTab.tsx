import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCheck,
  ExternalLink,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthSession, Customer, Lead, LiveChatMessage, Order } from '../../types';
import { api } from '../../services/api';
import {
  buildWaMeUrl,
  formatDateTimeId,
  formatRelativeTime,
  formatWaDisplay,
  getOrderStatusMeta,
  normalizeWa,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../../utils/formatters';
import { TextShimmer, TypingDots } from '../common/LoadingEffects';

interface LiveChatTabProps {
  session: AuthSession;
  customers: Customer[];
  leads: Lead[];
  orders: Order[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface ChatConversation {
  phone: string;
  displayName: string;
  contactType: 'CUSTOMER' | 'LEAD' | 'NEW';
  messages: LiveChatMessage[];
  lastMessage: LiveChatMessage | null;
  latestOrder: Order | null;
}

const QUICK_REPLIES = [
  "Assalamu'alaikum, terima kasih sudah menghubungi Tarbiyah Printing. Ada yang bisa kami bantu?",
  'Silakan kirim berkas desain atau rincian ukurannya langsung di chat ini ya Kak.',
  'Alhamdulillah pesanan Anda sudah selesai dan siap diambil. Terima kasih.',
];

export const LiveChatTab: React.FC<LiveChatTabProps> = ({
  session,
  customers,
  leads,
  orders,
  onNotify,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [waReady, setWaReady] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');
  const [newChatSearch, setNewChatSearch] = useState('');
  const [adHocContact, setAdHocContact] = useState<{ phone: string; name: string } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const customerMap = useMemo(() => {
    const m = new Map<string, Customer>();
    for (const c of customers) {
      const wa = normalizeWa(c.waNumber);
      if (wa) m.set(wa, c);
    }
    return m;
  }, [customers]);

  const leadMap = useMemo(() => {
    const m = new Map<string, Lead>();
    for (const l of leads) {
      const wa = normalizeWa(l.waNumber);
      if (wa) m.set(wa, l);
    }
    return m;
  }, [leads]);

  const latestOrderByWa = useMemo(() => {
    const m = new Map<string, Order>();
    for (const o of orders) {
      const wa = normalizeWa(o.customerWa);
      if (!wa) continue;
      const existing = m.get(wa);
      if (!existing || o.createdAt > existing.createdAt) {
        m.set(wa, o);
      }
    }
    return m;
  }, [orders]);

  const fetchChats = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api.getLiveChats(session, 500);
        setMessages(res.messages || []);
        setWaReady(Boolean(res.waReady));
        setLastSyncedAt(res.fetchedAt || new Date().toISOString());
      } catch (err) {
        if (!silent) {
          onNotify(err instanceof Error ? err.message : 'Gagal memuat percakapan WhatsApp.', 'error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [session, onNotify]
  );

  useEffect(() => {
    void fetchChats(false);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchChats(true);
      }
    }, 12000);
    return () => window.clearInterval(interval);
  }, [fetchChats]);

  const conversations = useMemo<ChatConversation[]>(() => {
    const map = new Map<string, ChatConversation>();

    for (const msg of messages) {
      const wa = normalizeWa(msg.phone);
      if (!wa) continue;
      let conv = map.get(wa);
      if (!conv) {
        const cust = customerMap.get(wa);
        const lead = leadMap.get(wa);
        const displayName = cust?.name || lead?.name || msg.pushName || formatWaDisplay(wa);
        const contactType: ChatConversation['contactType'] = cust ? 'CUSTOMER' : lead ? 'LEAD' : 'NEW';
        conv = {
          phone: wa,
          displayName,
          contactType,
          messages: [],
          lastMessage: null,
          latestOrder: latestOrderByWa.get(wa) || null,
        };
        map.set(wa, conv);
      } else if (!customerMap.has(wa) && !leadMap.has(wa) && msg.pushName) {
        conv.displayName = msg.pushName;
      }
      conv.messages.push(msg);
      conv.lastMessage = msg;
    }

    if (adHocContact && !map.has(adHocContact.phone)) {
      const cust = customerMap.get(adHocContact.phone);
      const lead = leadMap.get(adHocContact.phone);
      map.set(adHocContact.phone, {
        phone: adHocContact.phone,
        displayName: cust?.name || lead?.name || adHocContact.name || formatWaDisplay(adHocContact.phone),
        contactType: cust ? 'CUSTOMER' : lead ? 'LEAD' : 'NEW',
        messages: [],
        lastMessage: null,
        latestOrder: latestOrderByWa.get(adHocContact.phone) || null,
      });
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      const aTime = a.lastMessage?.receivedAt || '9999';
      const bTime = b.lastMessage?.receivedAt || '9999';
      return bTime.localeCompare(aTime);
    });
    return list;
  }, [messages, customerMap, leadMap, latestOrderByWa, adHocContact]);

  // Pilih percakapan pertama otomatis di layar desktop jika belum ada yang dipilih
  useEffect(() => {
    if (!selectedPhone && conversations.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setSelectedPhone(conversations[0].phone);
    }
  }, [conversations, selectedPhone]);

  const filteredConversations = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.lastMessage?.message || '').toLowerCase().includes(q)
    );
  }, [conversations, deferredSearch]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.phone === selectedPhone) || null,
    [conversations, selectedPhone]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, selectedPhone]);

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConversation) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    setDraft('');
    try {
      const res = await api.sendLiveChatReply(session, {
        phone: activeConversation.phone,
        message: text,
        pushName: activeConversation.displayName,
      });
      if (res.chatMessage) {
        setMessages((prev) => [...prev, res.chatMessage]);
      }
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setDraft(text);
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim balasan WhatsApp.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleStartNewChat = (phoneRaw: string, nameRaw = '') => {
    const check = validateIndonesianMobile(phoneRaw);
    if (!check.valid) {
      onNotify(check.error || 'Format nomor WhatsApp tidak valid.', 'error');
      return;
    }
    setAdHocContact({ phone: check.normalized, name: nameRaw.trim() });
    setSelectedPhone(check.normalized);
    setShowNewChat(false);
    setNewChatPhone('');
    setNewChatName('');
    setNewChatSearch('');
  };

  const directoryContacts = useMemo(() => {
    const q = newChatSearch.trim().toLowerCase();
    const combined: Array<{ phone: string; name: string; label: string }> = [
      ...customers.map((c) => ({ phone: normalizeWa(c.waNumber), name: c.name, label: 'Pelanggan' })),
      ...leads.map((l) => ({ phone: normalizeWa(l.waNumber), name: l.name, label: 'Calon Pelanggan' })),
    ];
    if (!q) return combined.slice(0, 12);
    return combined
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 15);
  }, [customers, leads, newChatSearch]);

  const getInitials = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'WA';

  return (
    <div className="space-y-4">
      {/* Header Atas Live Chat */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-600" />
            <span>Live Chat WhatsApp Bersama</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Seluruh Admin &amp; Pemilik dapat memantau dan membalas chat pelanggan secara bersama-sama.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewChat(true)}
            className="h-10 inline-flex items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3.5 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Chat Baru</span>
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchChats(true)}
            className="h-10 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-emerald-600' : ''}`} />
            <span>{refreshing ? 'Memuat...' : 'Segarkan'}</span>
          </button>
        </div>
      </div>

      {/* Info Status Koneksi jika belum aktif */}
      {!waReady && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          {isSuperAdmin
            ? 'Koneksi WapiSender belum dilengkapi. Lengkapi API Key, Device Key, dan tempel Webhook URL di menu Pengaturan → Backend GAS, Drive & WhatsApp agar pesan masuk & balasan berjalan otomatis.'
            : 'Koneksi pengiriman WhatsApp otomatis sedang disiapkan oleh pengelola. Anda tetap dapat melihat riwayat percakapan atau membuka WhatsApp langsung.'}
        </div>
      )}

      {/* Container Utama 2 Panel */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-12 min-h-[68vh] lg:h-[74vh]">
        {/* Panel Kiri: Daftar Percakapan */}
        <div
          className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0 ${
            selectedPhone ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, nomor WA, atau isi pesan..."
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs sm:text-sm"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>{conversations.length} percakapan</span>
              <span>{lastSyncedAt ? `Diperbarui ${formatRelativeTime(lastSyncedAt)}` : 'Memuat...'}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {loading && conversations.length === 0 ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <TypingDots className="text-emerald-600" />
                <TextShimmer>Memuat percakapan WhatsApp...</TextShimmer>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <MessageCircle className="h-9 w-9 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Belum ada percakapan masuk</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isSuperAdmin
                    ? 'Pesan pelanggan akan tampil otomatis setelah URL Webhook ditempel pada perangkat WapiSender, atau klik Chat Baru untuk mengirim pesan duluan.'
                    : 'Klik Chat Baru untuk memulai percakapan dengan pelanggan, atau tunggu pesan baru masuk.'}
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.phone === selectedPhone;
                const last = conv.lastMessage;
                return (
                  <button
                    key={conv.phone}
                    type="button"
                    onClick={() => setSelectedPhone(conv.phone)}
                    className={`w-full p-3.5 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E2D7D]/8 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div
                      className={`h-10 w-10 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                        conv.contactType === 'CUSTOMER'
                          ? 'bg-[#1E2D7D] text-white'
                          : conv.contactType === 'LEAD'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {getInitials(conv.displayName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {conv.displayName}
                        </p>
                        {last && (
                          <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                            {formatRelativeTime(last.receivedAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {last
                          ? `${last.direction === 'OUT' ? `${last.sentBy || 'Admin'}: ` : ''}${last.message}`
                          : 'Percakapan baru'}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {formatWaDisplay(conv.phone)}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                            conv.contactType === 'CUSTOMER'
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300'
                              : conv.contactType === 'LEAD'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {conv.contactType === 'CUSTOMER'
                            ? 'Pelanggan'
                            : conv.contactType === 'LEAD'
                              ? 'Calon'
                              : 'Baru'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Panel Kanan: Ruang Percakapan Aktif */}
        <div
          className={`lg:col-span-8 flex flex-col min-h-0 bg-slate-50/70 dark:bg-slate-950/60 ${
            selectedPhone ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {activeConversation ? (
            <>
              {/* Header Kontak Aktif */}
              <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPhone('')}
                    aria-label="Kembali ke daftar chat"
                    className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="h-10 w-10 rounded-full bg-[#1E2D7D] text-white flex items-center justify-center text-xs font-extrabold shrink-0">
                    {getInitials(activeConversation.displayName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {activeConversation.displayName}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        <UserCheck className="h-3 w-3" />
                        {activeConversation.contactType === 'CUSTOMER'
                          ? 'Pelanggan'
                          : activeConversation.contactType === 'LEAD'
                            ? 'Calon Pelanggan'
                            : 'Kontak Baru'}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatWaDisplay(activeConversation.phone)}
                    </p>
                  </div>
                </div>

                <a
                  href={buildWaMeUrl(activeConversation.phone, '')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 shrink-0"
                >
                  <span>Buka WA</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              {/* Strip Info Pesanan Terakhir Pelanggan (jika ada) */}
              {activeConversation.latestOrder && (
                <div className="border-b border-slate-200/80 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-950/30 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E2D7D] dark:text-blue-300">
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>
                      Pesanan terakhir: <strong className="font-mono">{activeConversation.latestOrder.orderCode}</strong>
                    </span>
                  </span>
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    {getOrderStatusMeta(activeConversation.latestOrder.orderStatus).label}
                  </span>
                </div>
              )}

              {/* Daftar Gelembung Pesan */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeConversation.messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-2">
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Mulai percakapan dengan {activeConversation.displayName}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Pesan yang Anda kirim akan tercatat agar Admin dan Pemilik lain dapat ikut memantau.
                    </p>
                  </div>
                ) : (
                  activeConversation.messages.map((m) => {
                    const isOut = m.direction === 'OUT';
                    return (
                      <div key={m.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[84%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-2xs space-y-1 ${
                            isOut
                              ? 'bg-[#1E2D7D] text-white rounded-br-sm'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          {isOut ? (
                            <p className="text-[10px] font-bold text-blue-200">
                              Dibalas oleh: {m.sentBy || 'Tim Admin'}
                            </p>
                          ) : (
                            <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              {m.pushName || activeConversation.displayName}
                            </p>
                          )}
                          <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {m.message || (m.mimetype ? `[Lampiran ${m.mimetype}]` : '(Pesan kosong)')}
                          </p>
                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                              isOut ? 'text-blue-200/90' : 'text-slate-400'
                            }`}
                          >
                            <span>{formatDateTimeId(m.receivedAt)}</span>
                            {isOut && <CheckCheck className="h-3 w-3" />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Balasan Cepat + Kotak Ketik */}
              <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {QUICK_REPLIES.map((qr, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setDraft(qr)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-[#1E2D7D] hover:text-[#1E2D7D] dark:hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {qr.length > 44 ? `${qr.slice(0, 44)}…` : qr}
                    </button>
                  ))}
                </div>

                <form onSubmit={(e) => void handleSendReply(e)} className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendReply();
                      }
                    }}
                    placeholder={`Ketik balasan sebagai ${session.user.name}... (Enter untuk kirim)`}
                    className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs sm:text-sm resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="h-11 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 text-xs sm:text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    {sending ? (
                      <TypingDots dotClassName="bg-white" />
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span className="hidden sm:inline">Kirim</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="h-14 w-14 rounded-3xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
                <MessageCircle className="h-7 w-7" />
              </div>
              <div className="max-w-sm space-y-1">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Pilih Percakapan WhatsApp
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Pilih salah satu chat pelanggan di sebelah kiri untuk membaca dan membalas bersama tim, atau klik <strong>Chat Baru</strong> untuk memulai percakapan.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Mulai Chat Baru */}
      {showNewChat && (
        <div
          onClick={() => setShowNewChat(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Mulai Percakapan Baru</h3>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Ketik Nomor WhatsApp Tujuan</p>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={newChatPhone}
                  onChange={(e) => setNewChatPhone(sanitizeWaInput(e.target.value))}
                  placeholder="Contoh: 081234567890"
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                />
                <input
                  type="text"
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  placeholder="Nama kontak (opsional)"
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => handleStartNewChat(newChatPhone, newChatName)}
                  className="w-full h-10 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Buka Ruang Chat
                </button>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Atau Pilih dari Pelanggan / Calon Pelanggan
                </p>
                <input
                  type="text"
                  value={newChatSearch}
                  onChange={(e) => setNewChatSearch(e.target.value)}
                  placeholder="Cari kontak tersimpan..."
                  className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
                />
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {directoryContacts.map((c) => (
                    <button
                      key={`${c.label}-${c.phone}`}
                      type="button"
                      onClick={() => handleStartNewChat(c.phone, c.name)}
                      className="w-full py-2 px-1 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{c.name}</p>
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums">{formatWaDisplay(c.phone)}</p>
                      </div>
                      <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        {c.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
