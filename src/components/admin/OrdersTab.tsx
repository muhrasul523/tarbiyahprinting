import React, { useDeferredValue, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Calendar,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileText,
  MessageCircle,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminBootstrapData,
  AuthSession,
  DiscountType,
  Gender,
  Invoice,
  Order,
  OrderItem,
  OrderItemAddon,
  OrderStatus,
  Product,
} from '../../types';
import {
  buildWaMeUrl,
  computeOrderItemPricing,
  computeOrderPricing,
  formatDateTimeId,
  formatDiscountLabel,
  formatGenderLabel,
  formatMonthLabelId,
  formatNumber,
  formatRecipientDisplay,
  formatRupiah,
  formatWaDisplay,
  getOrderStatusMeta,
  getTodayDateInput,
  normalizeOrderStatus,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../../utils/formatters';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';
import { SearchableSelect } from '../common/SearchableSelect';

interface OrdersTabProps {
  orders: Order[];
  products: Product[];
  invoices: Invoice[];
  session: AuthSession;
  onRefresh: () => void;
  onOptimisticPatch?: (updater: (prev: AdminBootstrapData) => AdminBootstrapData) => void;
  onOpenInvoice: (invoice: Invoice) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

function buildOrderInvoicePreview(order: Order): Invoice {
  const isCompleted = normalizeOrderStatus(order.orderStatus) === 'SELESAI';
  const calc = computeOrderPricing(order.items, order.discountType, order.discountValue, order.discount);
  return {
    id: `DRAFT-${order.id}`,
    invoiceNumber: `NOTA-${order.orderCode.replace(/^TP-/i, '')}`,
    orderId: order.id,
    orderCode: order.orderCode,
    version: 1,
    customerName: order.customerName,
    customerGender: order.customerGender,
    customerWa: order.customerWa,
    items: calc.items,
    totalQty: calc.totalQty,
    subtotal: calc.subtotal,
    discountType: calc.discountType,
    discountValue: calc.discountValue,
    discount: calc.discount,
    grandTotal: calc.grandTotal,
    paidAmount: isCompleted ? calc.grandTotal : 0,
    remainingAmount: isCompleted ? 0 : calc.grandTotal,
    paymentStatus: isCompleted ? 'LUNAS' : 'BELUM_BAYAR',
    issuedAt: order.createdAt || new Date().toISOString(),
    issuedBy: 'Admin',
    notes: order.notes || order.statusNote || '',
    driveFileId: '',
    driveFileUrl: '',
    sentStatus: 'BELUM_DIKIRIM',
    sentAt: '',
  };
}

function toggleOrderItemAddon(
  item: OrderItem,
  addon: { id: string; name: string; unit: string; price: number },
  checked: boolean
): OrderItem {
  const existing = item.addons || [];
  const nextAddons: OrderItemAddon[] = checked
    ? [
        ...existing.filter((a) => a.id !== addon.id),
        {
          id: addon.id,
          name: addon.name,
          unit: addon.unit,
          qty: 1,
          unitPrice: addon.price,
          subtotal: addon.price,
        },
      ]
    : existing.filter((a) => a.id !== addon.id);
  return computeOrderItemPricing({ ...item, addons: nextAddons });
}

function updateOrderItemAddonQty(item: OrderItem, addonId: string, rawQty: number): OrderItem {
  const qty = Math.max(1, Math.round(rawQty || 1));
  const nextAddons = (item.addons || []).map((a) =>
    a.id === addonId ? { ...a, qty, subtotal: qty * a.unitPrice } : a
  );
  return computeOrderItemPricing({ ...item, addons: nextAddons });
}

export const OrdersTab: React.FC<OrdersTabProps> = ({
  orders,
  products,
  invoices,
  session,
  onRefresh,
  onOptimisticPatch,
  onOpenInvoice,
  onNotify,
  onRunBackground,
}) => {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PROGRES' | 'SELESAI' | 'DIBATALKAN'>('PROGRES');
  const [periodMode, setPeriodMode] = useState<'ALL' | 'MONTH' | 'DATE'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>(() => getTodayDateInput().slice(0, 7));
  const [dateFilter, setDateFilter] = useState<string>(() => getTodayDateInput());
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest'>('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  // Modal Tambah Pesanan Manual (Pilih Barang -> Ukuran (jika ada) -> Jumlah -> Estimasi Harga -> Status PROGRES)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [cName, setCName] = useState('');
  const [cGender, setCGender] = useState<Gender>('');
  const [cWa, setCWa] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cItems, setCItems] = useState<OrderItem[]>([]);

  // Modal Selesaikan Pesanan (Muncul saat klik "Selesai" -> Atur Diskon/Potongan Per Item atau Total -> Terbit Nota)
  const [completeModalOrder, setCompleteModalOrder] = useState<Order | null>(null);
  const [fItems, setFItems] = useState<OrderItem[]>([]);
  const [fOrderType, setFOrderType] = useState<DiscountType>('NONE');
  const [fOrderValue, setFOrderValue] = useState(0);
  const [fNote, setFNote] = useState('');
  const [fNotifyWa, setFNotifyWa] = useState(true);

  // Modal Ubah Rincian Pesanan Progres / Dibatalkan
  const [editModalOrder, setEditModalOrder] = useState<Order | null>(null);
  const [eItems, setEItems] = useState<OrderItem[]>([]);
  const [eNotes, setENotes] = useState('');
  const [eStatusNote, setEStatusNote] = useState('');
  const [eOrderStatus, setEOrderStatus] = useState<OrderStatus>('PROGRES');

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${p.category} · ${p.unit}`,
        meta: formatRupiah(p.basePrice),
      })),
    [products]
  );

  const invoicesByOrderMap = useMemo(() => {
    const map = new Map<string, Invoice[]>();
    for (const inv of invoices) {
      const list = map.get(inv.orderId) || [];
      list.push(inv);
      map.set(inv.orderId, list);
    }
    map.forEach((list) => list.sort((a, b) => b.version - a.version));
    return map;
  }, [invoices]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(getTodayDateInput().slice(0, 7));
    orders.forEach((o) => {
      const ym = String(o.createdAt || o.updatedAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders]);

  const periodScopedOrders = useMemo(() => {
    if (periodMode === 'ALL') return orders;
    return orders.filter((o) => {
      const rawDate = String(o.createdAt || o.updatedAt || '').slice(0, 10);
      if (periodMode === 'MONTH' && monthFilter) return rawDate.slice(0, 7) === monthFilter;
      if (periodMode === 'DATE' && dateFilter) return rawDate === dateFilter;
      return true;
    });
  }, [orders, periodMode, monthFilter, dateFilter]);

  const counts = useMemo(() => {
    let progres = 0;
    let selesai = 0;
    let cancelled = 0;
    periodScopedOrders.forEach((o) => {
      const st = normalizeOrderStatus(o.orderStatus);
      if (st === 'SELESAI') selesai++;
      else if (st === 'DIBATALKAN') cancelled++;
      else progres++;
    });
    return { all: periodScopedOrders.length, progres, selesai, cancelled };
  }, [periodScopedOrders]);

  const filteredOrders = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = periodScopedOrders.filter((o) => {
      const st = normalizeOrderStatus(o.orderStatus);
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerWa.toLowerCase().includes(q) ||
        o.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'oldest') {
      return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    if (sortBy === 'highest') {
      return [...list].sort((a, b) => b.grandTotal - a.grandTotal);
    }
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [orders, deferredSearch, statusFilter, sortBy]);

  const paginatedOrders = useMemo(() => {
    if (pageSize === 'ALL') return filteredOrders;
    const start = (page - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, page, pageSize]);

  const openCreateModal = () => {
    const first = products[0];
    const firstVar = first?.variants[0];
    setCName('');
    setCGender('');
    setCWa('');
    setCAddress('');
    setCNotes('');
    setCItems(
      first
        ? [
            computeOrderItemPricing({
              productId: first.id,
              productName: first.name,
              sizeSpec: firstVar?.label || '',
              qty: Math.max(1, first.minOrder || 1),
              unit: first.unit,
              unitPrice: firstVar?.price ?? first.basePrice,
              discountType: 'NONE',
              discountValue: 0,
            }),
          ]
        : [
            computeOrderItemPricing({
              productId: '',
              productName: '',
              sizeSpec: '',
              qty: 1,
              unit: 'pcs',
              unitPrice: 0,
              discountType: 'NONE',
              discountValue: 0,
            }),
          ]
    );
    setShowCreateModal(true);
  };

  const cPricing = useMemo(() => computeOrderPricing(cItems, 'NONE', 0), [cItems]);

  const fPricing = useMemo(
    () => computeOrderPricing(fItems, fOrderType, fOrderValue),
    [fItems, fOrderType, fOrderValue]
  );

  const handleCreateOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) {
      onNotify('Nama pelanggan wajib diisi.', 'error');
      return;
    }
    if (!cGender) {
      onNotify('Jenis kelamin pelanggan wajib dipilih.', 'error');
      return;
    }
    const waCheck = validateIndonesianMobile(cWa);
    if (!waCheck.valid) {
      onNotify(waCheck.error || 'Nomor WhatsApp pelanggan belum valid.', 'error');
      return;
    }
    if (cItems.length === 0 || cItems.some((it) => !it.productName.trim())) {
      onNotify('Minimal satu produk harus dipilih.', 'error');
      return;
    }

    const pricing = computeOrderPricing(cItems, 'NONE', 0);
    const payload = {
      customerName: cName.trim(),
      customerGender: cGender,
      customerWa: waCheck.normalized,
      customerAddress: cAddress.trim(),
      items: pricing.items,
      discountType: 'NONE' as DiscountType,
      discountValue: 0,
      discount: 0,
      orderStatus: 'PROGRES' as OrderStatus,
      notes: cNotes.trim(),
    };

    const tempId = `TEMP-ORD-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimisticOrder: Order = {
      id: tempId,
      orderCode: `TP-${nowIso.slice(0, 10).replace(/-/g, '')}-BARU`,
      customerName: payload.customerName,
      customerGender: payload.customerGender,
      customerWa: payload.customerWa,
      customerAddress: payload.customerAddress,
      items: pricing.items,
      totalQty: pricing.totalQty,
      subtotal: pricing.subtotal,
      discountType: 'NONE',
      discountValue: 0,
      discount: 0,
      grandTotal: pricing.grandTotal,
      dpAmount: 0,
      paidAmount: 0,
      remainingAmount: pricing.grandTotal,
      paymentStatus: 'BELUM_BAYAR',
      orderStatus: 'PROGRES',
      statusNote: 'Pesanan masuk dan sedang diproses.',
      statusHistory: [
        {
          status: 'PROGRES',
          at: nowIso,
          by: session.user.name,
          note: 'Pesanan masuk dan sedang diproses.',
        },
      ],
      notes: payload.notes,
      source: 'ADMIN',
      createdBy: session.user.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setShowCreateModal(false);
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        orders: [optimisticOrder, ...prev.orders],
      }));
    }

    void onRunBackground({
      label: `Mencatat pesanan ${payload.customerName}...`,
      doneLabel: `Pesanan ${payload.customerName} masuk daftar Progres`,
      task: () => api.createAdminOrder(session, payload),
      onSuccess: (res) => {
        const createdOrder = res?.order;
        if (onOptimisticPatch && createdOrder) {
          onOptimisticPatch((prev) => ({
            ...prev,
            orders: [createdOrder, ...prev.orders.filter((o) => o.id !== tempId && o.id !== createdOrder.id)],
          }));
        }
        onRefresh();
      },
      onError: (err) => {
        if (onOptimisticPatch) {
          onOptimisticPatch((prev) => ({
            ...prev,
            orders: prev.orders.filter((o) => o.id !== tempId),
          }));
        }
        onNotify(err.message, 'error');
      },
    });
  };

  const openCompleteModal = (order: Order) => {
    const calc = computeOrderPricing(order.items, order.discountType, order.discountValue, order.discount);
    setCompleteModalOrder(order);
    setFItems(calc.items.map((it) => ({ ...it })));
    setFOrderType(calc.discountType);
    setFOrderValue(calc.discountValue);
    setFNote(order.statusNote || 'Pesanan selesai dan nota telah diterbitkan.');
    setFNotifyWa(true);
  };

  const handleCompleteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeModalOrder) return;
    const target = completeModalOrder;
    const calc = computeOrderPricing(fItems, fOrderType, fOrderValue);
    const noteText = fNote.trim() || 'Pesanan selesai dan nota telah diterbitkan.';
    const shouldNotify = fNotifyWa;
    const alreadyCompleted = normalizeOrderStatus(target.orderStatus) === 'SELESAI';

    setCompleteModalOrder(null);
    const nowIso = new Date().toISOString();
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === target.id
            ? {
                ...o,
                items: calc.items,
                totalQty: calc.totalQty,
                subtotal: calc.subtotal,
                discountType: calc.discountType,
                discountValue: calc.discountValue,
                discount: calc.discount,
                grandTotal: calc.grandTotal,
                paidAmount: calc.grandTotal,
                remainingAmount: 0,
                paymentStatus: 'LUNAS',
                orderStatus: 'SELESAI',
                statusNote: noteText,
                updatedAt: nowIso,
              }
            : o
        ),
      }));
    }

    void onRunBackground({
      label: alreadyCompleted
        ? `Memperbarui diskon & nota ${target.orderCode}...`
        : `Menyelesaikan ${target.orderCode} & menerbitkan nota...`,
      doneLabel: `${target.orderCode} selesai · Nota terbit & masuk pemasukan`,
      task: () =>
        api.completeOrder(session, {
          orderId: target.id,
          items: calc.items,
          discountType: calc.discountType,
          discountValue: calc.discountValue,
          discount: calc.discount,
          statusNote: noteText,
          invoiceNote: noteText,
          notifyWa: shouldNotify,
        }),
      onSuccess: (res) => {
        if (onOptimisticPatch) {
          onOptimisticPatch((prev) => ({
            ...prev,
            orders: res.order
              ? prev.orders.map((o) => (o.id === res.order.id ? res.order : o))
              : prev.orders,
            invoices: res.invoice
              ? [res.invoice, ...prev.invoices.filter((inv) => inv.id !== res.invoice.id)]
              : prev.invoices,
          }));
        }
        onRefresh();
        if (res.invoice) {
          onOpenInvoice(res.invoice);
        }
      },
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  const openEditModal = (order: Order) => {
    setEditModalOrder(order);
    setEItems(order.items.map((it) => computeOrderItemPricing(it)));
    setENotes(order.notes || '');
    setEStatusNote(order.statusNote || '');
    setEOrderStatus(normalizeOrderStatus(order.orderStatus));
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalOrder) return;
    const target = editModalOrder;
    const calc = computeOrderPricing(eItems, target.discountType, target.discountValue, target.discount);
    const nextNotes = eNotes.trim();
    const nextStatusNote = eStatusNote.trim();
    const nextStatus = eOrderStatus;

    setEditModalOrder(null);
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === target.id
            ? {
                ...o,
                items: calc.items,
                totalQty: calc.totalQty,
                subtotal: calc.subtotal,
                discount: calc.discount,
                grandTotal: calc.grandTotal,
                remainingAmount: nextStatus === 'SELESAI' ? 0 : calc.grandTotal,
                notes: nextNotes,
                statusNote: nextStatusNote,
                orderStatus: nextStatus,
                updatedAt: new Date().toISOString(),
              }
            : o
        ),
      }));
    }

    void onRunBackground({
      label: `Menyimpan perubahan ${target.orderCode}...`,
      doneLabel: `Pesanan ${target.orderCode} berhasil diperbarui`,
      task: () =>
        api.updateOrder(session, {
          id: target.id,
          items: calc.items,
          notes: nextNotes,
          statusNote: nextStatusNote,
          orderStatus: nextStatus,
        }),
      onSuccess: (res) => {
        const updated = res?.order;
        if (onOptimisticPatch && updated) {
          onOptimisticPatch((prev) => ({
            ...prev,
            orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
          }));
        }
        onRefresh();
      },
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  const handleDeleteOrder = (order: Order) => {
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== order.id),
      }));
    }
    void onRunBackground({
      label: `Menghapus pesanan ${order.orderCode}...`,
      doneLabel: `Pesanan ${order.orderCode} dihapus (tercatat di Riwayat Aktivitas)`,
      task: () => api.deleteOrder(session, order.id),
      onSuccess: () => onRefresh(),
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Kepala Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Daftar Pesanan</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pesanan masuk otomatis berstatus <strong>Progres</strong>. Klik <strong>Selesai</strong> untuk memberi diskon/potongan opsional dan menerbitkan Nota pemasukan.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Pesanan</span>
        </button>
      </div>

      {/* Bilah Pencarian, Filter Periode & 2 Status */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari kode pesanan, nama, nomor WA, atau nama barang..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
            />
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'MONTH', label: 'Bulan' },
                  { id: 'DATE', label: 'Tanggal' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPeriodMode(opt.id);
                    setPage(1);
                  }}
                  className={`h-9 rounded-lg px-2.5 text-xs font-bold transition-colors cursor-pointer ${
                    periodMode === opt.id
                      ? 'bg-[#1E2D7D] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {periodMode === 'MONTH' && (
              <div className="relative flex-1 min-w-[120px]">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <select
                  value={monthFilter}
                  onChange={(e) => {
                    setMonthFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-8 pr-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatMonthLabelId(ym)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {periodMode === 'DATE' && (
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setPage(1);
                }}
                className="flex-1 min-w-[125px] h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-2.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums"
              />
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'newest' | 'oldest' | 'highest');
                setPage(1);
              }}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="newest">Terbaru Masuk</option>
              <option value="oldest">Terlama Masuk</option>
              <option value="highest">Nominal Terbesar</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'PROGRES', label: `Belum Selesai (${counts.progres})` },
              { id: 'ALL', label: `Semua (${counts.all})` },
              { id: 'SELESAI', label: `Selesai (${counts.selesai})` },
              ...(counts.cancelled > 0 ? [{ id: 'DIBATALKAN' as const, label: `Dibatalkan (${counts.cancelled})` }] : []),
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1E2D7D] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Daftar Pesanan */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        {paginatedOrders.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
              Belum ada pesanan yang sesuai pencarian.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pesanan dari halaman utama maupun tambah pesanan manual akan tampil di sini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedOrders.map((order) => {
              const normStatus = normalizeOrderStatus(order.orderStatus);
              const stMeta = getOrderStatusMeta(normStatus);
              const orderInvs = invoicesByOrderMap.get(order.id) || [];
              const latestInv = orderInvs[0];
              const isCompleted = normStatus === 'SELESAI';

              const orderCalc = computeOrderPricing(
                order.items,
                order.discountType,
                order.discountValue,
                order.discount
              );
              const orderDiscLabel = formatDiscountLabel(
                orderCalc.discountType,
                orderCalc.discountValue,
                orderCalc.discount
              );

              return (
                <div key={order.id} className="py-5 first:pt-1 last:pb-2 space-y-2.5">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                          {order.orderCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.source === 'WEB' ? 'Pesanan Mandiri' : 'Manual Admin'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTimeId(order.createdAt)}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {order.customerName}
                        </h3>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          {formatGenderLabel(order.customerGender)}
                        </span>
                        <span className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${stMeta.bgClass} ${stMeta.textClass}`}>
                          {stMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <a
                          href={buildWaMeUrl(
                            order.customerWa,
                            `Assalamu'alaikum ${formatRecipientDisplay(order.customerName, order.customerGender)}, terkait pesanan ${order.orderCode}:`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400 hover:underline tabular-nums"
                        >
                          <span>{formatWaDisplay(order.customerWa)}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        {order.customerAddress && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="break-words leading-snug">{order.customerAddress}</span>
                          </>
                        )}
                      </div>

                      <div className="pt-1 space-y-1.5">
                        {order.items.map((it, idx) => {
                          const itemDiscText = formatDiscountLabel(
                            it.discountType,
                            it.discountValue,
                            it.discountAmount
                          );
                          return (
                            <div key={idx} className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
                                <span className="font-semibold">{it.productName}</span>
                                {it.sizeSpec && it.sizeSpec !== '-' && (
                                  <span className="text-slate-500 dark:text-slate-400">({it.sizeSpec})</span>
                                )}
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {formatNumber(it.qty)} {it.unit} × {formatRupiah(it.unitPrice)}
                                </span>
                                {itemDiscText && (
                                  <span className="font-mono text-[11px] font-bold text-[#D91B24] dark:text-rose-400">
                                    ({itemDiscText})
                                  </span>
                                )}
                              </div>
                              {it.addons && it.addons.length > 0 && (
                                <div className="pl-3 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                  {it.addons.map((addon) => (
                                    <span key={addon.id}>
                                      + {addon.name} ({formatNumber(addon.qty)} {addon.unit} × {formatRupiah(addon.unitPrice)})
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {order.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">Catatan: {order.notes}</p>
                      )}
                      {order.statusNote && (
                        <p className="text-xs text-[#1E2D7D] dark:text-blue-300 font-medium leading-snug">
                          Keterangan: {order.statusNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
                      <div className="lg:text-right space-y-0.5 tabular-nums">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isCompleted ? 'Total Pembayaran (Masuk Pemasukan)' : 'Estimasi Harga'}
                        </p>
                        {orderCalc.totalSavings > 0 && (
                          <p className="font-mono text-[11px] text-slate-400 line-through">
                            {formatRupiah(orderCalc.grossTotal)}
                          </p>
                        )}
                        <p
                          className={`font-mono text-lg font-extrabold ${
                            isCompleted
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {formatRupiah(order.grandTotal)}
                        </p>
                        {orderCalc.totalSavings > 0 && (
                          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {orderDiscLabel || `Hemat ${formatRupiah(orderCalc.totalSavings)}`}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {normStatus === 'PROGRES' && (
                          <button
                            type="button"
                            onClick={() => openCompleteModal(order)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Selesai</span>
                          </button>
                        )}

                        {normStatus !== 'DIBATALKAN' && (
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(latestInv || buildOrderInvoicePreview(order))}
                            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                              isCompleted
                                ? 'bg-[#1E2D7D] text-white hover:bg-[#15205B]'
                                : 'border border-[#1E2D7D]/30 bg-blue-50/70 dark:bg-blue-950/30 text-[#1E2D7D] dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-950/50'
                            }`}
                          >
                            <FileText className="h-4 w-4" />
                            <span>{isCompleted ? 'Lihat Nota' : 'Nota (Belum Lunas)'}</span>
                          </button>
                        )}

                        {isCompleted && (
                          <button
                            type="button"
                            onClick={() => openCompleteModal(order)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                            title="Sesuaikan diskon atau potongan harga"
                          >
                            <Tag className="h-3.5 w-3.5 text-[#D91B24]" />
                            <span>Atur Diskon</span>
                          </button>
                        )}

                        {normStatus !== 'SELESAI' && (
                          <button
                            type="button"
                            onClick={() => openEditModal(order)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Ubah</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(order)}
                          aria-label={`Hapus pesanan ${order.orderCode}`}
                          className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] hover:border-rose-200 dark:hover:border-rose-800 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <PaginationBar
          totalItems={filteredOrders.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* MODAL TAMBAH PESANAN MANUAL SEDERHANA */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl my-4 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    Tambah Pesanan Baru
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pilih produk, masukkan ukuran (jika ada) dan jumlah. Pesanan langsung masuk status <strong>Progres</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleCreateOrderSubmit} className="p-5 sm:p-6 space-y-5">
                {/* Identitas Pelanggan */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Pelanggan / Instansi *
                    </label>
                    <input
                      type="text"
                      required
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      placeholder="Contoh: Ahmad / SDIT Al-Bina"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Jenis Kelamin *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { value: 'LAKI_LAKI', label: 'Laki-laki' },
                          { value: 'PEREMPUAN', label: 'Perempuan' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCGender(opt.value)}
                          className={`h-11 rounded-xl border text-xs font-bold cursor-pointer ${
                            cGender === opt.value
                              ? 'bg-[#1E2D7D] border-[#1E2D7D] text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nomor WhatsApp *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={cWa}
                      onChange={(e) => setCWa(sanitizeWaInput(e.target.value, false))}
                      placeholder="081234567890"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Alamat (Opsional)
                    </label>
                    <input
                      type="text"
                      value={cAddress}
                      onChange={(e) => setCAddress(e.target.value)}
                      placeholder="Alamat / pengantaran"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                  </div>
                </div>

                {/* Daftar Barang Pesanan */}
                <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Pilih Pesanan, Ukuran &amp; Jumlah
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const fallback = products[0];
                        const v = fallback?.variants[0];
                        setCItems((prev) => [
                          ...prev,
                          computeOrderItemPricing({
                            productId: fallback?.id || '',
                            productName: fallback?.name || 'Produk Cetak',
                            sizeSpec: v?.label || '',
                            qty: 1,
                            unit: fallback?.unit || 'pcs',
                            unitPrice: v?.price ?? fallback?.basePrice ?? 0,
                          }),
                        ]);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Item
                    </button>
                  </div>

                  {cItems.map((it, idx) => {
                    const selectedProd = productMap.get(it.productId);
                    const rowCalc = computeOrderItemPricing(it);
                    return (
                      <div
                        key={idx}
                        className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-3 border border-slate-200/70 dark:border-slate-700/60"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Pilih Produk
                            </label>
                            <SearchableSelect
                              options={productOptions}
                              value={it.productId}
                              onChange={(prodId) => {
                                const prod = productMap.get(prodId);
                                if (!prod) return;
                                const v = prod.variants[0];
                                setCItems((prev) =>
                                  prev.map((row, i) =>
                                      i === idx
                                        ? computeOrderItemPricing({
                                            ...row,
                                            productId: prod.id,
                                            productName: prod.name,
                                            sizeSpec: v?.label || '',
                                            unit: prod.unit,
                                            unitPrice: v?.price ?? prod.basePrice,
                                            addons: [],
                                          })
                                        : row
                                  )
                                );
                              }}
                              placeholder="Cari nama barang..."
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Ukuran / Varian (Jika Ada)
                            </label>
                            {selectedProd && selectedProd.variants.length > 0 ? (
                              <div className="space-y-1.5">
                                <select
                                  value={
                                    selectedProd.variants.some((v) => v.label === it.sizeSpec)
                                      ? it.sizeSpec
                                      : '__custom__'
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === '__custom__') return;
                                    const foundVar = selectedProd.variants.find((v) => v.label === val);
                                    setCItems((prev) =>
                                      prev.map((row, i) =>
                                        i === idx
                                          ? computeOrderItemPricing({
                                              ...row,
                                              sizeSpec: val,
                                              unitPrice: foundVar ? foundVar.price : row.unitPrice,
                                            })
                                          : row
                                      )
                                    );
                                  }}
                                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                                >
                                  {selectedProd.variants.map((v) => (
                                    <option key={v.label} value={v.label}>
                                      {v.label} — {formatRupiah(v.price)}
                                    </option>
                                  ))}
                                  <option value="__custom__">Isi Ukuran Manual...</option>
                                </select>
                                {!selectedProd.variants.some((v) => v.label === it.sizeSpec) && (
                                  <input
                                    type="text"
                                    value={it.sizeSpec}
                                    onChange={(e) =>
                                      setCItems((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, sizeSpec: e.target.value } : row
                                        )
                                      )
                                    }
                                    placeholder="Tulis ukuran khusus (mis. 3x1 m)"
                                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                                  />
                                )}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={it.sizeSpec}
                                onChange={(e) =>
                                  setCItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, sizeSpec: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="Kosongkan jika tidak ada ukuran"
                                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                              />
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                          <div className="col-span-1 sm:col-span-3">
                            <label className="block text-[11px] text-slate-500 mb-1">Jumlah ({it.unit})</label>
                            <input
                              type="number"
                              min={1}
                              value={it.qty}
                              onChange={(e) => {
                                const qty = Math.max(1, Number(e.target.value || 1));
                                setCItems((prev) =>
                                  prev.map((row, i) => (i === idx ? computeOrderItemPricing({ ...row, qty }) : row))
                                );
                              }}
                              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-sm tabular-nums"
                            />
                          </div>
                          <div className="col-span-1 sm:col-span-4">
                            <label className="block text-[11px] text-slate-500 mb-1">Harga Satuan (Rp)</label>
                            <input
                              type="number"
                              min={0}
                              value={it.unitPrice}
                              onChange={(e) => {
                                const price = Math.max(0, Number(e.target.value || 0));
                                setCItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? computeOrderItemPricing({ ...row, unitPrice: price }) : row
                                  )
                                );
                              }}
                              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-sm tabular-nums"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-5 flex items-center justify-between sm:justify-end gap-2 pt-1 sm:pt-0">
                            <div className="sm:text-right">
                              <p className="text-[11px] text-slate-500">Estimasi Harga</p>
                              <p className="font-mono text-sm font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                {formatRupiah(rowCalc.subtotal)}
                              </p>
                            </div>
                            {cItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setCItems((prev) => prev.filter((_, i) => i !== idx))}
                                aria-label="Hapus item"
                                className="h-10 w-10 inline-flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer shrink-0"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {selectedProd && selectedProd.addons && selectedProd.addons.length > 0 && (
                          <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60 space-y-2">
                            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              Tambahan / Add-On (Opsional)
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {selectedProd.addons.map((addon) => {
                                const activeAddon = (it.addons || []).find((a) => a.id === addon.id);
                                return (
                                  <div
                                    key={addon.id}
                                    className={`rounded-xl border px-3 py-2 text-xs transition-colors ${
                                      activeAddon
                                        ? 'border-[#1E2D7D] bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-500/60'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                                    }`}
                                  >
                                    <label className="flex items-start justify-between gap-2 cursor-pointer">
                                      <span className="flex items-start gap-2 min-w-0">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(activeAddon)}
                                          onChange={(e) =>
                                            setCItems((prev) =>
                                              prev.map((row, i) =>
                                                i === idx ? toggleOrderItemAddon(row, addon, e.target.checked) : row
                                              )
                                            )
                                          }
                                          className="mt-0.5 h-4 w-4 rounded accent-[#1E2D7D] shrink-0"
                                        />
                                        <span className="font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                                          {addon.name}
                                        </span>
                                      </span>
                                      <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums shrink-0">
                                        {formatRupiah(addon.price)}/{addon.unit}
                                      </span>
                                    </label>

                                    {activeAddon && (
                                      <div className="mt-2 flex items-center justify-between gap-2 pl-6">
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          Jumlah ({addon.unit})
                                        </span>
                                        <input
                                          type="number"
                                          min={1}
                                          value={activeAddon.qty}
                                          onChange={(e) =>
                                            setCItems((prev) =>
                                              prev.map((row, i) =>
                                                i === idx
                                                  ? updateOrderItemAddonQty(row, addon.id, Number(e.target.value || 1))
                                                  : row
                                              )
                                            )
                                          }
                                          className="w-20 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-right font-mono text-xs font-bold tabular-nums"
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Pesanan (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={cNotes}
                    onChange={(e) => setCNotes(e.target.value)}
                    placeholder="Keterangan warna, finishing, atau tenggat selesai..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="tabular-nums">
                    <p className="text-xs text-slate-500">Estimasi Total ({formatNumber(cPricing.totalQty)} item)</p>
                    <p className="font-mono text-xl font-extrabold text-[#D91B24] tabular-nums">
                      {formatRupiah(cPricing.grandTotal)}
                    </p>
                  </div>
                  <div className="flex gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(false)}
                      className="flex-1 sm:flex-none rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Simpan Pesanan (Progres)</span>
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL SELESAIKAN PESANAN + DISKON / POTONGAN HARGA -> TERBIT NOTA */}
      <AnimatePresence>
        {completeModalOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl my-4 space-y-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <span>Selesaikan Pesanan &amp; Atur Diskon / Potongan</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {completeModalOrder.orderCode} · {completeModalOrder.customerName} — atur diskon/potongan jika ada, lalu terbitkan Nota pemasukan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCompleteModalOrder(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCompleteSubmit} className="space-y-4">
                {/* 1. Daftar Item & Diskon/Potongan Per Item */}
                <div className="space-y-2.5 max-h-[40vh] overflow-y-auto pr-1">
                  <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                    1. Rincian Barang &amp; Diskon / Potongan Per Item (Opsional)
                  </p>
                  {fItems.map((it, idx) => {
                    const rowCalc = computeOrderItemPricing(it);
                    const gross = rowCalc.grossSubtotal ?? rowCalc.qty * rowCalc.unitPrice;
                    const rowDisc = formatDiscountLabel(
                      rowCalc.discountType,
                      rowCalc.discountValue,
                      rowCalc.discountAmount
                    );
                    return (
                      <div
                        key={`${it.productId}-${idx}`}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                              {it.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
                              {it.sizeSpec || '-'} · {formatNumber(it.qty)} {it.unit} × {formatRupiah(it.unitPrice)}
                            </p>
                            {it.addons && it.addons.length > 0 && (
                              <div className="mt-0.5 space-y-0.5 text-[11px] font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                {it.addons.map((addon) => (
                                  <p key={addon.id}>
                                    + {addon.name} ({formatNumber(addon.qty)} {addon.unit} × {formatRupiah(addon.unitPrice)})
                                  </p>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            {rowCalc.discountAmount && rowCalc.discountAmount > 0 ? (
                              <>
                                <p className="font-mono text-[11px] text-slate-400 line-through">
                                  {formatRupiah(gross)}
                                </p>
                                <p className="font-mono text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300">
                                  {formatRupiah(rowCalc.subtotal)}
                                </p>
                              </>
                            ) : (
                              <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                                {formatRupiah(rowCalc.subtotal)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <div className="sm:col-span-5">
                            <select
                              value={it.discountType || 'NONE'}
                              onChange={(e) => {
                                const nextType = e.target.value as DiscountType;
                                setFItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          discountType: nextType,
                                          discountValue:
                                            nextType === 'NONE'
                                              ? 0
                                              : nextType === 'PERCENT'
                                                ? Math.min(100, row.discountValue || 10)
                                                : Math.min(gross, row.discountValue || 0),
                                        }
                                      : row
                                  )
                                );
                              }}
                              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold"
                            >
                              <option value="NONE">Tanpa Diskon Item</option>
                              <option value="PERCENT">Diskon Persen (1–100%)</option>
                              <option value="AMOUNT">Potongan Harga (Rp)</option>
                            </select>
                          </div>
                          {it.discountType && it.discountType !== 'NONE' && (
                            <div className="sm:col-span-4 relative">
                              <input
                                type="number"
                                min={it.discountType === 'PERCENT' ? 1 : 0}
                                max={it.discountType === 'PERCENT' ? 100 : gross}
                                step={it.discountType === 'PERCENT' ? 1 : 500}
                                value={it.discountValue ?? 0}
                                onChange={(e) => {
                                  const raw = Number(e.target.value || 0);
                                  const clamped =
                                    it.discountType === 'PERCENT'
                                      ? Math.min(100, Math.max(0, raw))
                                      : Math.min(gross, Math.max(0, Math.round(raw)));
                                  setFItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, discountValue: clamped } : row))
                                  );
                                }}
                                className="w-full h-9 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 pl-2.5 pr-9 font-mono text-xs font-bold tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                                {it.discountType === 'PERCENT' ? '%' : 'Rp'}
                              </span>
                            </div>
                          )}
                          <div className="sm:col-span-3 sm:text-right text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {rowDisc || (it.discountType === 'AMOUNT' ? `Maks. ${formatRupiah(gross)}` : '')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 2. Diskon / Potongan Total Keseluruhan */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-[#D91B24]" />
                      <span>2. Diskon / Potongan Total Keseluruhan (Opsional)</span>
                    </p>
                    {fPricing.discount > 0 && (
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatDiscountLabel(fPricing.discountType, fPricing.discountValue, fPricing.discount)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-5">
                      <select
                        value={fOrderType}
                        onChange={(e) => {
                          const next = e.target.value as DiscountType;
                          setFOrderType(next);
                          if (next === 'NONE') setFOrderValue(0);
                          else if (next === 'PERCENT')
                            setFOrderValue((prev) => Math.min(100, Math.max(1, prev || 10)));
                          else setFOrderValue((prev) => Math.min(fPricing.subtotal, Math.max(0, prev)));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold"
                      >
                        <option value="NONE">Tanpa Diskon Total</option>
                        <option value="PERCENT">Diskon Total (1–100%)</option>
                        <option value="AMOUNT">Potongan Harga Total (Rp)</option>
                      </select>
                    </div>
                    {fOrderType !== 'NONE' && (
                      <div className="sm:col-span-4 relative">
                        <input
                          type="number"
                          min={fOrderType === 'PERCENT' ? 1 : 0}
                          max={fOrderType === 'PERCENT' ? 100 : fPricing.subtotal}
                          step={fOrderType === 'PERCENT' ? 1 : 1000}
                          value={fOrderValue}
                          onChange={(e) => {
                            const raw = Number(e.target.value || 0);
                            setFOrderValue(
                              fOrderType === 'PERCENT'
                                ? Math.min(100, Math.max(0, raw))
                                : Math.min(fPricing.subtotal, Math.max(0, Math.round(raw)))
                            );
                          }}
                          className="w-full h-10 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 pl-3 pr-10 font-mono text-sm font-bold tabular-nums"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          {fOrderType === 'PERCENT' ? '%' : 'Rp'}
                        </span>
                      </div>
                    )}
                    <div className="sm:col-span-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {fOrderType === 'PERCENT'
                        ? 'Rentang 1% – 100%'
                        : fOrderType === 'AMOUNT'
                          ? `Maks. ${formatRupiah(fPricing.subtotal)}`
                          : `Subtotal: ${formatRupiah(fPricing.subtotal)}`}
                    </div>
                  </div>
                </div>

                {/* Ringkasan Total Akhir */}
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs space-y-1.5 tabular-nums">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Harga Awal ({formatNumber(fPricing.totalQty)} item)</span>
                    <span className="font-mono font-semibold">{formatRupiah(fPricing.grossTotal)}</span>
                  </div>
                  {fPricing.itemDiscountTotal > 0 && (
                    <div className="flex justify-between text-[#D91B24] dark:text-rose-400">
                      <span>Diskon / Potongan Item</span>
                      <span className="font-mono font-bold">-{formatRupiah(fPricing.itemDiscountTotal)}</span>
                    </div>
                  )}
                  {fPricing.discount > 0 && (
                    <div className="flex justify-between text-[#D91B24] dark:text-rose-400">
                      <span>
                        {fPricing.discountType === 'PERCENT'
                          ? `Diskon Total (${fPricing.discountValue}%)`
                          : 'Potongan Harga Total'}
                      </span>
                      <span className="font-mono font-bold">-{formatRupiah(fPricing.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm">
                    <span className="font-extrabold text-[#1E2D7D] dark:text-blue-300">
                      Total Akhir (Pemasukan)
                    </span>
                    <span className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(fPricing.grandTotal)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <input
                    type="text"
                    value={fNote}
                    onChange={(e) => setFNote(e.target.value)}
                    placeholder="Catatan singkat pada Nota (opsional)..."
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fNotifyWa}
                      onChange={(e) => setFNotifyWa(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#1E2D7D]"
                    />
                    <span>Kirim pemberitahuan pesanan selesai ke WhatsApp pelanggan (jika layanan WA aktif)</span>
                  </label>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCompleteModalOrder(null)}
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 px-5 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Selesai &amp; Terbitkan Nota</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL UBAH PESANAN (PROGRES / BATALKAN) */}
      <AnimatePresence>
        {editModalOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl my-4 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Ubah Rincian Pesanan
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {editModalOrder.orderCode} · {editModalOrder.customerName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditModalOrder(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleEditSubmit} className="space-y-4">
                <div className="space-y-2.5 max-h-[38vh] overflow-y-auto pr-1">
                  {eItems.map((it, idx) => {
                    const selectedProd = productMap.get(it.productId);
                    return (
                      <div
                        key={idx}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5"
                      >
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">{it.productName}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={it.sizeSpec}
                            onChange={(e) =>
                              setEItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, sizeSpec: e.target.value } : row))
                              )
                            }
                            placeholder="Ukuran / Bahan"
                            className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                          />
                          <input
                            type="number"
                            min={1}
                            value={it.qty}
                            onChange={(e) => {
                              const qty = Math.max(1, Number(e.target.value || 1));
                              setEItems((prev) =>
                                prev.map((row, i) => (i === idx ? computeOrderItemPricing({ ...row, qty }) : row))
                              );
                            }}
                            className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-xs tabular-nums"
                          />
                          <input
                            type="number"
                            min={0}
                            value={it.unitPrice}
                            onChange={(e) => {
                              const unitPrice = Math.max(0, Number(e.target.value || 0));
                              setEItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? computeOrderItemPricing({ ...row, unitPrice }) : row
                                )
                              );
                            }}
                            className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-xs tabular-nums"
                          />
                        </div>

                        {selectedProd && selectedProd.addons && selectedProd.addons.length > 0 && (
                          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Add-On Produk</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {selectedProd.addons.map((addon) => {
                                const activeAddon = (it.addons || []).find((a) => a.id === addon.id);
                                return (
                                  <div
                                    key={addon.id}
                                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                  >
                                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                                      <span className="flex items-center gap-1.5 min-w-0">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(activeAddon)}
                                          onChange={(e) =>
                                            setEItems((prev) =>
                                              prev.map((row, i) =>
                                                i === idx ? toggleOrderItemAddon(row, addon, e.target.checked) : row
                                              )
                                            )
                                          }
                                          className="h-3.5 w-3.5 rounded accent-[#1E2D7D] shrink-0"
                                        />
                                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                          {addon.name}
                                        </span>
                                      </span>
                                      <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums shrink-0">
                                        {formatRupiah(addon.price)}/{addon.unit}
                                      </span>
                                    </label>
                                    {activeAddon && (
                                      <div className="mt-1.5 flex items-center justify-between gap-2 pl-5">
                                        <span className="text-[11px] text-slate-500">Jml ({addon.unit})</span>
                                        <input
                                          type="number"
                                          min={1}
                                          value={activeAddon.qty}
                                          onChange={(e) =>
                                            setEItems((prev) =>
                                              prev.map((row, i) =>
                                                i === idx
                                                  ? updateOrderItemAddonQty(row, addon.id, Number(e.target.value || 1))
                                                  : row
                                              )
                                            )
                                          }
                                          className="w-20 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-right font-mono text-xs tabular-nums"
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Status Pesanan
                  </label>
                  <select
                    value={eOrderStatus}
                    onChange={(e) => setEOrderStatus(e.target.value as OrderStatus)}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold"
                  >
                    <option value="PROGRES">Dalam Progres</option>
                    <option value="DIBATALKAN">Dibatalkan</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Progres (Tampil di Cek Pesanan)
                  </label>
                  <input
                    type="text"
                    value={eStatusNote}
                    onChange={(e) => setEStatusNote(e.target.value)}
                    placeholder="Mis. Sedang proses cetak..."
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Pesanan
                  </label>
                  <textarea
                    rows={2}
                    value={eNotes}
                    onChange={(e) => setENotes(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={buildWaMeUrl(
                      editModalOrder.customerWa,
                      `Assalamu'alaikum ${formatRecipientDisplay(editModalOrder.customerName, editModalOrder.customerGender)}, terkait pesanan ${editModalOrder.orderCode}: ${eStatusNote || 'sedang dalam proses pengerjaan.'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Chat WA</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setEditModalOrder(null)}
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
