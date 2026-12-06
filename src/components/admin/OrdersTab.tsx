import React, { useDeferredValue, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  MessageCircle,
  Plus,
  Search,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AuthSession,
  DiscountType,
  Gender,
  Invoice,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
} from '../../types';
import {
  ALL_ORDER_STATUSES,
  buildWaMeUrl,
  computeOrderItemPricing,
  computeOrderPricing,
  formatDateTimeId,
  formatDiscountLabel,
  formatGenderLabel,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  getNextOrderStatus,
  getOrderProgressPercent,
  getOrderStatusMeta,
  getPaymentStatusMeta,
  ORDER_STATUS_PIPELINE,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../../utils/formatters';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';
import { SearchableSelect } from '../common/SearchableSelect';
import { PercentBar } from '../common/LoadingEffects';

interface OrdersTabProps {
  orders: Order[];
  products: Product[];
  invoices: Invoice[];
  session: AuthSession;
  onRefresh: () => void;
  onOpenInvoice: (invoice: Invoice) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

function getSapaan(gender?: Gender): string {
  if (gender === 'LAKI_LAKI') return 'Bapak';
  if (gender === 'PEREMPUAN') return 'Ibu';
  return 'Bapak/Ibu';
}

export const OrdersTab: React.FC<OrdersTabProps> = ({
  orders,
  products,
  invoices,
  session,
  onRefresh,
  onOpenInvoice,
  onNotify,
  onRunBackground,
}) => {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest'>('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  // Modal Catat Pesanan Manual
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [cName, setCName] = useState('');
  const [cGender, setCGender] = useState<Gender>('');
  const [cWa, setCWa] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cDiscountType, setCDiscountType] = useState<DiscountType>('NONE');
  const [cDiscountValue, setCDiscountValue] = useState(0);
  const [cPaymentStatus, setCPaymentStatus] = useState<PaymentStatus>('DP');
  const [cDpAmount, setCDpAmount] = useState(0);
  const [cOrderStatus, setCOrderStatus] = useState<OrderStatus>('MENUNGGU_KONFIRMASI');
  const [cItems, setCItems] = useState<OrderItem[]>([]);

  // Modal Perbarui Pembayaran (Belum Bayar -> DP -> Lunas -> terbit nota versi baru)
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(null);
  const [pStatus, setPStatus] = useState<PaymentStatus>('LUNAS');
  const [pAmount, setPAmount] = useState(0);
  const [pNote, setPNote] = useState('');

  // Modal Pembaruan Tahap Pengerjaan (Upgrade 8 Tahap + Catatan + WA + Riwayat)
  const [statusModalOrder, setStatusModalOrder] = useState<Order | null>(null);
  const [sNextStatus, setSNextStatus] = useState<OrderStatus>('KONFIRMASI_DESAIN');
  const [sNote, setSNote] = useState('');
  const [sNotifyWa, setSNotifyWa] = useState(true);

  // Modal Atur Diskon (%) & Potongan Harga (Rp) Pesanan Eksisting (Per Item & Total)
  const [discountModalOrder, setDiscountModalOrder] = useState<Order | null>(null);
  const [dItems, setDItems] = useState<OrderItem[]>([]);
  const [dOrderType, setDOrderType] = useState<DiscountType>('NONE');
  const [dOrderValue, setDOrderValue] = useState(0);
  const [dIssueInvoice, setDIssueInvoice] = useState(true);
  const [dNote, setDNote] = useState('');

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

  const filteredOrders = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (paymentFilter !== 'ALL' && o.paymentStatus !== paymentFilter) return false;
      if (statusFilter !== 'ALL' && o.orderStatus !== statusFilter) return false;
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
  }, [orders, deferredSearch, paymentFilter, statusFilter, sortBy]);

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
    setCDiscountType('NONE');
    setCDiscountValue(0);
    setCPaymentStatus('DP');
    setCDpAmount(0);
    setCOrderStatus('MENUNGGU_KONFIRMASI');
    setCItems(
      first
        ? [
            computeOrderItemPricing({
              productId: first.id,
              productName: first.name,
              sizeSpec: firstVar?.label || 'Standar',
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

  const cPricing = useMemo(
    () => computeOrderPricing(cItems, cDiscountType, cDiscountValue),
    [cItems, cDiscountType, cDiscountValue]
  );
  const cGrandTotal = cPricing.grandTotal;

  const dPricing = useMemo(
    () => computeOrderPricing(dItems, dOrderType, dOrderValue),
    [dItems, dOrderType, dOrderValue]
  );

  const openDiscountModal = (order: Order) => {
    const calc = computeOrderPricing(order.items, order.discountType, order.discountValue, order.discount);
    setDiscountModalOrder(order);
    setDItems(calc.items.map((it) => ({ ...it })));
    setDOrderType(calc.discountType);
    setDOrderValue(calc.discountValue);
    setDIssueInvoice(true);
    setDNote('Penyesuaian diskon / potongan harga pesanan.');
  };

  const handleDiscountModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountModalOrder) return;
    const target = discountModalOrder;
    const calc = computeOrderPricing(dItems, dOrderType, dOrderValue);
    const shouldIssue = dIssueInvoice;
    const invNote = dNote.trim() || 'Penyesuaian diskon / potongan harga pesanan.';

    setDiscountModalOrder(null);
    void onRunBackground({
      label: `Menyimpan diskon & potongan ${target.orderCode}...`,
      doneLabel: shouldIssue
        ? `Diskon ${target.orderCode} tersimpan & Nota versi baru diterbitkan`
        : `Diskon & potongan ${target.orderCode} diperbarui`,
      task: () =>
        api.updateOrder(session, {
          id: target.id,
          items: calc.items,
          discountType: calc.discountType,
          discountValue: calc.discountValue,
          discount: calc.discount,
          issueInvoice: shouldIssue,
          invoiceNote: invNote,
        }),
      onSuccess: (res) => {
        onRefresh();
        if (res.invoice) {
          onOpenInvoice(res.invoice);
        }
      },
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleCreateOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) {
      onNotify('Nama pelanggan wajib diisi.', 'error');
      return;
    }
    if (!cGender) {
      onNotify('Jenis kelamin pelanggan wajib dipilih (Laki-laki / Perempuan).', 'error');
      return;
    }
    const waCheck = validateIndonesianMobile(cWa);
    if (!waCheck.valid) {
      onNotify(waCheck.error || 'Nomor WhatsApp pelanggan belum valid.', 'error');
      return;
    }
    if (cItems.length === 0 || cItems.some((it) => !it.productName.trim())) {
      onNotify('Minimal satu jenis produk harus terisi lengkap.', 'error');
      return;
    }

    const pricing = computeOrderPricing(cItems, cDiscountType, cDiscountValue);
    const payload = {
      customerName: cName.trim(),
      customerGender: cGender,
      customerWa: waCheck.normalized,
      customerAddress: cAddress.trim(),
      items: pricing.items,
      discountType: pricing.discountType,
      discountValue: pricing.discountValue,
      discount: pricing.discount,
      paymentStatus: cPaymentStatus,
      dpAmount: cPaymentStatus === 'DP' ? Math.min(pricing.grandTotal, Math.max(0, Number(cDpAmount || 0))) : 0,
      orderStatus: cOrderStatus,
      notes: cNotes.trim(),
    };

    setShowCreateModal(false);
    void onRunBackground({
      label: `Menyimpan pesanan ${payload.customerName}...`,
      doneLabel: `Pesanan ${payload.customerName} berhasil dicatat & Nota V1 diterbitkan`,
      task: () => api.createAdminOrder(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const openPaymentModal = (order: Order) => {
    setPaymentModalOrder(order);
    if (order.paymentStatus === 'BELUM_BAYAR') {
      setPStatus('DP');
      setPAmount(Math.round(order.grandTotal * 0.5));
      setPNote('Pembayaran uang muka (DP) 50% diterima.');
    } else if (order.paymentStatus === 'DP') {
      setPStatus('LUNAS');
      setPAmount(order.grandTotal);
      setPNote('Pelunasan sisa tagihan diterima. Nota Lunas diterbitkan.');
    } else {
      setPStatus('LUNAS');
      setPAmount(order.grandTotal);
      setPNote('Penerbitan ulang nota lunas.');
    }
  };

  const handleUpdatePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalOrder) return;
    const targetOrder = paymentModalOrder;
    const nextStatus = pStatus;
    const nextPaid = nextStatus === 'LUNAS' ? targetOrder.grandTotal : nextStatus === 'DP' ? pAmount : 0;
    const nextNote = pNote;

    setPaymentModalOrder(null);
    void onRunBackground({
      label: `Memperbarui pembayaran ${targetOrder.orderCode}...`,
      doneLabel: `Pembayaran ${targetOrder.orderCode} diperbarui (${getPaymentStatusMeta(nextStatus).shortLabel})`,
      task: () =>
        api.updateOrderPayment(session, {
          orderId: targetOrder.id,
          paymentStatus: nextStatus,
          paidAmount: nextPaid,
          note: nextNote,
        }),
      onSuccess: (res) => {
        onRefresh();
        onOpenInvoice(res.invoice);
      },
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const openStatusModal = (order: Order, preselectedStatus?: OrderStatus) => {
    setStatusModalOrder(order);
    setSNextStatus(preselectedStatus || getNextOrderStatus(order.orderStatus) || order.orderStatus);
    setSNote(order.statusNote || '');
    setSNotifyWa(true);
  };

  const handleStatusModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalOrder) return;
    const target = statusModalOrder;
    const nextSt = sNextStatus;
    const nextNote = sNote.trim();
    const shouldNotify = sNotifyWa;

    setStatusModalOrder(null);
    void onRunBackground({
      label: `Memperbarui tahap ${target.orderCode}...`,
      doneLabel: `Tahap ${target.orderCode} diperbarui ke ${getOrderStatusMeta(nextSt).label}`,
      task: () =>
        api.updateOrder(session, {
          id: target.id,
          orderStatus: nextSt,
          statusNote: nextNote,
          notifyWa: shouldNotify,
        }),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleQuickNextStage = (order: Order) => {
    const nextSt = getNextOrderStatus(order.orderStatus);
    if (!nextSt) return;
    void onRunBackground({
      label: `Melanjutkan ${order.orderCode} ke ${getOrderStatusMeta(nextSt).shortLabel}...`,
      doneLabel: `${order.orderCode} masuk tahap ${getOrderStatusMeta(nextSt).label}`,
      task: () =>
        api.updateOrder(session, {
          id: order.id,
          orderStatus: nextSt,
          statusNote: `Dilanjutkan ke tahap ${getOrderStatusMeta(nextSt).label}`,
          notifyWa: true,
        }),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleDeleteOrder = (order: Order) => {
    void onRunBackground({
      label: `Menghapus pesanan ${order.orderCode}...`,
      doneLabel: `Pesanan ${order.orderCode} dihapus (rekaman tetap tersimpan di Riwayat Aktivitas)`,
      task: () => api.deleteOrder(session, order.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const buildStatusWaText = (order: Order, nextStatus: OrderStatus, note: string) => {
    const sapaan = getSapaan(order.customerGender);
    const meta = getOrderStatusMeta(nextStatus);
    return [
      `Assalamu'alaikum ${sapaan} ${order.customerName},`,
      `Pembaruan pesanan *${order.orderCode}* di Tarbiyah Printing:`,
      `Tahap terkini: *${meta.label}*`,
      note ? `Catatan: ${note}` : '',
      order.remainingAmount > 0 ? `Sisa pembayaran: ${formatRupiah(order.remainingAmount)}` : 'Status pembayaran: LUNAS',
      `Terima kasih telah mempercayakan pesanan Anda kepada kami.`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  return (
    <div className="space-y-5">
      {/* Kepala Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Daftar &amp; Kontrol Pesanan</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pantau pesanan mandiri dan pesanan WhatsApp, perbarui 8 tahap pengerjaan, dan terbitkan nota DP hingga Lunas.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Catat Pesanan Manual</span>
        </button>
      </div>

      {/* Bilah Pencarian & Saringan */}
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
              placeholder="Cari kode pesanan, nama, nomor WA, produk..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | OrderStatus);
                setPage(1);
              }}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Semua Tahap Pengerjaan</option>
              {ALL_ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {getOrderStatusMeta(st).label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'highest')}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="newest">Terbaru Masuk</option>
              <option value="oldest">Terlama Masuk</option>
              <option value="highest">Nominal Terbesar</option>
            </select>
          </div>
        </div>

        {/* Saringan Pembayaran */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'ALL', label: 'Semua Pembayaran' },
              { id: 'BELUM_BAYAR', label: 'Belum Bayar' },
              { id: 'DP', label: 'DP (Uang Muka)' },
              { id: 'LUNAS', label: 'Lunas' },
            ] as const
          ).map((tab) => {
            const active = paymentFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPaymentFilter(tab.id);
                  setPage(1);
                }}
                className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              Pesanan mandiri pelanggan maupun catatan manual akan tampil di sini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedOrders.map((order) => {
              const payMeta = getPaymentStatusMeta(order.paymentStatus);
              const stMeta = getOrderStatusMeta(order.orderStatus);
              const pct = getOrderProgressPercent(order.orderStatus);
              const nextStage = getNextOrderStatus(order.orderStatus);
              const orderInvs = invoicesByOrderMap.get(order.id) || [];
              const latestInv = orderInvs[0];

              return (
                <div key={order.id} className="py-5 first:pt-1 last:pb-2 space-y-3.5">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                          {order.orderCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.source === 'WEB' ? 'Pesanan Mandiri' : 'Dicatat Admin'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTimeId(order.createdAt)}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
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
                            `Assalamu'alaikum ${getSapaan(order.customerGender)} ${order.customerName}, terkait pesanan ${order.orderCode} di Tarbiyah Printing:`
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
                            <span className="truncate max-w-xs">{order.customerAddress}</span>
                          </>
                        )}
                      </div>

                      <div className="pt-1 space-y-1">
                        {order.items.map((it, idx) => {
                          const itemDiscText = formatDiscountLabel(it.discountType, it.discountValue, it.discountAmount);
                          return (
                            <div key={idx} className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-2">
                              <span className="font-semibold">{it.productName}</span>
                              <span className="text-slate-500 dark:text-slate-400">({it.sizeSpec})</span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatNumber(it.qty)} {it.unit} × {formatRupiah(it.unitPrice)}
                              </span>
                              {itemDiscText && (
                                <span className="font-mono text-[11px] font-bold text-[#D91B24] dark:text-rose-400">
                                  ({itemDiscText})
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {order.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Catatan Pesanan: {order.notes}
                        </p>
                      )}
                      {order.statusNote && (
                        <p className="text-xs text-[#1E2D7D] dark:text-blue-300 font-medium">
                          Progres Terkini: {order.statusNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
                      <div className="lg:text-right space-y-0.5">
                        {(() => {
                          const orderCalc = computeOrderPricing(order.items, order.discountType, order.discountValue, order.discount);
                          const orderDiscLabel = formatDiscountLabel(orderCalc.discountType, orderCalc.discountValue, orderCalc.discount);
                          return (
                            <>
                              {orderCalc.totalSavings > 0 && (
                                <p className="font-mono text-[11px] text-slate-400 line-through tabular-nums">
                                  {formatRupiah(orderCalc.grossTotal)}
                                </p>
                              )}
                              <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {formatRupiah(order.grandTotal)}
                              </p>
                              {orderCalc.totalSavings > 0 && (
                                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {orderDiscLabel
                                    ? orderCalc.itemDiscountTotal > 0
                                      ? `Total Hemat ${formatRupiah(orderCalc.totalSavings)} (Item + ${orderDiscLabel})`
                                      : orderDiscLabel
                                    : `Diskon Item -${formatRupiah(orderCalc.itemDiscountTotal)}`}
                                </p>
                              )}
                            </>
                          );
                        })()}
                        <div className="flex flex-wrap lg:justify-end items-center gap-2 text-xs tabular-nums">
                          <span className={`font-bold ${payMeta.textClass}`}>{payMeta.label}</span>
                          {order.paymentStatus === 'DP' && (
                            <span className="text-slate-500 dark:text-slate-400">
                              · Masuk {formatRupiah(order.paidAmount)} · Sisa {formatRupiah(order.remainingAmount)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {nextStage && (
                          <button
                            type="button"
                            onClick={() => handleQuickNextStage(order)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                            title={`Lanjutkan cepat ke tahap ${getOrderStatusMeta(nextStage).label}`}
                          >
                            <span>Lanjut: {getOrderStatusMeta(nextStage).shortLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openStatusModal(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <ClipboardList className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-300" />
                          <span>Atur Tahap</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openDiscountModal(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/40 px-3 text-xs font-bold text-[#D91B24] dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors whitespace-nowrap cursor-pointer"
                          title="Atur Diskon (%) atau Potongan Harga (Rp) per item maupun total"
                        >
                          <Tag className="h-3.5 w-3.5" />
                          <span>Diskon</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openPaymentModal(order)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3 text-xs font-bold text-white hover:bg-[#15205B] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          <span>{order.paymentStatus === 'LUNAS' ? 'Bayar' : 'Ubah DP / Lunas'}</span>
                        </button>

                        {latestInv && (
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(latestInv)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#D91B24]" />
                            <span>Nota ({orderInvs.length})</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(order)}
                          aria-label={`Hapus pesanan ${order.orderCode}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] hover:border-rose-200 dark:hover:border-rose-800 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Bilah Kemajuan 7 Tahap Mini */}
                  {order.orderStatus !== 'DIBATALKAN' && (
                    <div className="pt-1">
                      <PercentBar
                        percent={pct}
                        tone={order.orderStatus === 'SELESAI' ? 'emerald' : 'brand'}
                        compact
                      />
                    </div>
                  )}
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

      {/* MODAL CATAT PESANAN MANUAL */}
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
              initial={{ opacity: 0, y: 26, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-3xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl my-4 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    Catat Pesanan Manual (WhatsApp / Datang Langsung)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pesanan otomatis masuk antrean, memperbarui daftar Pelanggan, mengirim pemberitahuan WA, dan menerbitkan Nota V1.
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nomor WhatsApp Pelanggan (628...) *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={cWa}
                      onChange={(e) => setCWa(sanitizeWaInput(e.target.value, false))}
                      placeholder="081234567890 atau 6281234567890"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Alamat / Pengiriman
                    </label>
                    <input
                      type="text"
                      value={cAddress}
                      onChange={(e) => setCAddress(e.target.value)}
                      placeholder="Makassar / alamat lengkap"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <MessageCircle className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>
                    Berkas desain diterima dan dikonfirmasi langsung melalui chat WhatsApp pelanggan (tidak perlu diunggah ke aplikasi).
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Rincian Barang Pesanan</span>
                    <button
                      type="button"
                      onClick={() => {
                        const fallback = products[0];
                        const v = fallback?.variants[0];
                        setCItems((prev) => [
                          ...prev,
                          {
                            productId: fallback?.id || '',
                            productName: fallback?.name || 'Produk Custom',
                            sizeSpec: v?.label || 'Standar',
                            qty: 1,
                            unit: fallback?.unit || 'pcs',
                            unitPrice: v?.price ?? fallback?.basePrice ?? 0,
                            subtotal: v?.price ?? fallback?.basePrice ?? 0,
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Baris
                    </button>
                  </div>

                  {cItems.map((it, idx) => {
                    const rowCalc = computeOrderItemPricing(it);
                    const rowDiscLabel = formatDiscountLabel(
                      rowCalc.discountType,
                      rowCalc.discountValue,
                      rowCalc.discountAmount
                    );
                    const gross = rowCalc.grossSubtotal ?? rowCalc.qty * rowCalc.unitPrice;
                    return (
                      <div key={idx} className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-3 border border-slate-200/70 dark:border-slate-700/60">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                                        sizeSpec: v?.label || 'Standar',
                                        unit: prod.unit,
                                        unitPrice: v?.price ?? prod.basePrice,
                                      })
                                    : row
                                )
                              );
                            }}
                            placeholder="Pilih dari katalog produk..."
                          />
                          <input
                            type="text"
                            value={it.sizeSpec}
                            onChange={(e) =>
                              setCItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, sizeSpec: e.target.value } : row))
                              )
                            }
                            placeholder="Ukuran / Bahan"
                            className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                          />
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-12 gap-2.5 items-center">
                          <div className="col-span-1 sm:col-span-3">
                            <label className="text-[11px] text-slate-500">Jumlah</label>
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
                            <label className="text-[11px] text-slate-500">Harga Satuan (Rp)</label>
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
                          <div className="col-span-1 sm:col-span-4 text-right">
                            <p className="text-[11px] text-slate-500">Subtotal Item</p>
                            {rowCalc.discountAmount && rowCalc.discountAmount > 0 ? (
                              <div className="leading-tight">
                                <p className="font-mono text-[11px] text-slate-400 line-through tabular-nums">
                                  {formatRupiah(gross)}
                                </p>
                                <p className="font-mono text-sm font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                  {formatRupiah(rowCalc.subtotal)}
                                </p>
                              </div>
                            ) : (
                              <p className="font-mono text-sm font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                {formatRupiah(rowCalc.subtotal)}
                              </p>
                            )}
                          </div>
                          {cItems.length > 1 && (
                            <div className="sm:col-span-1 text-right">
                              <button
                                type="button"
                                onClick={() => setCItems((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Diskon (%) / Potongan Harga (Rp) Per Item */}
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <div className="sm:col-span-5">
                            <select
                              value={it.discountType || 'NONE'}
                              onChange={(e) => {
                                const nextType = e.target.value as DiscountType;
                                setCItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          discountType: nextType,
                                          discountValue: nextType === 'NONE' ? 0 : nextType === 'PERCENT' ? Math.min(100, row.discountValue || 10) : Math.min(gross, row.discountValue || 0),
                                        }
                                      : row
                                  )
                                );
                              }}
                              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              <option value="NONE">Tanpa Diskon Item</option>
                              <option value="PERCENT">Diskon Item (1–100%)</option>
                              <option value="AMOUNT">Potongan Harga Item (Rp)</option>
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
                                  setCItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, discountValue: clamped } : row))
                                  );
                                }}
                                placeholder={it.discountType === 'PERCENT' ? '1 - 100' : `Maks. ${gross}`}
                                className="w-full h-9 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 pl-2.5 pr-9 font-mono text-xs font-bold tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                                {it.discountType === 'PERCENT' ? '%' : 'Rp'}
                              </span>
                            </div>
                          )}
                          <div className="sm:col-span-3 sm:text-right text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {rowDiscLabel
                              ? rowDiscLabel
                              : it.discountType === 'AMOUNT'
                                ? `Maks. ${formatRupiah(gross)}`
                                : ''}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Diskon (%) / Potongan Harga (Rp) Total Keseluruhan */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-[#D91B24]" />
                      <span>Diskon / Potongan Total Keseluruhan (Opsional)</span>
                    </span>
                    {cPricing.discount > 0 && (
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatDiscountLabel(cPricing.discountType, cPricing.discountValue, cPricing.discount)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-5">
                      <select
                        value={cDiscountType}
                        onChange={(e) => {
                          const next = e.target.value as DiscountType;
                          setCDiscountType(next);
                          if (next === 'NONE') setCDiscountValue(0);
                          else if (next === 'PERCENT') setCDiscountValue((prev) => Math.min(100, Math.max(1, prev || 10)));
                          else setCDiscountValue((prev) => Math.min(cPricing.subtotal, Math.max(0, prev)));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold"
                      >
                        <option value="NONE">Tanpa Diskon / Potongan Total</option>
                        <option value="PERCENT">Diskon Total (1–100%)</option>
                        <option value="AMOUNT">Potongan Harga Total (Rp)</option>
                      </select>
                    </div>
                    {cDiscountType !== 'NONE' && (
                      <div className="sm:col-span-4 relative">
                        <input
                          type="number"
                          min={cDiscountType === 'PERCENT' ? 1 : 0}
                          max={cDiscountType === 'PERCENT' ? 100 : cPricing.subtotal}
                          step={cDiscountType === 'PERCENT' ? 1 : 1000}
                          value={cDiscountValue}
                          onChange={(e) => {
                            const raw = Number(e.target.value || 0);
                            setCDiscountValue(
                              cDiscountType === 'PERCENT'
                                ? Math.min(100, Math.max(0, raw))
                                : Math.min(cPricing.subtotal, Math.max(0, Math.round(raw)))
                            );
                          }}
                          className="w-full h-10 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 pl-3 pr-10 font-mono text-sm font-bold tabular-nums"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          {cDiscountType === 'PERCENT' ? '%' : 'Rp'}
                        </span>
                      </div>
                    )}
                    <div className="sm:col-span-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {cDiscountType === 'PERCENT'
                        ? 'Isi angka 1% s/d 100%.'
                        : cDiscountType === 'AMOUNT'
                          ? `Maks. ${formatRupiah(cPricing.subtotal)}`
                          : 'Bisa digabung dengan diskon per item.'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Status Bayar
                    </label>
                    <select
                      value={cPaymentStatus}
                      onChange={(e) => setCPaymentStatus(e.target.value as PaymentStatus)}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold"
                    >
                      <option value="BELUM_BAYAR">Belum Bayar</option>
                      <option value="DP">DP (Uang Muka)</option>
                      <option value="LUNAS">Lunas</option>
                    </select>
                  </div>
                  {cPaymentStatus === 'DP' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Nominal DP (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={cGrandTotal}
                        value={cDpAmount}
                        onChange={(e) => setCDpAmount(Math.min(cGrandTotal, Math.max(0, Number(e.target.value || 0))))}
                        className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tahap Pengerjaan
                    </label>
                    <select
                      value={cOrderStatus}
                      onChange={(e) => setCOrderStatus(e.target.value as OrderStatus)}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold"
                    >
                      {ALL_ORDER_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {getOrderStatusMeta(st).label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Pesanan
                  </label>
                  <textarea
                    rows={2}
                    value={cNotes}
                    onChange={(e) => setCNotes(e.target.value)}
                    placeholder="Keterangan tambahan, tenggat waktu, penyelesaian akhir..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="space-y-0.5 tabular-nums">
                    {cPricing.totalSavings > 0 && (
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Harga Awal: <span className="line-through font-mono">{formatRupiah(cPricing.grossTotal)}</span></span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          Hemat {formatRupiah(cPricing.totalSavings)}
                        </span>
                      </div>
                    )}
                    <p className="text-xs text-slate-500">Total Tagihan Akhir</p>
                    <p className="font-mono text-xl font-extrabold text-[#D91B24] tabular-nums">
                      {formatRupiah(cGrandTotal)}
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
                      <span>Simpan &amp; Terbitkan Nota</span>
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL PEMBARUAN TAHAP PENGERJAAN (8 TAHAP + RIWAYAT + WA) */}
      <AnimatePresence>
        {statusModalOrder && (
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
              className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl my-4 space-y-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Perbarui Tahap Pengerjaan Pesanan
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {statusModalOrder.orderCode} · {statusModalOrder.customerName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusModalOrder(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleStatusModalSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {ORDER_STATUS_PIPELINE.map((stage, idx) => {
                    const active = sNextStatus === stage.status;
                    return (
                      <button
                        key={stage.status}
                        type="button"
                        onClick={() => setSNextStatus(stage.status)}
                        className={`rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1E2D7D] bg-[#1E2D7D] text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-700 dark:text-slate-200 hover:border-[#1E2D7D]/40'
                        }`}
                      >
                        <p className={`text-[10px] font-mono font-bold ${active ? 'text-blue-200' : 'text-slate-400'}`}>
                          Tahap {idx + 1} · {stage.percent}%
                        </p>
                        <p className="text-xs font-extrabold mt-0.5">{stage.label}</p>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSNextStatus('DIBATALKAN')}
                    className={`rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                      sNextStatus === 'DIBATALKAN'
                        ? 'border-[#D91B24] bg-[#D91B24] text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-rose-50/40 dark:bg-rose-950/20 text-[#D91B24] dark:text-rose-300'
                    }`}
                  >
                    <p className="text-[10px] font-mono font-bold opacity-80">Khusus</p>
                    <p className="text-xs font-extrabold mt-0.5">Dibatalkan</p>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Tahap (Tampil ke Pelanggan di Cek Pesanan)
                  </label>
                  <input
                    type="text"
                    value={sNote}
                    onChange={(e) => setSNote(e.target.value)}
                    placeholder="Mis. Desain sudah final, perkiraan selesai besok sore jam 16.00..."
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sNotifyWa}
                    onChange={(e) => setSNotifyWa(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#1E2D7D]"
                  />
                  <span>Kirim kabar pembaruan tahap otomatis ke WhatsApp pelanggan (jika layanan WA aktif)</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={buildWaMeUrl(
                      statusModalOrder.customerWa,
                      buildStatusWaText(statusModalOrder, sNextStatus, sNote)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Kabari WA Manual</span>
                  </a>
                  <button
                    type="submit"
                    className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-5 text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Simpan Tahap Pengerjaan</span>
                  </button>
                </div>
              </form>

              {statusModalOrder.statusHistory && statusModalOrder.statusHistory.length > 0 && (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2">
                  <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                    Riwayat Pergerakan Tahap ({statusModalOrder.statusHistory.length})
                  </p>
                  <ol className="max-h-40 overflow-y-auto space-y-2 border-l-2 border-slate-200 dark:border-slate-700 pl-3 text-xs">
                    {[...statusModalOrder.statusHistory].reverse().map((h, i) => (
                      <li key={i}>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {getOrderStatusMeta(h.status).label}
                        </span>
                        <span className="text-slate-400"> · {h.by} · {formatDateTimeId(h.at)}</span>
                        {h.note && <p className="text-slate-500 dark:text-slate-400">{h.note}</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL PERBARUI PEMBAYARAN (DP -> LUNAS TERBIT NOTA BARU) */}
      <AnimatePresence>
        {paymentModalOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Perbarui Status Pembayaran
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {paymentModalOrder.orderCode} · {paymentModalOrder.customerName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentModalOrder(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Tagihan</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatRupiah(paymentModalOrder.grandTotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sudah Dibayar Saat Ini</span>
                  <span className="font-mono font-semibold text-emerald-600 tabular-nums">
                    {formatRupiah(paymentModalOrder.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sisa Tagihan</span>
                  <span className="font-mono font-bold text-[#D91B24] tabular-nums">
                    {formatRupiah(paymentModalOrder.remainingAmount)}
                  </span>
                </div>
              </div>

              <form onSubmit={handleUpdatePaymentSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Status Pembayaran Baru
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'BELUM_BAYAR', label: 'Belum Bayar' },
                        { id: 'DP', label: 'DP' },
                        { id: 'LUNAS', label: 'Lunas' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setPStatus(opt.id);
                          if (opt.id === 'LUNAS') setPAmount(paymentModalOrder.grandTotal);
                          if (opt.id === 'BELUM_BAYAR') setPAmount(0);
                        }}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          pStatus === opt.id
                            ? 'bg-[#1E2D7D] border-[#1E2D7D] text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {pStatus === 'DP' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Total Nominal DP yang Sudah Masuk (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={paymentModalOrder.grandTotal}
                      value={pAmount}
                      onChange={(e) => setPAmount(Math.max(0, Number(e.target.value || 0)))}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm font-bold tabular-nums"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Penerbitan Nota Baru
                  </label>
                  <input
                    type="text"
                    value={pNote}
                    onChange={(e) => setPNote(e.target.value)}
                    placeholder="Contoh: Pelunasan transfer BSI..."
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Nota versi baru akan diterbitkan otomatis dan tetap terhubung dengan pesanan ini agar riwayat DP hingga Lunas tercatat rapi.
                  </p>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPaymentModalOrder(null)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D91B24] text-sm font-bold text-white hover:bg-[#B5151D] cursor-pointer"
                  >
                    <span>Simpan &amp; Terbitkan Nota</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL ATUR DISKON (%) & POTONGAN HARGA (RP) — PER ITEM & TOTAL PESANAN */}
      <AnimatePresence>
        {discountModalOrder && (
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
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    <Tag className="h-4 w-4 text-[#D91B24]" />
                    <span>Atur Diskon (%) &amp; Potongan Harga (Rp)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {discountModalOrder.orderCode} · {discountModalOrder.customerName} — dapat diterapkan per item maupun secara total.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDiscountModalOrder(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleDiscountModalSubmit} className="space-y-4">
                {/* Daftar Item + Diskon/Potongan Per Item */}
                <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
                  <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                    1. Diskon / Potongan Per Item ({dItems.length} item)
                  </p>
                  {dItems.map((it, idx) => {
                    const rowCalc = computeOrderItemPricing(it);
                    const gross = rowCalc.grossSubtotal ?? rowCalc.qty * rowCalc.unitPrice;
                    const rowDisc = formatDiscountLabel(rowCalc.discountType, rowCalc.discountValue, rowCalc.discountAmount);
                    return (
                      <div
                        key={`${it.productId}-${idx}`}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {it.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {it.sizeSpec || '-'} · {formatNumber(it.qty)} {it.unit} × {formatRupiah(it.unitPrice)} = {formatRupiah(gross)}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            {rowCalc.discountAmount && rowCalc.discountAmount > 0 ? (
                              <>
                                <p className="font-mono text-[11px] text-slate-400 line-through">{formatRupiah(gross)}</p>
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
                                setDItems((prev) =>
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
                                  setDItems((prev) =>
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

                {/* Diskon / Potongan Total Keseluruhan */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      2. Diskon / Potongan Total Keseluruhan
                    </p>
                    {dPricing.discount > 0 && (
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatDiscountLabel(dPricing.discountType, dPricing.discountValue, dPricing.discount)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-5">
                      <select
                        value={dOrderType}
                        onChange={(e) => {
                          const next = e.target.value as DiscountType;
                          setDOrderType(next);
                          if (next === 'NONE') setDOrderValue(0);
                          else if (next === 'PERCENT') setDOrderValue((prev) => Math.min(100, Math.max(1, prev || 10)));
                          else setDOrderValue((prev) => Math.min(dPricing.subtotal, Math.max(0, prev)));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold"
                      >
                        <option value="NONE">Tanpa Diskon Total</option>
                        <option value="PERCENT">Diskon Total (1–100%)</option>
                        <option value="AMOUNT">Potongan Harga Total (Rp)</option>
                      </select>
                    </div>
                    {dOrderType !== 'NONE' && (
                      <div className="sm:col-span-4 relative">
                        <input
                          type="number"
                          min={dOrderType === 'PERCENT' ? 1 : 0}
                          max={dOrderType === 'PERCENT' ? 100 : dPricing.subtotal}
                          step={dOrderType === 'PERCENT' ? 1 : 1000}
                          value={dOrderValue}
                          onChange={(e) => {
                            const raw = Number(e.target.value || 0);
                            setDOrderValue(
                              dOrderType === 'PERCENT'
                                ? Math.min(100, Math.max(0, raw))
                                : Math.min(dPricing.subtotal, Math.max(0, Math.round(raw)))
                            );
                          }}
                          className="w-full h-10 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 pl-3 pr-10 font-mono text-sm font-bold tabular-nums"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          {dOrderType === 'PERCENT' ? '%' : 'Rp'}
                        </span>
                      </div>
                    )}
                    <div className="sm:col-span-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {dOrderType === 'PERCENT'
                        ? 'Rentang 1% – 100%'
                        : dOrderType === 'AMOUNT'
                          ? `Maks. ${formatRupiah(dPricing.subtotal)}`
                          : 'Subtotal: ' + formatRupiah(dPricing.subtotal)}
                    </div>
                  </div>
                </div>

                {/* Ringkasan Kalkulasi */}
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs space-y-1.5 tabular-nums">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Harga Awal ({formatNumber(dPricing.totalQty)} item)</span>
                    <span className="font-mono font-semibold">{formatRupiah(dPricing.grossTotal)}</span>
                  </div>
                  {dPricing.itemDiscountTotal > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Total Diskon / Potongan Item</span>
                      <span className="font-mono font-bold">-{formatRupiah(dPricing.itemDiscountTotal)}</span>
                    </div>
                  )}
                  {dPricing.discount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>
                        {dPricing.discountType === 'PERCENT'
                          ? `Diskon Total (${dPricing.discountValue}%)`
                          : 'Potongan Harga Total'}
                      </span>
                      <span className="font-mono font-bold">-{formatRupiah(dPricing.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm">
                    <span className="font-extrabold text-[#1E2D7D] dark:text-blue-300">Total Tagihan Baru</span>
                    <span className="font-mono font-extrabold text-[#D91B24]">{formatRupiah(dPricing.grandTotal)}</span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dIssueInvoice}
                      onChange={(e) => setDIssueInvoice(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#1E2D7D]"
                    />
                    <span>Terbitkan Nota versi baru otomatis dengan rincian diskon terbaru</span>
                  </label>
                  {dIssueInvoice && (
                    <input
                      type="text"
                      value={dNote}
                      onChange={(e) => setDNote(e.target.value)}
                      placeholder="Catatan pada Nota versi baru..."
                      className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
                    />
                  )}
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDiscountModalOrder(null)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Simpan Diskon &amp; Harga</span>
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
