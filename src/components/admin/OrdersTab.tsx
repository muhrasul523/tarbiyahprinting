import React, { useDeferredValue, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AuthSession,
  Invoice,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
} from '../../types';
import {
  buildWaMeUrl,
  formatDateTimeId,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  getOrderStatusMeta,
  getPaymentStatusMeta,
  normalizeWa,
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
  onOpenInvoice: (invoice: Invoice) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

const ORDER_STATUSES: OrderStatus[] = [
  'BARU',
  'DESAIN',
  'PRODUKSI',
  'SIAP_AMBIL',
  'SELESAI',
  'DIBATALKAN',
];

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
  const [cWa, setCWa] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cDesignUrl, setCDesignUrl] = useState('');
  const [cDiscount, setCDiscount] = useState(0);
  const [cPaymentStatus, setCPaymentStatus] = useState<PaymentStatus>('DP');
  const [cDpAmount, setCDpAmount] = useState(0);
  const [cOrderStatus, setCOrderStatus] = useState<OrderStatus>('BARU');
  const [cItems, setCItems] = useState<OrderItem[]>([]);

  // Modal Perbarui Pembayaran (Belum Bayar -> DP -> Lunas -> terbit nota versi baru)
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(null);
  const [pStatus, setPStatus] = useState<PaymentStatus>('LUNAS');
  const [pAmount, setPAmount] = useState(0);
  const [pNote, setPNote] = useState('');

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
    setCWa('');
    setCAddress('');
    setCNotes('');
    setCDesignUrl('');
    setCDiscount(0);
    setCPaymentStatus('DP');
    setCDpAmount(0);
    setCOrderStatus('BARU');
    setCItems(
      first
        ? [
            {
              productId: first.id,
              productName: first.name,
              sizeSpec: firstVar?.label || 'Standar',
              qty: Math.max(1, first.minOrder || 1),
              unit: first.unit,
              unitPrice: firstVar?.price ?? first.basePrice,
              subtotal: Math.max(1, first.minOrder || 1) * (firstVar?.price ?? first.basePrice),
            },
          ]
        : [
            {
              productId: '',
              productName: '',
              sizeSpec: '',
              qty: 1,
              unit: 'pcs',
              unitPrice: 0,
              subtotal: 0,
            },
          ]
    );
    setShowCreateModal(true);
  };

  const cSubtotal = useMemo(() => cItems.reduce((s, it) => s + it.qty * it.unitPrice, 0), [cItems]);
  const cGrandTotal = Math.max(0, cSubtotal - Math.max(0, cDiscount));

  const handleCreateOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normWa = normalizeWa(cWa);
    if (!cName.trim() || normWa.length < 10) {
      onNotify('Nama pelanggan dan nomor WhatsApp aktif wajib diisi.', 'error');
      return;
    }
    if (cItems.length === 0 || cItems.some((it) => !it.productName.trim())) {
      onNotify('Minimal satu jenis produk harus terisi lengkap.', 'error');
      return;
    }

    const normalizedItems = cItems.map((it) => ({
      ...it,
      qty: Math.max(1, Number(it.qty || 1)),
      unitPrice: Math.max(0, Number(it.unitPrice || 0)),
      subtotal: Math.max(1, Number(it.qty || 1)) * Math.max(0, Number(it.unitPrice || 0)),
    }));
    const payload = {
      customerName: cName.trim(),
      customerWa: normWa,
      customerAddress: cAddress.trim(),
      items: normalizedItems,
      discount: Math.max(0, Number(cDiscount || 0)),
      paymentStatus: cPaymentStatus,
      dpAmount: cPaymentStatus === 'DP' ? Math.max(0, Number(cDpAmount || 0)) : 0,
      orderStatus: cOrderStatus,
      notes: cNotes.trim(),
      designUrl: cDesignUrl.trim(),
    };

    // Tutup modal segera dan jalankan penyimpanan di latar belakang agar admin bisa langsung lanjut bekerja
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

  const handleStatusChange = (order: Order, nextStatus: OrderStatus) => {
    void onRunBackground({
      label: `Mengubah status ${order.orderCode}...`,
      doneLabel: `Status ${order.orderCode} diubah ke ${getOrderStatusMeta(nextStatus).label}`,
      task: () => api.updateOrder(session, { id: order.id, orderStatus: nextStatus }),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleDeleteOrder = (order: Order) => {
    void onRunBackground({
      label: `Menghapus pesanan ${order.orderCode}...`,
      doneLabel: `Pesanan ${order.orderCode} telah dihapus`,
      task: () => api.deleteOrder(session, order.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  return (
    <div className="space-y-5">
      {/* Kepala Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Daftar &amp; Kontrol Pesanan</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pantau pesanan mandiri pelanggan dan catat pesanan WhatsApp dalam satu antrean rapi.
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

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | OrderStatus);
                setPage(1);
              }}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Semua Tahap Pengerjaan</option>
              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {getOrderStatusMeta(st).label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'highest')}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="newest">Urutkan: Terbaru Masuk</option>
              <option value="oldest">Urutkan: Terlama Masuk</option>
              <option value="highest">Urutkan: Nominal Terbesar</option>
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
              const orderInvs = invoicesByOrderMap.get(order.id) || [];
              const latestInv = orderInvs[0];

              return (
                <div key={order.id} className="py-4 first:pt-1 last:pb-2 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                          {order.orderCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.source === 'WEB' ? 'Pesanan Mandiri' : 'Dicatat Admin'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTimeId(order.createdAt)}</span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {order.customerName}
                      </h3>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <a
                          href={buildWaMeUrl(
                            order.customerWa,
                            `Assalamu'alaikum Bapak/Ibu ${order.customerName}, terkait pesanan ${order.orderCode} di Tarbiyah Printing:`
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

                      <div className="pt-1.5 space-y-1">
                        {order.items.map((it, idx) => (
                          <div key={idx} className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-2">
                            <span className="font-semibold">{it.productName}</span>
                            <span className="text-slate-500 dark:text-slate-400">({it.sizeSpec})</span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatNumber(it.qty)} {it.unit} × {formatRupiah(it.unitPrice)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {order.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                          Catatan: {order.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
                      <div className="lg:text-right space-y-0.5">
                        <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {formatRupiah(order.grandTotal)}
                        </p>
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
                        <select
                          aria-label={`Tahap pengerjaan ${order.orderCode}`}
                          value={order.orderStatus}
                          onChange={(e) => handleStatusChange(order, e.target.value as OrderStatus)}
                          className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {getOrderStatusMeta(st).label}
                            </option>
                          ))}
                        </select>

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
                    Pesanan langsung masuk daftar antrean dan menerbitkan Nota V1 otomatis.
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
                      placeholder="Bapak / Ibu ..."
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nomor WhatsApp Pelanggan *
                    </label>
                    <input
                      type="tel"
                      required
                      value={cWa}
                      onChange={(e) => setCWa(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tautan Desain (Opsional)
                    </label>
                    <input
                      type="url"
                      value={cDesignUrl}
                      onChange={(e) => setCDesignUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                  </div>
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

                  {cItems.map((it, idx) => (
                    <div key={idx} className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-3">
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
                                  ? {
                                      ...row,
                                      productId: prod.id,
                                      productName: prod.name,
                                      sizeSpec: v?.label || 'Standar',
                                      unit: prod.unit,
                                      unitPrice: v?.price ?? prod.basePrice,
                                      subtotal: row.qty * (v?.price ?? prod.basePrice),
                                    }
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
                                prev.map((row, i) =>
                                  i === idx ? { ...row, qty, subtotal: qty * row.unitPrice } : row
                                )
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
                                  i === idx ? { ...row, unitPrice: price, subtotal: row.qty * price } : row
                                )
                              );
                            }}
                            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-sm tabular-nums"
                          />
                        </div>
                        <div className="col-span-1 sm:col-span-4 text-right">
                          <p className="text-[11px] text-slate-500">Subtotal</p>
                          <p className="font-mono text-sm font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                            {formatRupiah(it.qty * it.unitPrice)}
                          </p>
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
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Potongan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cDiscount}
                      onChange={(e) => setCDiscount(Math.max(0, Number(e.target.value || 0)))}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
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
                        onChange={(e) => setCDpAmount(Math.max(0, Number(e.target.value || 0)))}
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
                      {ORDER_STATUSES.map((st) => (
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

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div>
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
    </div>
  );
};
