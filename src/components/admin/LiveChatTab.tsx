import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCheck,
  Clock,
  ExternalLink,
  FileText,
  History,
  MessageCircle,
  PanelRight,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShoppingBag,
  Tag,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import type {
  AdminUser,
  AuthSession,
  Customer,
  Lead,
  LiveChatMessage,
  LiveChatMeta,
  LiveChatStatus,
  Order,
} from '../../types';
import { api } from '../../services/api';
import {
  buildWaMeUrl,
  formatDateTimeId,
  formatRelativeTime,
  formatRupiah,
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
  admins: AdminUser[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type InboxFilterTab = 'ALL' | 'MINE' | 'UNASSIGNED' | 'UNREPLIED' | 'PENDING' | 'RESOLVED';

interface ChatConversation {
  phone: string;
  displayName: string;
  contactType: 'CUSTOMER' | 'LEAD' | 'NEW';
  messages: LiveChatMessage[];
  lastMessage: LiveChatMessage | null;
  latestOrder: Order | null;
  meta: LiveChatMeta;
}

interface PendingAttachment {
  base64: string;
  filename: string;
  mimetype: string;
  size: number;
  isImage: boolean;
}

const DEFAULT_LABELS = ['Pesanan', 'Pembayaran', 'Komplain', 'Pending', 'VIP'];

const QUICK_REPLIES: Array<{ code: string; title: string; text: string }> = [
  {
    code: '/salam',
    title: 'Salam Pembuka',
    text: "Assalamu'alaikum, terima kasih sudah menghubungi Tarbiyah Printing. Ada yang bisa kami bantu hari ini?",
  },
  {
    code: '/desain',
    title: 'Minta Berkas Desain',
    text: 'Silakan kirim berkas desain (PDF/JPG/CDR) atau rincian ukuran dan jumlah cetak langsung di chat ini ya Kak.',
  },
  {
    code: '/bayar',
    title: 'Konfirmasi Pembayaran',
    text: 'Baik Kak, untuk proses masuk antrean produksi silakan kirim bukti transfer DP/Pelunasan di chat ini agar segera kami terbitkan notanya.',
  },
  {
    code: '/selesai',
    title: 'Pesanan Siap Diambil',
    text: 'Alhamdulillah pesanan Anda sudah selesai dan siap diambil di toko. Silakan konfirmasi jika ingin dikirim via kurir.',
  },
  {
    code: '/terimakasih',
    title: 'Penutup & Terima Kasih',
    text: 'Terima kasih banyak sudah mempercayakan kebutuhan cetak Anda kepada Tarbiyah Printing. Semoga berkah dan memuaskan.',
  },
];

const STATUS_META: Record<LiveChatStatus, { label: string; badgeClass: string }> = {
  OPEN: {
    label: 'Open',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
  },
  PENDING: {
    label: 'Pending',
    badgeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
  },
  RESOLVED: {
    label: 'Selesai',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
};

const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB aman untuk Google Apps Script

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const LiveChatTab: React.FC<LiveChatTabProps> = ({
  session,
  customers,
  leads,
  orders,
  admins,
  onNotify,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [metaList, setMetaList] = useState<LiveChatMeta[]>([]);
  const [waReady, setWaReady] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const [filterTab, setFilterTab] = useState<InboxFilterTab>('ALL');
  const [filterCs, setFilterCs] = useState<string>('ALL');
  const [filterLabel, setFilterLabel] = useState<string>('ALL');
  const [showInfoPanel, setShowInfoPanel] = useState<boolean>(true);
  const [mobileInfoOpen, setMobileInfoOpen] = useState<boolean>(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [showQuickReply, setShowQuickReply] = useState(false);

  // State panel kanan Info & Kontak
  const [editContactName, setEditContactName] = useState('');
  const [editInternalNotes, setEditInternalNotes] = useState('');
  const [newLabelText, setNewLabelText] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Modal Chat Baru
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');
  const [newChatSearch, setNewChatSearch] = useState('');
  const [adHocContact, setAdHocContact] = useState<{ phone: string; name: string } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const csOptions = useMemo(() => {
    const names = new Set<string>();
    if (session.user.name) names.add(session.user.name);
    admins.forEach((a) => {
      if (a.isActive && a.name) names.add(a.name);
    });
    metaList.forEach((m) => {
      if (m.assignedTo) names.add(m.assignedTo);
    });
    return Array.from(names);
  }, [admins, metaList, session.user.name]);

  const allLabels = useMemo(() => {
    const set = new Set<string>(DEFAULT_LABELS);
    metaList.forEach((m) => {
      (m.labels || []).forEach((lb) => {
        if (lb.trim()) set.add(lb.trim());
      });
    });
    return Array.from(set);
  }, [metaList]);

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

  const metaByPhone = useMemo(() => {
    const m = new Map<string, LiveChatMeta>();
    for (const item of metaList) {
      const wa = normalizeWa(item.phone);
      if (wa) m.set(wa, item);
    }
    return m;
  }, [metaList]);

  const fetchChats = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api.getLiveChats(session, 600);
        setMessages(res.messages || []);
        setMetaList(res.chatMeta || []);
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

    const buildDefaultMeta = (phone: string, contactName: string): LiveChatMeta =>
      metaByPhone.get(phone) || {
        phone,
        contactName,
        status: 'OPEN',
        assignedTo: '',
        labels: [],
        internalNotes: '',
        assignmentHistory: [],
        unreadCount: 0,
        updatedAt: '',
      };

    for (const msg of messages) {
      const wa = normalizeWa(msg.phone);
      if (!wa) continue;
      let conv = map.get(wa);
      if (!conv) {
        const cust = customerMap.get(wa);
        const lead = leadMap.get(wa);
        const storedMeta = metaByPhone.get(wa);
        const displayName =
          storedMeta?.contactName || cust?.name || lead?.name || msg.pushName || formatWaDisplay(wa);
        const contactType: ChatConversation['contactType'] = cust ? 'CUSTOMER' : lead ? 'LEAD' : 'NEW';
        conv = {
          phone: wa,
          displayName,
          contactType,
          messages: [],
          lastMessage: null,
          latestOrder: latestOrderByWa.get(wa) || null,
          meta: buildDefaultMeta(wa, displayName),
        };
        map.set(wa, conv);
      } else if (!metaByPhone.get(wa)?.contactName && !customerMap.has(wa) && !leadMap.has(wa) && msg.pushName) {
        conv.displayName = msg.pushName;
      }
      conv.messages.push(msg);
      conv.lastMessage = msg;
    }

    if (adHocContact && !map.has(adHocContact.phone)) {
      const cust = customerMap.get(adHocContact.phone);
      const lead = leadMap.get(adHocContact.phone);
      const storedMeta = metaByPhone.get(adHocContact.phone);
      const displayName =
        storedMeta?.contactName ||
        cust?.name ||
        lead?.name ||
        adHocContact.name ||
        formatWaDisplay(adHocContact.phone);
      map.set(adHocContact.phone, {
        phone: adHocContact.phone,
        displayName,
        contactType: cust ? 'CUSTOMER' : lead ? 'LEAD' : 'NEW',
        messages: [],
        lastMessage: null,
        latestOrder: latestOrderByWa.get(adHocContact.phone) || null,
        meta: buildDefaultMeta(adHocContact.phone, displayName),
      });
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      const aTime = a.lastMessage?.receivedAt || a.meta.updatedAt || '9999';
      const bTime = b.lastMessage?.receivedAt || b.meta.updatedAt || '9999';
      return bTime.localeCompare(aTime);
    });
    return list;
  }, [messages, metaByPhone, customerMap, leadMap, latestOrderByWa, adHocContact]);

  useEffect(() => {
    if (!selectedPhone && conversations.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setSelectedPhone(conversations[0].phone);
    }
  }, [conversations, selectedPhone]);

  const tabCounts = useMemo(() => {
    const myName = session.user.name.trim().toLowerCase();
    return {
      ALL: conversations.length,
      MINE: conversations.filter((c) => c.meta.assignedTo.trim().toLowerCase() === myName).length,
      UNASSIGNED: conversations.filter((c) => !c.meta.assignedTo.trim()).length,
      UNREPLIED: conversations.filter((c) => c.lastMessage?.direction === 'IN' && c.meta.status !== 'RESOLVED').length,
      PENDING: conversations.filter((c) => c.meta.status === 'PENDING').length,
      RESOLVED: conversations.filter((c) => c.meta.status === 'RESOLVED').length,
    };
  }, [conversations, session.user.name]);

  const filteredConversations = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const myName = session.user.name.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filterTab === 'MINE' && c.meta.assignedTo.trim().toLowerCase() !== myName) return false;
      if (filterTab === 'UNASSIGNED' && c.meta.assignedTo.trim() !== '') return false;
      if (filterTab === 'UNREPLIED' && (c.lastMessage?.direction !== 'IN' || c.meta.status === 'RESOLVED')) return false;
      if (filterTab === 'PENDING' && c.meta.status !== 'PENDING') return false;
      if (filterTab === 'RESOLVED' && c.meta.status !== 'RESOLVED') return false;

      if (filterCs === '__UNASSIGNED__' && c.meta.assignedTo.trim() !== '') return false;
      if (filterCs !== 'ALL' && filterCs !== '__UNASSIGNED__' && c.meta.assignedTo !== filterCs) return false;

      if (filterLabel !== 'ALL' && !(c.meta.labels || []).includes(filterLabel)) return false;

      if (!q) return true;
      return (
        c.displayName.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.lastMessage?.message || '').toLowerCase().includes(q) ||
        (c.meta.labels || []).some((lb) => lb.toLowerCase().includes(q))
      );
    });
  }, [conversations, deferredSearch, filterTab, filterCs, filterLabel, session.user.name]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.phone === selectedPhone) || null,
    [conversations, selectedPhone]
  );

  // Sinkronkan input panel info kanan setiap ganti chat
  useEffect(() => {
    if (activeConversation) {
      setEditContactName(activeConversation.displayName);
      setEditInternalNotes(activeConversation.meta.internalNotes || '');
    } else {
      setEditContactName('');
      setEditInternalNotes('');
    }
  }, [activeConversation?.phone, activeConversation?.displayName, activeConversation?.meta.internalNotes]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, selectedPhone]);

  const upsertLocalMeta = useCallback((updated: LiveChatMeta) => {
    setMetaList((prev) => {
      const wa = normalizeWa(updated.phone);
      const exists = prev.some((m) => normalizeWa(m.phone) === wa);
      return exists ? prev.map((m) => (normalizeWa(m.phone) === wa ? updated : m)) : [updated, ...prev];
    });
  }, []);

  const handleSelectConversation = (conv: ChatConversation) => {
    setSelectedPhone(conv.phone);
    setShowQuickReply(false);
    if (conv.meta.unreadCount > 0) {
      upsertLocalMeta({ ...conv.meta, unreadCount: 0 });
      void api
        .updateLiveChatMeta(session, { phone: conv.phone, markRead: true })
        .then((res) => {
          if (res.chatMeta) upsertLocalMeta(res.chatMeta);
        })
        .catch(() => {
          // biarkan tetap berjalan senyap
        });
    }
  };

  const handleUpdateMeta = async (
    patch: {
      status?: LiveChatStatus;
      assignedTo?: string;
      labels?: string[];
      internalNotes?: string;
      contactName?: string;
    },
    successText?: string
  ) => {
    if (!activeConversation) return;
    setSavingMeta(true);
    try {
      const res = await api.updateLiveChatMeta(session, {
        phone: activeConversation.phone,
        ...patch,
      });
      if (res.chatMeta) {
        upsertLocalMeta(res.chatMeta);
      }
      if (successText) onNotify(successText);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui info percakapan.', 'error');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleLabel = (label: string) => {
    if (!activeConversation) return;
    const current = activeConversation.meta.labels || [];
    const next = current.includes(label) ? current.filter((l) => l !== label) : [...current, label];
    void handleUpdateMeta({ labels: next });
  };

  const handleAddCustomLabel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation) return;
    const clean = newLabelText.trim();
    if (!clean) return;
    const current = activeConversation.meta.labels || [];
    if (!current.includes(clean)) {
      void handleUpdateMeta({ labels: [...current, clean] }, `Label "${clean}" ditambahkan.`);
    }
    setNewLabelText('');
  };

  const handlePickAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      onNotify('Ukuran berkas maksimal 4 MB agar dapat dikirim stabil melalui WhatsApp.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setAttachment({
        base64: dataUrl,
        filename: file.name,
        mimetype: file.type || 'application/octet-stream',
        size: file.size,
        isImage: file.type.startsWith('image/'),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConversation) return;
    const text = draft.trim();
    if (!text && !attachment) return;

    const currentAttachment = attachment;
    setSending(true);
    setDraft('');
    setAttachment(null);
    setShowQuickReply(false);
    try {
      const res = await api.sendLiveChatReply(session, {
        phone: activeConversation.phone,
        message: text,
        pushName: activeConversation.displayName,
        mediaBase64: currentAttachment?.base64,
        mediaFilename: currentAttachment?.filename,
        mediaMimetype: currentAttachment?.mimetype,
      });
      if (res.chatMessage) {
        setMessages((prev) => [...prev, res.chatMessage]);
      }
      if (res.chatMeta) {
        upsertLocalMeta(res.chatMeta);
      }
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setDraft(text);
      if (currentAttachment) setAttachment(currentAttachment);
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

  const renderInfoPanelContent = () => {
    if (!activeConversation) return null;
    const meta = activeConversation.meta;
    return (
      <div className="p-4 space-y-5 overflow-y-auto h-full">
        {/* Identitas & Edit Nama Kontak */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Info &amp; Kontak Pelanggan
            </h4>
            <button
              type="button"
              onClick={() => setMobileInfoOpen(false)}
              className="xl:hidden p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Nama Kontak</label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={editContactName}
                onChange={(e) => setEditContactName(e.target.value)}
                className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={savingMeta || !editContactName.trim() || editContactName.trim() === activeConversation.displayName}
                onClick={() =>
                  void handleUpdateMeta({ contactName: editContactName.trim() }, 'Nama kontak diperbarui.')
                }
                title="Simpan Nama Kontak"
                className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Save className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Nomor WA</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                {formatWaDisplay(activeConversation.phone)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Kategori</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  activeConversation.contactType === 'CUSTOMER'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300'
                    : activeConversation.contactType === 'LEAD'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {activeConversation.contactType === 'CUSTOMER'
                  ? 'Pelanggan'
                  : activeConversation.contactType === 'LEAD'
                    ? 'Calon Pelanggan'
                    : 'Kontak Baru'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">CS Penanggung Jawab</span>
              <span className="font-bold text-[#1E2D7D] dark:text-blue-300 truncate max-w-[140px]">
                {meta.assignedTo || 'Belum Di-assign'}
              </span>
            </div>
          </div>
        </div>

        {/* Label Chat */}
        <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Tag className="h-3.5 w-3.5" />
            <span>Label Chat</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {allLabels.map((lb) => {
              const active = (meta.labels || []).includes(lb);
              return (
                <button
                  key={lb}
                  type="button"
                  disabled={savingMeta}
                  onClick={() => handleToggleLabel(lb)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#1E2D7D] bg-[#1E2D7D] text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  {lb}
                </button>
              );
            })}
          </div>
          <form onSubmit={handleAddCustomLabel} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newLabelText}
              onChange={(e) => setNewLabelText(e.target.value)}
              placeholder="Label baru..."
              className="flex-1 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={!newLabelText.trim() || savingMeta}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>

        {/* Catatan Internal */}
        <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <FileText className="h-3.5 w-3.5" />
            <span>Catatan Internal Tim</span>
          </div>
          <textarea
            rows={3}
            value={editInternalNotes}
            onChange={(e) => setEditInternalNotes(e.target.value)}
            placeholder="Tulis catatan internal tim (tidak dikirim ke WA)..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs resize-none"
          />
          <button
            type="button"
            disabled={savingMeta || editInternalNotes === (meta.internalNotes || '')}
            onClick={() =>
              void handleUpdateMeta({ internalNotes: editInternalNotes }, 'Catatan internal tim tersimpan.')
            }
            className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-45 cursor-pointer"
          >
            Simpan Catatan
          </button>
        </div>

        {/* Pesanan Terakhir */}
        {activeConversation.latestOrder && (
          <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Pesanan Terakhir</span>
            </div>
            <div className="rounded-xl border border-blue-100 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/25 p-3 space-y-1 text-xs">
              <p className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300">
                {activeConversation.latestOrder.orderCode}
              </p>
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                {getOrderStatusMeta(activeConversation.latestOrder.orderStatus).label}
              </p>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-blue-100 dark:border-blue-900/40">
                <span className="text-slate-500">Total / Sisa</span>
                <span className="font-bold tabular-nums text-slate-800 dark:text-slate-200">
                  {formatRupiah(activeConversation.latestOrder.grandTotal)}
                  {activeConversation.latestOrder.remainingAmount > 0 && (
                    <span className="text-rose-600 dark:text-rose-400">
                      {' '}
                      (Sisa {formatRupiah(activeConversation.latestOrder.remainingAmount)})
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Riwayat Penugasan */}
        <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <History className="h-3.5 w-3.5" />
            <span>Riwayat Penugasan</span>
          </div>
          {!meta.assignmentHistory || meta.assignmentHistory.length === 0 ? (
            <p className="text-[11px] text-slate-400">Belum ada riwayat penugasan atau transfer CS.</p>
          ) : (
            <div className="space-y-2">
              {[...meta.assignmentHistory].reverse().slice(0, 8).map((item, idx) => (
                <div
                  key={`${item.at}-${idx}`}
                  className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-2 text-[11px] space-y-0.5"
                >
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    {item.from} → <span className="text-[#1E2D7D] dark:text-blue-300">{item.to}</span>
                  </p>
                  <p className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                    <Clock className="h-2.5 w-2.5" />
                    <span>
                      Oleh {item.by} · {formatDateTimeId(item.at)}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Atas Team Inbox */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-600" />
            <span>Live Chat WhatsApp Tim</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              <span className={`h-1.5 w-1.5 rounded-full ${waReady ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              {waReady ? 'Online' : 'Menunggu Koneksi'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Kelola percakapan pelanggan bersama tim lengkap dengan penugasan CS, label chat, catatan internal, dan lampiran berkas.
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
            <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
          </button>
        </div>
      </div>

      {/* Info Status Koneksi jika belum aktif */}
      {!waReady && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          {isSuperAdmin
            ? 'Koneksi WapiSender belum dilengkapi. Lengkapi API Key, Device Key, dan tempel Webhook URL di Pengaturan → Backend GAS, Drive & WhatsApp agar pesan masuk & balasan berjalan otomatis.'
            : 'Koneksi WhatsApp otomatis sedang disiapkan oleh pengelola. Anda tetap dapat melihat riwayat percakapan atau membuka WhatsApp langsung.'}
        </div>
      )}

      {/* Container Utama 3 Panel (Team Inbox) */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-12 min-h-[70vh] lg:h-[78vh]">
        {/* PANEL KIRI: Filter + Daftar Percakapan */}
        <div
          className={`lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0 ${
            selectedPhone ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor, nama, atau isi pesan..."
                className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs"
              />
            </div>

            {/* Filter Tab Cepat seperti Team Inbox */}
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'ALL', label: 'Semua', count: tabCounts.ALL },
                  { id: 'MINE', label: 'Chat Saya', count: tabCounts.MINE },
                  { id: 'UNASSIGNED', label: 'Belum Di-assign', count: tabCounts.UNASSIGNED },
                  { id: 'UNREPLIED', label: 'Belum Dibalas', count: tabCounts.UNREPLIED },
                  { id: 'PENDING', label: 'Pending', count: tabCounts.PENDING },
                  { id: 'RESOLVED', label: 'Selesai', count: tabCounts.RESOLVED },
                ] as const
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E2D7D] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {tab.label}
                    {tab.count > 0 ? ` (${tab.count})` : ''}
                  </button>
                );
              })}
            </div>

            {/* Dropdown Filter CS & Label */}
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={filterCs}
                onChange={(e) => setFilterCs(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-[11px] font-medium"
              >
                <option value="ALL">Semua CS</option>
                <option value="__UNASSIGNED__">Belum Di-assign</option>
                {csOptions.map((cs) => (
                  <option key={cs} value={cs}>
                    {cs}
                  </option>
                ))}
              </select>

              <select
                value={filterLabel}
                onChange={(e) => setFilterLabel(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-[11px] font-medium"
              >
                <option value="ALL">Semua Label</option>
                {allLabels.map((lb) => (
                  <option key={lb} value={lb}>
                    {lb}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
              <span>{filteredConversations.length} percakapan</span>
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
                <MessageCircle className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Tidak ada percakapan cocok</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {conversations.length === 0
                    ? isSuperAdmin
                      ? 'Pesan masuk akan tampil otomatis setelah Webhook URL ditempel di WapiSender, atau klik Chat Baru.'
                      : 'Klik Chat Baru untuk memulai percakapan dengan pelanggan.'
                    : 'Coba ubah filter status, CS, atau kata kunci pencarian.'}
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.phone === selectedPhone;
                const last = conv.lastMessage;
                const statusInfo = STATUS_META[conv.meta.status] || STATUS_META.OPEN;
                return (
                  <button
                    key={conv.phone}
                    type="button"
                    onClick={() => handleSelectConversation(conv)}
                    className={`w-full p-3 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E2D7D]/10 dark:bg-blue-950/45'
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

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {conv.displayName}
                        </p>
                        {last && (
                          <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                            {formatRelativeTime(last.receivedAt)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {last
                            ? `${last.direction === 'OUT' ? `${last.sentBy || 'Admin'}: ` : ''}${last.message}`
                            : 'Percakapan baru'}
                        </p>
                        {conv.meta.unreadCount > 0 && (
                          <span className="h-5 min-w-5 px-1.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums">
                            {conv.meta.unreadCount}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${statusInfo.badgeClass}`}>
                          {statusInfo.label}
                        </span>
                        {conv.meta.assignedTo && (
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[110px]">
                            {conv.meta.assignedTo}
                          </span>
                        )}
                        {(conv.meta.labels || []).slice(0, 2).map((lb) => (
                          <span
                            key={lb}
                            className="rounded-md bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 text-[9px] font-bold text-[#1E2D7D] dark:text-blue-300"
                          >
                            {lb}
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* PANEL TENGAH: Ruang Percakapan Aktif */}
        <div
          className={`${
            showInfoPanel && activeConversation ? 'lg:col-span-8 xl:col-span-6' : 'lg:col-span-8 xl:col-span-9'
          } flex flex-col min-h-0 bg-[#F3EFE9] dark:bg-slate-950/75 ${
            selectedPhone ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {activeConversation ? (
            <>
              {/* Header Kontak + Status + Assign CS + Toggle Info */}
              <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPhone('')}
                    aria-label="Kembali ke daftar chat"
                    className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="h-9 w-9 rounded-full bg-[#1E2D7D] text-white flex items-center justify-center text-xs font-extrabold shrink-0">
                    {getInitials(activeConversation.displayName)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {activeConversation.displayName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatWaDisplay(activeConversation.phone)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Status Dropdown */}
                  <select
                    value={activeConversation.meta.status}
                    disabled={savingMeta}
                    onChange={(e) =>
                      void handleUpdateMeta(
                        { status: e.target.value as LiveChatStatus },
                        `Status percakapan diubah menjadi ${STATUS_META[e.target.value as LiveChatStatus].label}.`
                      )
                    }
                    className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    <option value="OPEN">Open</option>
                    <option value="PENDING">Pending</option>
                    <option value="RESOLVED">Selesai</option>
                  </select>

                  {/* Assign CS Dropdown */}
                  <select
                    value={activeConversation.meta.assignedTo}
                    disabled={savingMeta}
                    onChange={(e) =>
                      void handleUpdateMeta(
                        { assignedTo: e.target.value },
                        e.target.value ? `Chat ditugaskan ke ${e.target.value}.` : 'Penugasan CS dilepas.'
                      )
                    }
                    className="h-8 max-w-[160px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="">Belum Di-assign</option>
                    {csOptions.map((cs) => (
                      <option key={cs} value={cs}>
                        {cs}
                      </option>
                    ))}
                  </select>

                  <a
                    href={buildWaMeUrl(activeConversation.phone, '')}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Buka langsung di aplikasi WhatsApp"
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 shrink-0"
                  >
                    <span className="hidden sm:inline">WA</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      if (window.innerWidth >= 1280) {
                        setShowInfoPanel((v) => !v);
                      } else {
                        setMobileInfoOpen(true);
                      }
                    }}
                    title="Tampilkan / Sembunyikan Info Kontak"
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                      showInfoPanel
                        ? 'border-[#1E2D7D] bg-[#1E2D7D]/10 text-[#1E2D7D] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    <PanelRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Daftar Gelembung Pesan */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {activeConversation.messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Mulai percakapan dengan {activeConversation.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Pesan teks maupun lampiran gambar/PDF akan tercatat bersama agar tim CS lain dapat ikut memantau.
                    </p>
                  </div>
                ) : (
                  activeConversation.messages.map((m) => {
                    const isOut = m.direction === 'OUT';
                    const isImageMedia =
                      Boolean(m.mediaUrl) &&
                      (m.eventType === 'image' ||
                        String(m.mimetype || '').startsWith('image/') ||
                        String(m.mediaUrl || '').startsWith('data:image/'));
                    return (
                      <div key={m.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[85%] sm:max-w-[74%] rounded-2xl px-3.5 py-2.5 shadow-2xs space-y-1.5 ${
                            isOut
                              ? 'bg-[#DCF8C6] dark:bg-[#1E2D7D] text-slate-900 dark:text-white rounded-br-sm border border-emerald-200/70 dark:border-blue-800'
                              : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            {isOut ? (
                              <p className="text-[10px] font-bold text-emerald-800 dark:text-blue-200">
                                {m.sentBy || 'Tim Admin'}
                              </p>
                            ) : (
                              <p className="text-[10px] font-bold text-[#1E2D7D] dark:text-emerald-400">
                                {m.pushName || activeConversation.displayName}
                              </p>
                            )}
                            {m.eventType && m.eventType !== 'message' && (
                              <span className="rounded bg-black/10 dark:bg-white/15 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                                {m.eventType}
                              </span>
                            )}
                          </div>

                          {/* Pratinjau Media / Berkas Lampiran */}
                          {isImageMedia && m.mediaUrl && (
                            <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="block">
                              <img
                                src={m.mediaUrl}
                                alt={m.mediaName || 'Lampiran gambar'}
                                className="max-h-56 w-auto rounded-xl object-cover border border-black/10"
                              />
                            </a>
                          )}

                          {!isImageMedia && (m.mediaUrl || m.mediaName) && (
                            <a
                              href={m.mediaUrl || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold border ${
                                isOut
                                  ? 'bg-white/70 dark:bg-white/10 border-emerald-300/60 dark:border-white/15 text-slate-800 dark:text-white'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <FileText className="h-4 w-4 shrink-0 text-[#D91B24] dark:text-rose-400" />
                              <span className="truncate">{m.mediaName || 'Buka Berkas Lampiran'}</span>
                              {m.mediaUrl && <ExternalLink className="h-3.5 w-3.5 shrink-0 ml-auto opacity-70" />}
                            </a>
                          )}

                          {m.message && (
                            <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                              {m.message}
                            </p>
                          )}

                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                              isOut ? 'text-emerald-900/65 dark:text-blue-200/90' : 'text-slate-400'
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

              {/* Composer Bawah: Quick Reply Menu + Lampiran + Input */}
              <div className="relative border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
                {/* Popup Balasan Cepat (/) */}
                {showQuickReply && (
                  <div className="absolute bottom-full left-3 right-3 mb-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 space-y-1 z-20 max-h-60 overflow-y-auto">
                    <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-slate-500">
                      <span>Balasan Cepat (Quick Reply)</span>
                      <button
                        type="button"
                        onClick={() => setShowQuickReply(false)}
                        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {QUICK_REPLIES.map((qr) => (
                      <button
                        key={qr.code}
                        type="button"
                        onClick={() => {
                          setDraft(qr.text);
                          setShowQuickReply(false);
                        }}
                        className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-[#1E2D7D] dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 rounded">
                            {qr.code}
                          </span>
                          <span className="text-xs font-bold text-slate-800 dark:text-white">{qr.title}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{qr.text}</p>
                      </button>
                    ))}
                  </div>
                )}

                {/* Pratinjau Lampiran Siap Kirim */}
                {attachment && (
                  <div className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {attachment.isImage ? (
                        <img
                          src={attachment.base64}
                          alt={attachment.filename}
                          className="h-10 w-10 rounded-lg object-cover border border-emerald-200 shrink-0"
                        />
                      ) : (
                        <div className="h-10 w-10 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                          <FileText className="h-5 w-5 text-[#D91B24]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{attachment.filename}</p>
                        <p className="text-[10px] text-slate-500">{formatFileSize(attachment.size)}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <form onSubmit={(e) => void handleSendReply(e)} className="flex items-end gap-1.5 sm:gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
                    onChange={handlePickAttachment}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Lampirkan Gambar, PDF, atau Berkas (Maks 4 MB)"
                    className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQuickReply((v) => !v)}
                    title="Balasan Cepat (Quick Reply)"
                    className={`h-10 w-10 inline-flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer ${
                      showQuickReply
                        ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/50 text-amber-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Zap className="h-4 w-4" />
                  </button>

                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft(val);
                      if (val === '/') setShowQuickReply(true);
                      else if (showQuickReply && !val.startsWith('/')) setShowQuickReply(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendReply();
                      }
                    }}
                    placeholder={
                      attachment
                        ? 'Tulis keterangan lampiran (opsional)...'
                        : 'Ketik pesan atau / untuk Balasan Cepat...'
                    }
                    className="flex-1 min-h-[40px] max-h-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs sm:text-sm resize-none"
                  />

                  <button
                    type="submit"
                    disabled={sending || (!draft.trim() && !attachment)}
                    className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 sm:px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-45 shrink-0 cursor-pointer"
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
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">Pilih Percakapan WhatsApp</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Pilih salah satu chat pelanggan di panel kiri untuk membalas, menugaskan CS, memberi label, atau menambahkan catatan internal tim.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* PANEL KANAN (Desktop xl+): Info & Kontak Pelanggan */}
        {showInfoPanel && activeConversation && (
          <div className="hidden xl:block xl:col-span-3 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-0">
            {renderInfoPanelContent()}
          </div>
        )}
      </div>

      {/* Drawer Info Kontak untuk layar < xl */}
      {mobileInfoOpen && activeConversation && (
        <div
          onClick={() => setMobileInfoOpen(false)}
          className="xl:hidden fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl"
          >
            {renderInfoPanelContent()}
          </div>
        </div>
      )}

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
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Atau Pilih dari Pelanggan / Calon Pelanggan</span>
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
