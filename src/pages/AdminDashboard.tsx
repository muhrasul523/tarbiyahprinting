import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BarChart3,
  Bell,
  Calendar,
  CheckCheck,
  CheckCircle2,
  Code2,
  ExternalLink,
  FileBarChart2,
  FileText,
  History,
  Home,
  Layers,
  LayoutGrid,
  ListChecks,
  LogOut,
  Maximize2,
  Megaphone,
  MessageCircle,
  Monitor,
  Moon,
  Package,
  QrCode,
  Receipt,
  RefreshCw,
  Scale,
  Settings,
  ShoppingBag,
  Sun,
  Tags,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AdminBootstrapData,
  AuthSession,
  ContainerWidth,
  Invoice,
  ThemeMode,
  WapiDeviceStatusResponse,
} from '../types';
import {
  api,
  DEFAULT_EXPENSE_CATEGORIES,
  getCachedAdminBootstrap,
  isGasConnected,
  saveCachedAdminBootstrap,
} from '../services/api';
import {
  formatMonthLabelId,
  formatNumber,
  formatRelativeTime,
  formatRupiah,
  getOrderStatusMeta,
  getTodayDateInput,
  normalizeOrderStatus,
} from '../utils/formatters';
import { applyBrandToDocument } from '../utils/branding';
import { isWapiDeviceConnected } from '../utils/qrHelper';
import { requestBrowserNotifications, showBrowserNotification } from '../hooks/usePWAInstall';
import { useBackgroundTasks } from '../hooks/useBackgroundTasks';
import { BackgroundTaskTray } from '../components/common/BackgroundTaskTray';
import { SkeletonOrderList, TextShimmer, TypingDots } from '../components/common/LoadingEffects';
import { BrandLogo } from '../components/common/BrandLogo';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { InvoiceModal } from '../components/common/InvoiceModal';
import { OrdersTab } from '../components/admin/OrdersTab';
import { CustomersLeadsTab } from '../components/admin/CustomersLeadsTab';
import { ProductsTab } from '../components/admin/ProductsTab';
import { CatalogTaxonomyTab } from '../components/admin/CatalogTaxonomyTab';
import { InvoicesTab } from '../components/admin/InvoicesTab';
import { ReportsTab } from '../components/admin/ReportsTab';
import { ExpensesTab } from '../components/admin/ExpensesTab';
import { ExpensesReportTab } from '../components/admin/ExpensesReportTab';
import { WhatsAppConnectTab } from '../components/admin/WhatsAppConnectTab';
import { WhatsAppStatusBanner, type WaConnectionState } from '../components/admin/WhatsAppStatusBanner';
import { LiveChatTab } from '../components/admin/LiveChatTab';
import { BroadcastTab } from '../components/admin/BroadcastTab';
import { BroadcastHistoryTab } from '../components/admin/BroadcastHistoryTab';
import { ActivityHistoryTab } from '../components/admin/ActivityHistoryTab';
import { SuperAdminSettingsTab } from '../components/admin/SuperAdminSettingsTab';
import { AdminsTab } from '../components/admin/AdminsTab';
import { CodeViewerTab } from '../components/admin/CodeViewerTab';

type AdminTab =
  | 'overview'
  | 'products'
  | 'taxonomy'
  | 'customers'
  | 'orders'
  | 'invoices'
  | 'reports'
  | 'expenses'
  | 'expense_reports'
  | 'whatsapp_connect'
  | 'broadcast'
  | 'broadcast_history'
  | 'livechat'
  | 'history'
  | 'admins'
  | 'settings'
  | 'code';

interface NavMenuItem {
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  alertDot?: boolean;
}

interface NavMenuGroup {
  id: string;
  title: string;
  items: NavMenuItem[];
}

const TAB_ORDER: AdminTab[] = [
  'overview',
  'products',
  'taxonomy',
  'customers',
  'orders',
  'invoices',
  'reports',
  'expenses',
  'expense_reports',
  'whatsapp_connect',
  'broadcast',
  'broadcast_history',
  'livechat',
  'history',
  'admins',
  'settings',
  'code',
];

interface AdminDashboardProps {
  session: AuthSession;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  containerWidth: ContainerWidth;
  onContainerWidthChange: (width: ContainerWidth) => void;
  containerClass: string;
  onLogout: () => void;
  onNavigatePublic: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  session,
  theme,
  onThemeChange,
  containerWidth,
  onContainerWidthChange,
  containerClass,
  onLogout,
  onNavigatePublic,
}) => {
  const cached = useMemo(() => getCachedAdminBootstrap(), []);
  const [data, setData] = useState<AdminBootstrapData | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [financeMode, setFinanceMode] = useState<'ALL' | 'MONTH'>('ALL');
  const [financeMonth, setFinanceMonth] = useState<string>(() => getTodayDateInput().slice(0, 7));
  const [waStatusData, setWaStatusData] = useState<WapiDeviceStatusResponse | null>(null);
  const [waStatusChecked, setWaStatusChecked] = useState(false);
  const [pushPerm, setPushPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const { tasks: backgroundTasks, runInBackground, dismissTask } = useBackgroundTasks();

  const patchData = useCallback((updater: (prev: AdminBootstrapData) => AdminBootstrapData) => {
    setData((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveCachedAdminBootstrap(next);
      return next;
    });
  }, []);

  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const isOwner = session.user.role === 'OWNER';
  const canManageAdmins = isSuperAdmin || isOwner;
  const canAccessLiveChat = isSuperAdmin || Boolean(data?.settings?.liveChatEnabledForAdmin);
  const roleLabel = isSuperAdmin ? 'Super Admin' : isOwner ? 'Pemilik' : 'Admin';

  const switchTab = useCallback(
    (next: AdminTab) => {
      if (next === 'livechat' && !canAccessLiveChat) return;
      if (next === activeTab) return;
      const curIdx = TAB_ORDER.indexOf(activeTab);
      const nextIdx = TAB_ORDER.indexOf(next);
      setTabDirection(nextIdx >= curIdx ? 1 : -1);
      setActiveTab(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeTab, canAccessLiveChat]
  );

  useEffect(() => {
    if (activeTab === 'livechat' && !canAccessLiveChat) {
      setActiveTab('overview');
    }
  }, [activeTab, canAccessLiveChat]);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4200);
  }, []);

  const fetchBootstrap = useCallback(
    async (silent = false) => {
      if (silent) setSyncing(true);
      else setLoading(true);
      try {
        const fresh = await api.getAdminBootstrap(session);
        if (fresh?.settings) {
          applyBrandToDocument({
            businessName: fresh.settings.businessName,
            tagline: fresh.settings.tagline,
            city: fresh.settings.city,
            logoDataUrl: fresh.settings.logoDataUrl,
            previewTitle: fresh.settings.previewTitle,
            previewDescription: fresh.settings.previewDescription,
            previewBadgeEnabled: fresh.settings.previewBadgeEnabled,
            previewBadgeText: fresh.settings.previewBadgeText,
            previewAspectRatio: fresh.settings.previewAspectRatio,
            ogPreviewUrl: fresh.settings.ogPreviewUrl,
          });
        }
        setData((prev) => {
          if (prev && fresh.notifications.length > prev.notifications.length) {
            const newest = fresh.notifications[0];
            if (newest && !newest.isRead) {
              showBrowserNotification(newest.title, newest.message);
            }
          }
          return fresh;
        });
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal memuat data halaman.', 'error');
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [session, notify]
  );

  useEffect(() => {
    void fetchBootstrap(Boolean(cached));
  }, [fetchBootstrap, cached]);

  const isWapiConfigured = useMemo(() => {
    const s = data?.settings;
    if (!s) return false;
    const provider = String(s.waGatewayProvider || 'wapisender').toLowerCase();
    if (provider !== 'wapisender') return false;
    return Boolean(s.waGatewayConfigured || (s.waGatewayToken && s.waDeviceKey));
  }, [data?.settings]);

  const checkWaConnection = useCallback(async () => {
    if (session.mode !== 'GAS' || !isGasConnected() || !isWapiConfigured) {
      setWaStatusChecked(true);
      return;
    }
    try {
      const res = await api.wapiDeviceStatus(session);
      setWaStatusData(res);
    } catch {
      // Tetap tandai sudah dicek agar banner belum tersambung bisa tampil
    } finally {
      setWaStatusChecked(true);
    }
  }, [session, isWapiConfigured]);

  useEffect(() => {
    if (!data?.settings) return;
    void checkWaConnection();
  }, [data?.settings?.waGatewayProvider, data?.settings?.waGatewayConfigured, checkWaConnection]);

  const waConnectionState = useMemo<WaConnectionState>(() => {
    if (session.mode !== 'GAS' || !isGasConnected()) return 'connected';
    if (!data?.settings) return 'checking';
    if (!isWapiConfigured) return 'unconfigured';
    if (!waStatusChecked) return 'checking';
    if (isWapiDeviceConnected(waStatusData?.device as Record<string, unknown> | null | undefined)) {
      return 'connected';
    }
    return 'disconnected';
  }, [session.mode, data?.settings, isWapiConfigured, waStatusChecked, waStatusData]);

  const unreadCount = useMemo(
    () => (data?.notifications || []).filter((n) => !n.isRead).length,
    [data?.notifications]
  );

  const stats = useMemo(() => {
    const orders = data?.orders || [];
    const completedOrders = orders.filter((o) => normalizeOrderStatus(o.orderStatus) === 'SELESAI');
    const inProgressOrders = orders.filter((o) => normalizeOrderStatus(o.orderStatus) === 'PROGRES');
    const totalIncome = completedOrders.reduce((s, o) => s + Number(o.grandTotal || 0), 0);
    const uniqueCustomers =
      data?.customers && data.customers.length > 0
        ? data.customers.length
        : new Set(orders.map((o) => o.customerWa)).size;
    return {
      totalIncome,
      completedCount: completedOrders.length,
      inProgressCount: inProgressOrders.length,
      uniqueCustomers,
    };
  }, [data?.orders, data?.customers]);

  const salesOverview = useMemo(() => {
    const orders = data?.orders || [];
    const products = data?.products || [];
    const completedOrders = orders.filter((o) => normalizeOrderStatus(o.orderStatus) === 'SELESAI');

    const now = new Date();
    const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prodById = new Map(products.map((p) => [p.id, p]));
    const prodByName = new Map(products.map((p) => [p.name.trim().toLowerCase(), p]));

    let thisMonthRevenue = 0;
    let thisMonthOrders = 0;
    const catMap = new Map<string, { category: string; qty: number; revenue: number }>();
    const prodMap = new Map<string, { name: string; qty: number; revenue: number }>();

    completedOrders.forEach((ord) => {
      const d = new Date(ord.updatedAt || ord.createdAt || Date.now());
      const mk = Number.isNaN(d.getTime())
        ? ''
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (mk === curMonthKey) {
        thisMonthRevenue += Number(ord.grandTotal || 0);
        thisMonthOrders += 1;
      }

      const items = ord.items || [];
      const itemsSubtotalSum = items.reduce((s, it) => s + Math.max(0, Number(it.subtotal || 0)), 0);
      const orderDiscount = Math.max(0, Number(ord.discount || 0));

      items.forEach((it) => {
        const prod =
          prodById.get(it.productId) ||
          prodByName.get(String(it.productName || '').trim().toLowerCase());
        const category = prod?.category || 'Produk Custom / Lainnya';
        const sub = Math.max(0, Number(it.subtotal || 0));
        const shareDiscount =
          itemsSubtotalSum > 0 && orderDiscount > 0 ? Math.round((sub / itemsSubtotalSum) * orderDiscount) : 0;
        const net = Math.max(0, sub - shareDiscount);
        const qty = Math.max(1, Number(it.qty || 1));

        const cEntry = catMap.get(category) || { category, qty: 0, revenue: 0 };
        cEntry.qty += qty;
        cEntry.revenue += net;
        catMap.set(category, cEntry);

        const pKey = String(it.productName || prod?.name || 'Produk Cetak').trim();
        const pEntry = prodMap.get(pKey) || { name: pKey, qty: 0, revenue: 0 };
        pEntry.qty += qty;
        pEntry.revenue += net;
        prodMap.set(pKey, pEntry);
      });
    });

    const catList = Array.from(catMap.values());
    const topCategoryByQty = [...catList].sort((a, b) => b.qty - a.qty)[0] || null;
    const topCategoryByRevenue = [...catList].sort((a, b) => b.revenue - a.revenue)[0] || null;
    const topProduct = Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue)[0] || null;

    return {
      thisMonthRevenue,
      thisMonthOrders,
      topCategoryByQty,
      topCategoryByRevenue,
      topProduct,
    };
  }, [data?.orders, data?.products]);

  const activeBroadcastCount = useMemo(
    () => (data?.broadcastJobs || []).filter((j) => j.status === 'RUNNING' || j.status === 'PAUSED').length,
    [data?.broadcastJobs]
  );

  const financeMonths = useMemo(() => {
    const set = new Set<string>([getTodayDateInput().slice(0, 7)]);
    (data?.orders || []).forEach((o) => {
      if (normalizeOrderStatus(o.orderStatus) !== 'SELESAI') return;
      const d = new Date(o.updatedAt || o.createdAt || '');
      if (!Number.isNaN(d.getTime())) {
        set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }
    });
    (data?.expenses || []).forEach((e) => {
      const ym = String(e.date || e.createdAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data?.orders, data?.expenses]);

  const financeRecap = useMemo(() => {
    const orders = data?.orders || [];
    const expenses = data?.expenses || [];

    const matchingOrders = orders.filter((o) => {
      if (normalizeOrderStatus(o.orderStatus) !== 'SELESAI') return false;
      if (financeMode === 'ALL') return true;
      const d = new Date(o.updatedAt || o.createdAt || '');
      if (Number.isNaN(d.getTime())) return false;
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return ym === financeMonth;
    });

    const matchingExpenses = expenses.filter((e) => {
      if (financeMode === 'ALL') return true;
      const ym = String(e.date || e.createdAt || '').slice(0, 7);
      return ym === financeMonth;
    });

    const totalIncome = matchingOrders.reduce((sum, o) => sum + Number(o.grandTotal || 0), 0);
    const totalExpense = matchingExpenses.reduce((sum, e) => sum + Number(e.nominal || 0), 0);
    const netBalance = totalIncome - totalExpense;
    const totalFlow = totalIncome + totalExpense;
    const incomeSharePct = totalFlow > 0 ? Math.round((totalIncome / totalFlow) * 100) : 100;

    return {
      totalIncome,
      totalExpense,
      netBalance,
      incomeCount: matchingOrders.length,
      expenseCount: matchingExpenses.length,
      incomeSharePct,
    };
  }, [data?.orders, data?.expenses, financeMode, financeMonth]);

  const navGroups = useMemo<NavMenuGroup[]>(() => {
    const waAlert = waConnectionState === 'disconnected' || waConnectionState === 'unconfigured';
    const groups: NavMenuGroup[] = [
      {
        id: 'utama',
        title: 'Utama',
        items: [{ id: 'overview', label: 'Dashboard', icon: Home }],
      },
      {
        id: 'katalog',
        title: 'Katalog & Pelanggan',
        items: [
          { id: 'products', label: 'Barang Jualan', icon: Package },
          { id: 'taxonomy', label: 'Kategori & Satuan', icon: Tags },
          { id: 'customers', label: isSuperAdmin ? 'Database' : 'Pelanggan & Calon', icon: UserCheck },
        ],
      },
      {
        id: 'pemasukan',
        title: 'Pemasukan',
        items: [
          { id: 'orders', label: 'Pesanan', icon: ShoppingBag },
          { id: 'invoices', label: 'Nota', icon: FileText },
          { id: 'reports', label: 'Laporan Penjualan', icon: BarChart3 },
        ],
      },
      {
        id: 'pengeluaran',
        title: 'Pengeluaran',
        items: [
          { id: 'expenses', label: 'Pengeluaran', icon: Receipt },
          { id: 'expense_reports', label: 'Laporan Pengeluaran', icon: FileBarChart2 },
        ],
      },
      {
        id: 'whatsapp',
        title: 'WhatsApp',
        items: [
          {
            id: 'whatsapp_connect',
            label: 'Koneksi WhatsApp',
            icon: QrCode,
            alertDot: waAlert,
          },
          { id: 'broadcast', label: isSuperAdmin ? 'Broadcast' : 'Pesan Massal', icon: Megaphone },
          {
            id: 'broadcast_history',
            label: 'Riwayat Broadcast',
            icon: ListChecks,
            badge: activeBroadcastCount > 0 ? activeBroadcastCount : undefined,
          },
          ...(canAccessLiveChat ? [{ id: 'livechat' as AdminTab, label: 'Live Chat', icon: MessageCircle }] : []),
        ],
      },
      {
        id: 'pengelolaan',
        title: 'Pengelolaan',
        items: [
          ...(isSuperAdmin ? [{ id: 'history' as AdminTab, label: 'Riwayat Aktivitas', icon: History }] : []),
          ...(canManageAdmins ? [{ id: 'admins' as AdminTab, label: 'Tim Admin', icon: Users }] : []),
          { id: 'settings', label: 'Pengaturan', icon: Settings },
          ...(isSuperAdmin ? [{ id: 'code' as AdminTab, label: 'Kode Code.gs', icon: Code2 }] : []),
        ],
      },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [isSuperAdmin, canManageAdmins, canAccessLiveChat, activeBroadcastCount, waConnectionState]);

  const allNavItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);

  const handleEnableBrowserNotif = async () => {
    const perm = await requestBrowserNotifications();
    setPushPerm(perm);
    if (perm === 'granted') {
      notify('Pemberitahuan perangkat aktif untuk pesanan dan pembayaran baru.');
      showBrowserNotification('Tarbiyah Printing', 'Pemberitahuan ruang kerja sudah diaktifkan.');
    } else if (perm === 'denied') {
      notify('Izin pemberitahuan ditolak. Aktifkan melalui pengaturan peramban Anda.', 'error');
    }
  };

  const handleMarkAllRead = () => {
    void runInBackground({
      label: 'Menandai pemberitahuan sudah dibaca...',
      doneLabel: 'Semua pemberitahuan ditandai sudah dibaca',
      task: () => api.markNotificationsRead(session),
      onSuccess: () => fetchBootstrap(true),
    });
  };

  const enrichInvoiceGender = useCallback(
    (inv: Invoice): Invoice => {
      if (inv.customerGender || !data) return inv;
      const ord = data.orders.find((o) => o.id === inv.orderId || o.orderCode === inv.orderCode);
      if (ord?.customerGender) return { ...inv, customerGender: ord.customerGender };
      const cust = data.customers.find((c) => c.waNumber === inv.customerWa);
      if (cust?.gender) return { ...inv, customerGender: cust.gender };
      return inv;
    },
    [data]
  );

  const enrichedSelectedInvoice = useMemo(
    () => (selectedInvoice ? enrichInvoiceGender(selectedInvoice) : null),
    [selectedInvoice, enrichInvoiceGender]
  );

  const activeOrderInvoices = useMemo(() => {
    if (!enrichedSelectedInvoice || !data) return [];
    return data.invoices
      .filter((i) => i.orderId === enrichedSelectedInvoice.orderId)
      .map(enrichInvoiceGender);
  }, [enrichedSelectedInvoice, data, enrichInvoiceGender]);

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-8">
        <div className={`mx-auto ${containerClass} space-y-6`}>
          <div className="flex items-center gap-3">
            <TypingDots size="md" className="text-[#1E2D7D] dark:text-blue-400" />
            <TextShimmer className="text-sm">Menyiapkan ruang kerja Tarbiyah Printing...</TextShimmer>
          </div>
          <SkeletonOrderList count={5} />
        </div>
      </div>
    );
  }

  const safeSettings = data?.settings || {
    businessName: 'Tarbiyah Printing',
    tagline: 'Percetakan & Souvenir Custom',
    city: 'Makassar',
    address: '',
    whatsappAdmin: '',
    email: '',
    operationalHours: '',
    logoDataUrl: '',
    stampDataUrl: '',
    bankAccounts: [],
    invoiceFooterNote: '',
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 lg:pb-0">
      {/* Bilah Samping Desktop */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 z-30 no-print">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 dark:border-slate-800 px-5">
          <BrandLogo logoDataUrl={safeSettings.logoDataUrl} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-[#1E2D7D] dark:text-white truncate">
              {safeSettings.businessName}
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {session.user.name}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-4">
          {navGroups.map((group, gIdx) => (
            <div
              key={group.id}
              className={gIdx > 0 ? 'border-t border-slate-100 dark:border-slate-800/80 pt-3 space-y-1' : 'space-y-1'}
            >
              <p className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E2D7D] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 ? (
                      <span
                        className={`rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums shrink-0 ${
                          active ? 'bg-white text-[#1E2D7D]' : 'bg-[#D91B24] text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : item.alertDot ? (
                      <span
                        title="WhatsApp belum tersambung"
                        className="h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-amber-200 dark:ring-amber-900 shrink-0"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Preferensi Tampilan & Keluar */}
        <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'light', icon: Sun, label: 'Terang' },
                { id: 'dark', icon: Moon, label: 'Gelap' },
                { id: 'system', icon: Monitor, label: 'Otomatis' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onThemeChange(opt.id)}
                  title={`Tema ${opt.label}`}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    theme === opt.id
                      ? 'bg-white dark:bg-slate-900 text-[#1E2D7D] dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Maximize2 className="h-3 w-3" />
              Lebar Layar
            </span>
            <select
              value={containerWidth}
              onChange={(e) => onContainerWidthChange(e.target.value as ContainerWidth)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="full95">Lega 95%</option>
              <option value="standard">Sedang</option>
              <option value="full">Penuh 100%</option>
            </select>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onNavigatePublic}
              className="flex-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Halaman Utama</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 px-3 text-xs font-bold text-[#D91B24] dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Area Konten Utama */}
      <div className="lg:pl-64 min-h-screen flex flex-col">
        {/* Bilah Atas Ringkas */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md no-print">
          <div className={`mx-auto ${containerClass} flex h-full items-center justify-between gap-3 px-3.5 sm:px-6`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden">
                <BrandLogo logoDataUrl={safeSettings.logoDataUrl} size="sm" />
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                  {allNavItems.find((n) => n.id === activeTab)?.label || 'Dashboard'}
                </p>
                <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {session.user.name} · {roleLabel}
                  {isSuperAdmin
                    ? ` · ${session.mode === 'GAS' && isGasConnected() ? 'Tersinkron Google Sheets' : 'Mode Cadangan Lokal'}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {syncing && (
                <div className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11px]">
                  <TypingDots className="text-[#1E2D7D] dark:text-blue-400" />
                  <TextShimmer>Memperbarui...</TextShimmer>
                </div>
              )}

              <PWAInstallButton compact className="hidden sm:inline-flex" />

              <button
                type="button"
                disabled={syncing}
                onClick={() => void fetchBootstrap(true)}
                aria-label="Perbarui tampilan"
                title="Perbarui tampilan"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin text-[#1E2D7D]' : ''}`} />
              </button>

              {/* Lonceng Pemberitahuan */}
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Buka pemberitahuan"
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#D91B24] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onLogout}
                aria-label="Keluar dari akun"
                className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-400 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Isi Halaman dengan Transisi Bergeser Mulus */}
        <main className={`mx-auto w-full ${containerClass} flex-1 px-3.5 sm:px-6 py-5 sm:py-6 overflow-x-clip`}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, x: tabDirection * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: tabDirection * -24 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Spanduk Sambutan Ringkas */}
                  <section className="rounded-3xl bg-gradient-to-br from-[#1E2D7D] via-[#1B2870] to-[#9E1624] p-5 sm:p-7 text-white shadow-sm">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-blue-100">
                          Assalamu&apos;alaikum, {session.user.name}
                        </p>
                        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                          Ringkasan Harian {safeSettings.businessName}
                        </h1>
                        <p className="text-xs sm:text-sm text-blue-100/90 max-w-xl">
                          Kelola pesanan Progres &amp; Selesai, atur diskon saat penyelesaian, terbitkan nota otomatis, dan pantau rangkuman pemasukan.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => switchTab('orders')}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-[#1E2D7D] hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <ShoppingBag className="h-4 w-4" />
                          <span>Kelola Pesanan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => switchTab('expenses')}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-white/15 border border-white/25 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Receipt className="h-4 w-4" />
                          <span>Catat Pengeluaran</span>
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Rekap Pemasukan & Pengeluaran (Keseluruhan atau Per Bulan) */}
                  <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                          <Scale className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                          <span>Rekap Pemasukan &amp; Pengeluaran</span>
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Periode aktif:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {financeMode === 'ALL' ? 'Keseluruhan' : formatMonthLabelId(financeMonth)}
                          </strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                          <button
                            type="button"
                            onClick={() => setFinanceMode('ALL')}
                            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                              financeMode === 'ALL'
                                ? 'bg-[#1E2D7D] text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Keseluruhan
                          </button>
                          <button
                            type="button"
                            onClick={() => setFinanceMode('MONTH')}
                            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                              financeMode === 'MONTH'
                                ? 'bg-[#1E2D7D] text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Per Bulan
                          </button>
                        </div>

                        {financeMode === 'MONTH' && (
                          <div className="relative">
                            <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                            <select
                              value={financeMonth}
                              onChange={(e) => setFinanceMonth(e.target.value)}
                              className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 text-xs font-bold text-slate-800 dark:text-slate-100"
                            >
                              {financeMonths.map((ym) => (
                                <option key={ym} value={ym}>
                                  {formatMonthLabelId(ym)}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-1">
                        <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5">
                          <TrendingUp className="h-4 w-4" />
                          <span>Total Pemasukan</span>
                        </p>
                        <p className="font-mono text-xl sm:text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatRupiah(financeRecap.totalIncome)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Dari {formatNumber(financeRecap.incomeCount)} pesanan selesai
                        </p>
                      </div>

                      <div className="rounded-2xl border border-rose-200/70 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-4 space-y-1">
                        <p className="text-xs font-bold text-[#D91B24] dark:text-rose-300 inline-flex items-center gap-1.5">
                          <TrendingDown className="h-4 w-4" />
                          <span>Total Pengeluaran</span>
                        </p>
                        <p className="font-mono text-xl sm:text-2xl font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
                          {formatRupiah(financeRecap.totalExpense)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Dari {formatNumber(financeRecap.expenseCount)} catatan pengeluaran
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-1">
                        <p className="text-xs font-bold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-1.5">
                          <Wallet className="h-4 w-4" />
                          <span>Selisih / Laba Bersih</span>
                        </p>
                        <p
                          className={`font-mono text-xl sm:text-2xl font-extrabold tabular-nums ${
                            financeRecap.netBalance >= 0
                              ? 'text-[#1E2D7D] dark:text-blue-300'
                              : 'text-[#D91B24] dark:text-rose-400'
                          }`}
                        >
                          {financeRecap.netBalance < 0 ? '-' : ''}
                          {formatRupiah(Math.abs(financeRecap.netBalance))}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {financeRecap.netBalance >= 0 ? 'Arus kas surplus' : 'Pengeluaran melebihi pemasukan'}
                        </p>
                      </div>
                    </div>

                    {/* Bar Proporsi Pemasukan vs Pengeluaran */}
                    <div className="space-y-1.5">
                      <div className="h-2.5 w-full rounded-full bg-rose-100 dark:bg-rose-950/60 overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-600 transition-all duration-300"
                          style={{ width: `${financeRecap.incomeSharePct}%` }}
                        />
                        <div
                          className="h-full bg-[#D91B24] transition-all duration-300"
                          style={{ width: `${100 - financeRecap.incomeSharePct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>Pemasukan: {financeRecap.incomeSharePct}%</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => switchTab('expenses')}
                            className="font-bold text-[#D91B24] dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            Riwayat Pengeluaran &rarr;
                          </button>
                          <button
                            type="button"
                            onClick={() => switchTab('reports')}
                            className="font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                          >
                            Laporan Penjualan &rarr;
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* 4 Kartu Statistik */}
                  <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                    {[
                      {
                        label: 'Total Pemasukan',
                        value: formatRupiah(stats.totalIncome),
                        sub: `Dari ${formatNumber(stats.completedCount)} pesanan selesai`,
                        icon: Wallet,
                        iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
                      },
                      {
                        label: 'Dalam Progres',
                        value: formatNumber(stats.inProgressCount),
                        sub: `Dari ${formatNumber(data?.orders.length || 0)} total pesanan`,
                        icon: ShoppingBag,
                        iconBg: 'bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300',
                      },
                      {
                        label: 'Pesanan Selesai',
                        value: formatNumber(stats.completedCount),
                        sub: `Total nota terbit: ${formatNumber(data?.invoices.length || 0)}`,
                        icon: CheckCircle2,
                        iconBg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
                      },
                      {
                        label: 'Pelanggan & Calon',
                        value: `${formatNumber(stats.uniqueCustomers)} / ${formatNumber(data?.leads.length || 0)}`,
                        sub: 'Siap dihubungi lewat pesan',
                        icon: Users,
                        iconBg: 'bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-400',
                      },
                    ].map((card) => {
                      const Icon = card.icon;
                      return (
                        <div
                          key={card.label}
                          className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-3"
                        >
                          <div className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl shrink-0 ${card.iconBg}`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug">
                              {card.label}
                            </p>
                            <p className="font-mono text-base sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums break-words">
                              {card.value}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
                              {card.sub}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </section>

                  {/* Rangkuman Penjualan & Kategori Teratas */}
                  <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                          <span>Rangkuman Penjualan &amp; Kategori Teratas</span>
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Ringkasan otomatis dari seluruh pesanan berstatus Selesai.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchTab('reports')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#15205B] transition-colors cursor-pointer"
                      >
                        <span>Buka Laporan Lengkap</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex flex-col justify-between gap-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-snug">
                          Pemasukan Bulan Ini
                        </p>
                        <p className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatRupiah(salesOverview.thisMonthRevenue)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
                          {formatNumber(salesOverview.thisMonthOrders)} transaksi selesai
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex flex-col justify-between gap-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-start gap-1.5 leading-snug">
                          <Layers className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#1E2D7D] dark:text-blue-400" />
                          <span>Kategori Paling Banyak Dibeli</span>
                        </p>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {salesOverview.topCategoryByQty?.category || 'Belum ada data'}
                        </p>
                        <p className="font-mono text-[11px] text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                          {salesOverview.topCategoryByQty
                            ? `${formatNumber(salesOverview.topCategoryByQty.qty)} item terjual`
                            : '-'}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex flex-col justify-between gap-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-start gap-1.5 leading-snug">
                          <Award className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span>Kategori Terbanyak Menghasilkan</span>
                        </p>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {salesOverview.topCategoryByRevenue?.category || 'Belum ada data'}
                        </p>
                        <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {salesOverview.topCategoryByRevenue
                            ? formatRupiah(salesOverview.topCategoryByRevenue.revenue)
                            : '-'}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex flex-col justify-between gap-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-start gap-1.5 leading-snug">
                          <Package className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#D91B24] dark:text-rose-400" />
                          <span>Produk Penghasil Tertinggi</span>
                        </p>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {salesOverview.topProduct?.name || 'Belum ada data'}
                        </p>
                        <p className="font-mono text-[11px] text-[#D91B24] dark:text-rose-400 tabular-nums">
                          {salesOverview.topProduct
                            ? `${formatRupiah(salesOverview.topProduct.revenue)} (${formatNumber(salesOverview.topProduct.qty)} item)`
                            : '-'}
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* Pesanan Terbaru & Nota Terakhir Terbit */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <section className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Pesanan Terbaru</h2>
                        <button
                          type="button"
                          onClick={() => switchTab('orders')}
                          className="text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                        >
                          Lihat Semua
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(data?.orders || []).slice(0, 5).map((o) => {
                          const stMeta = getOrderStatusMeta(o.orderStatus);
                          return (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => switchTab('orders')}
                              className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {o.customerName}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  <span className="font-mono font-semibold text-[#1E2D7D] dark:text-blue-300">
                                    {o.orderCode}
                                  </span>
                                  {' · '}
                                  {formatNumber(o.totalQty)} item
                                  {' · '}
                                  {formatRelativeTime(o.createdAt)}
                                </p>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                                  {formatRupiah(o.grandTotal)}
                                </p>
                                <p className={`text-[11px] font-bold ${stMeta.textClass}`}>{stMeta.label}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    <section className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Nota Terakhir Terbit</h2>
                        <button
                          type="button"
                          onClick={() => switchTab('invoices')}
                          className="text-xs font-bold text-[#D91B24] dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          Semua Nota
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(data?.invoices || []).slice(0, 5).map((inv) => (
                          <button
                            key={inv.id}
                            type="button"
                            onClick={() => setSelectedInvoice(inv)}
                            className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-bold text-[#1E2D7D] dark:text-blue-300 truncate">
                                {inv.invoiceNumber}
                              </p>
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {inv.customerName}
                              </p>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                Sudah Dibayar · V{inv.version}
                              </p>
                              <p className="font-mono text-xs text-slate-500">{formatRupiah(inv.grandTotal)}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {activeTab === 'orders' && data && (
                <OrdersTab
                  orders={data.orders}
                  products={data.products}
                  invoices={data.invoices}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onOptimisticPatch={patchData}
                  onOpenInvoice={(inv) => setSelectedInvoice(inv)}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'customers' && data && (
                <CustomersLeadsTab
                  customers={data.customers || []}
                  leads={data.leads || []}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'products' && data && (
                <ProductsTab
                  products={data.products}
                  categories={data.categories}
                  units={data.units}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onOptimisticPatch={patchData}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'taxonomy' && data && (
                <CatalogTaxonomyTab
                  categories={data.categories}
                  units={data.units}
                  products={data.products}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'invoices' && data && (
                <InvoicesTab invoices={data.invoices} onOpenInvoice={(inv) => setSelectedInvoice(inv)} />
              )}

              {activeTab === 'reports' && data && (
                <ReportsTab
                  orders={data.orders}
                  products={data.products}
                  categories={data.categories}
                />
              )}

              {activeTab === 'expenses' && data && (
                <ExpensesTab
                  expenses={data.expenses || []}
                  categories={
                    data.expenseCategories && data.expenseCategories.length > 0
                      ? data.expenseCategories
                      : DEFAULT_EXPENSE_CATEGORIES
                  }
                  units={data.units || []}
                  session={session}
                  onOptimisticPatch={patchData}
                  onRefresh={() => void fetchBootstrap(true)}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'expense_reports' && data && (
                <ExpensesReportTab
                  expenses={data.expenses || []}
                  categories={
                    data.expenseCategories && data.expenseCategories.length > 0
                      ? data.expenseCategories
                      : DEFAULT_EXPENSE_CATEGORIES
                  }
                />
              )}

              {activeTab === 'whatsapp_connect' && data && (
                <WhatsAppConnectTab
                  session={session}
                  settings={safeSettings}
                  statusData={waStatusData}
                  onStatusUpdate={(res) => {
                    setWaStatusData(res);
                    setWaStatusChecked(true);
                  }}
                  onOpenSettings={isSuperAdmin ? () => switchTab('settings') : undefined}
                  onNotify={notify}
                />
              )}

              {(activeTab === 'broadcast' || activeTab === 'broadcast_history' || activeTab === 'livechat') && (
                <div className="mb-4">
                  <WhatsAppStatusBanner
                    status={waConnectionState}
                    deviceLabel={waStatusData?.device?.name || waStatusData?.device?.unique_id}
                    isSuperAdmin={isSuperAdmin}
                    onOpenConnect={() => switchTab('whatsapp_connect')}
                    onRecheck={() => void checkWaConnection()}
                  />
                </div>
              )}

              {activeTab === 'livechat' && canAccessLiveChat && data && (
                <LiveChatTab
                  session={session}
                  customers={data.customers || []}
                  leads={data.leads || []}
                  orders={data.orders || []}
                  admins={data.admins || []}
                  onNotify={notify}
                />
              )}

              {activeTab === 'broadcast' && data && (
                <BroadcastTab
                  orders={data.orders}
                  customers={data.customers || []}
                  leads={data.leads}
                  broadcastLogs={data.broadcastLogs}
                  broadcastJobs={data.broadcastJobs || []}
                  settings={safeSettings}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onOptimisticPatch={patchData}
                  onOpenHistory={() => switchTab('broadcast_history')}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'broadcast_history' && data && (
                <BroadcastHistoryTab
                  jobs={data.broadcastJobs || []}
                  legacyLogs={data.broadcastLogs || []}
                  session={session}
                  onJobsSync={(nextJobs) =>
                    patchData((prev) => ({
                      ...prev,
                      broadcastJobs: nextJobs,
                    }))
                  }
                  onOpenNewBroadcast={() => switchTab('broadcast')}
                  onNotify={notify}
                  onRefresh={() => void fetchBootstrap(true)}
                />
              )}

              {activeTab === 'history' && isSuperAdmin && data && (
                <ActivityHistoryTab history={data.activityHistory || []} session={session} />
              )}

              {activeTab === 'admins' && canManageAdmins && data && (
                <AdminsTab
                  admins={data.admins}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'settings' && data && (
                <SuperAdminSettingsTab
                  settings={safeSettings}
                  session={session}
                  onRefresh={() => void fetchBootstrap(true)}
                  onWaStatusSync={(res) => {
                    setWaStatusData(res);
                    setWaStatusChecked(true);
                  }}
                  onNotify={notify}
                  onRunBackground={runInBackground}
                />
              )}

              {activeTab === 'code' && isSuperAdmin && <CodeViewerTab onNotify={notify} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* NAVIGASI BAWAH PONSEL */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe no-print">
        <div className="grid grid-cols-5 h-16 items-center">
          {(
            [
              { id: 'overview', label: 'Dashboard', icon: Home },
              { id: 'orders', label: 'Pesanan', icon: ShoppingBag },
              { id: 'expenses', label: 'Pengeluaran', icon: Receipt },
              { id: 'invoices', label: 'Nota', icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  switchTab(item.id);
                  setMobileMoreOpen(false);
                }}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
                  active ? 'text-[#D91B24] dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="mt-1 text-[10px] font-bold tracking-tight">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              ![`overview`, `orders`, `expenses`, `invoices`].includes(activeTab)
                ? 'text-[#1E2D7D] dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            {activeBroadcastCount > 0 && (
              <span className="absolute top-1.5 right-4 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D91B24] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                {activeBroadcastCount}
              </span>
            )}
            <span className="mt-1 text-[10px] font-bold tracking-tight">Menu</span>
          </button>
        </div>
      </nav>

      {/* LEMBAR MENU LAINNYA PONSEL (TERKELOMPOK PER KATEGORI) */}
      <AnimatePresence>
        {mobileMoreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMobileMoreOpen(false)}
            className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-xs no-print"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 pb-8 space-y-4 max-h-[85vh] overflow-y-auto"
            >
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Menu &amp; Tampilan</h3>
                <button
                  type="button"
                  onClick={() => setMobileMoreOpen(false)}
                  className="p-2 rounded-xl text-slate-400 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4">
                {navGroups.map((group) => (
                  <div key={group.id} className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {group.title}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              switchTab(item.id);
                              setMobileMoreOpen(false);
                            }}
                            className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left text-xs font-bold cursor-pointer transition-colors ${
                              active
                                ? 'border-[#1E2D7D] bg-[#1E2D7D] text-white'
                                : 'border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Icon
                                className={`h-4 w-4 shrink-0 ${
                                  active ? 'text-white' : 'text-[#1E2D7D] dark:text-blue-400'
                                }`}
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badge !== undefined && item.badge > 0 ? (
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                                  active ? 'bg-white text-[#1E2D7D]' : 'bg-[#D91B24] text-white'
                                }`}
                              >
                                {item.badge}
                              </span>
                            ) : item.alertDot ? (
                              <span
                                title="WhatsApp belum tersambung"
                                className="h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-amber-200 dark:ring-amber-900 shrink-0"
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <p className="text-xs font-bold text-slate-500">Tema Tampilan</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: 'Terang' },
                      { id: 'dark', label: 'Gelap' },
                      { id: 'system', label: 'Otomatis' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onThemeChange(opt.id)}
                      className={`h-10 rounded-xl text-xs font-bold cursor-pointer ${
                        theme === opt.id
                          ? 'bg-[#1E2D7D] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={onNavigatePublic}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-bold cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Halaman Utama</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LACI PUSAT PEMBERITAHUAN (GESER DARI KANAN) */}
      <AnimatePresence>
        {notifOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setNotifOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs no-print"
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-slate-900 h-full flex flex-col border-l border-slate-200 dark:border-slate-800 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Pemberitahuan</h3>
                  <p className="text-xs text-slate-500 tabular-nums">{unreadCount} belum dibaca</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Tandai Baca</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {pushPerm !== 'granted' && pushPerm !== 'unsupported' && (
                <div className="border-b border-slate-200 dark:border-slate-800 bg-blue-50/70 dark:bg-blue-950/30 px-5 py-3 flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    Aktifkan pemberitahuan perangkat agar langsung tahu saat ada pesanan atau pelunasan baru.
                  </p>
                  <button
                    type="button"
                    onClick={handleEnableBrowserNotif}
                    className="rounded-xl bg-[#1E2D7D] px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap cursor-pointer"
                  >
                    Aktifkan
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-4">
                {(data?.notifications || []).length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500">Belum ada pemberitahuan.</p>
                ) : (
                  (data?.notifications || []).map((n) => (
                    <div
                      key={n.id}
                      className={`py-3.5 px-3 rounded-2xl mb-1 ${
                        n.isRead ? '' : 'bg-blue-50/50 dark:bg-blue-950/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</p>
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{n.message}</p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL PRATINJAU & KIRIM NOTA */}
      <AnimatePresence>
        {enrichedSelectedInvoice && data && (
          <InvoiceModal
            invoice={enrichedSelectedInvoice}
            allOrderInvoices={activeOrderInvoices.length ? activeOrderInvoices : [enrichedSelectedInvoice]}
            settings={safeSettings}
            session={session}
            onClose={() => setSelectedInvoice(null)}
            onRefresh={() => void fetchBootstrap(true)}
            onNotify={notify}
            onRunBackground={runInBackground}
          />
        )}
      </AnimatePresence>

      {/* ANTREAN PROSES LATAR BELAKANG */}
      <BackgroundTaskTray tasks={backgroundTasks} onDismiss={dismissTask} />

      {/* NOTIFIKASI SINGKAT */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.22 }}
            role="status"
            className={`fixed bottom-20 lg:bottom-6 left-4 z-50 max-w-sm rounded-2xl px-4 py-3 text-xs font-bold text-white shadow-xl no-print ${
              toast.type === 'error' ? 'bg-[#D91B24]' : 'bg-[#1E2D7D]'
            }`}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
