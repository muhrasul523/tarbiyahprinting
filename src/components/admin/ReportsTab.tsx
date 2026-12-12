import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Filter,
  Layers,
  Package,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { CatalogCategoryItem, Order, Product } from '../../types';
import {
  formatDateId,
  formatMonthLabelId,
  formatNumber,
  formatRupiah,
  getTodayDateInput,
  normalizeOrderStatus,
} from '../../utils/formatters';

interface ReportsTabProps {
  orders: Order[];
  products: Product[];
  categories?: CatalogCategoryItem[];
}

type TrendGranularity = 'daily' | 'weekly' | 'monthly';
type ScopeMode = 'all' | 'category' | 'product';

interface FlattenedLine {
  orderId: string;
  orderDate: Date;
  productId: string;
  productName: string;
  category: string;
  unit: string;
  qty: number;
  netRevenue: number;
  discountGiven: number;
}

interface TrendBucket {
  key: string;
  label: string;
  fullLabel: string;
  revenue: number;
  qty: number;
  orderCount: number;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getStartOfWeekMonday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getOrderEffectiveDate(order: Order): Date {
  const d = new Date(order.updatedAt || order.createdAt || Date.now());
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({ orders, products, categories = [] }) => {
  const [granularity, setGranularity] = useState<TrendGranularity>('monthly');
  const [periodMode, setPeriodMode] = useState<'ALL' | 'MONTH' | 'DATE'>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayDateInput().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateInput());
  const [scopeMode, setScopeMode] = useState<ScopeMode>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [activeBucketKey, setActiveBucketKey] = useState<string>('');

  const { productById, productByName } = useMemo(() => {
    const byId = new Map<string, Product>();
    const byName = new Map<string, Product>();
    products.forEach((p) => {
      byId.set(p.id, p);
      byName.set(p.name.trim().toLowerCase(), p);
    });
    return { productById: byId, productByName: byName };
  }, [products]);

  const allCompletedOrders = useMemo(
    () => orders.filter((o) => normalizeOrderStatus(o.orderStatus) === 'SELESAI'),
    [orders]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(getTodayDateInput().slice(0, 7));
    allCompletedOrders.forEach((o) => {
      const d = getOrderEffectiveDate(o);
      set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allCompletedOrders]);

  const completedOrders = useMemo(() => {
    if (periodMode === 'ALL') return allCompletedOrders;
    return allCompletedOrders.filter((o) => {
      const d = getOrderEffectiveDate(o);
      const dk = toLocalDateKey(d);
      if (periodMode === 'MONTH' && selectedMonth) return dk.slice(0, 7) === selectedMonth;
      if (periodMode === 'DATE' && selectedDate) return dk === selectedDate;
      return true;
    });
  }, [allCompletedOrders, periodMode, selectedMonth, selectedDate]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'MONTH' && selectedMonth) return formatMonthLabelId(selectedMonth);
    if (periodMode === 'DATE' && selectedDate) return formatDateId(selectedDate);
    return 'Keseluruhan';
  }, [periodMode, selectedMonth, selectedDate]);

  const inProgressStats = useMemo(() => {
    const list = orders.filter((o) => normalizeOrderStatus(o.orderStatus) === 'PROGRES');
    return {
      count: list.length,
      value: list.reduce((s, o) => s + (Number(o.grandTotal) || 0), 0),
    };
  }, [orders]);

  // Ratakan setiap item pesanan selesai dan distribusikan diskon total secara proporsional
  const allLines = useMemo<FlattenedLine[]>(() => {
    const lines: FlattenedLine[] = [];
    completedOrders.forEach((ord) => {
      const ordDate = getOrderEffectiveDate(ord);
      const items = ord.items || [];
      const itemsSubtotalSum = items.reduce((s, it) => s + Math.max(0, Number(it.subtotal || 0)), 0);
      const orderLevelDiscount = Math.max(0, Number(ord.discount || 0));

      items.forEach((it) => {
        const matchedProd =
          productById.get(it.productId) ||
          productByName.get(String(it.productName || '').trim().toLowerCase());
        const category = matchedProd?.category || 'Produk Custom / Lainnya';
        const itemSubtotal = Math.max(0, Number(it.subtotal || 0));
        const shareDiscount =
          itemsSubtotalSum > 0 && orderLevelDiscount > 0
            ? Math.round((itemSubtotal / itemsSubtotalSum) * orderLevelDiscount)
            : 0;
        const netRevenue = Math.max(0, itemSubtotal - shareDiscount);
        const itemDiscount = Math.max(0, Number(it.discountAmount || 0)) + shareDiscount;

        lines.push({
          orderId: ord.id,
          orderDate: ordDate,
          productId: matchedProd?.id || it.productId || it.productName,
          productName: it.productName || matchedProd?.name || 'Produk Cetak',
          category,
          unit: it.unit || matchedProd?.unit || 'pcs',
          qty: Math.max(1, Number(it.qty || 1)),
          netRevenue,
          discountGiven: itemDiscount,
        });
      });
    });
    return lines;
  }, [completedOrders, productById, productByName]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    categories.forEach((c) => {
      if (c.name) set.add(c.name);
    });
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    allLines.forEach((l) => set.add(l.category));
    return Array.from(set);
  }, [categories, products, allLines]);

  const productFilterOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; category: string }>();
    products.forEach((p) => map.set(p.id, { id: p.id, name: p.name, category: p.category }));
    allLines.forEach((l) => {
      if (!map.has(l.productId)) {
        map.set(l.productId, { id: l.productId, name: l.productName, category: l.category });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [products, allLines]);

  const activeCategory = selectedCategory || categoryOptions[0] || '';
  const activeProductId = selectedProductId || productFilterOptions[0]?.id || '';

  const filteredLines = useMemo(() => {
    if (scopeMode === 'category' && activeCategory) {
      return allLines.filter((l) => l.category === activeCategory);
    }
    if (scopeMode === 'product' && activeProductId) {
      return allLines.filter((l) => l.productId === activeProductId);
    }
    return allLines;
  }, [allLines, scopeMode, activeCategory, activeProductId]);

  const summary = useMemo(() => {
    const now = new Date();
    const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthKey = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

    const orderIds = new Set<string>();
    let totalRevenue = 0;
    let totalQty = 0;
    let thisMonthRevenue = 0;
    let prevMonthRevenue = 0;
    const thisMonthOrders = new Set<string>();

    if (scopeMode === 'all') {
      completedOrders.forEach((ord) => {
        const d = getOrderEffectiveDate(ord);
        const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const rev = Number(ord.grandTotal || 0);
        totalRevenue += rev;
        totalQty += Number(ord.totalQty || 0);
        orderIds.add(ord.id);
        if (mk === curMonthKey) {
          thisMonthRevenue += rev;
          thisMonthOrders.add(ord.id);
        } else if (mk === prevMonthKey) {
          prevMonthRevenue += rev;
        }
      });
    } else {
      filteredLines.forEach((line) => {
        const mk = `${line.orderDate.getFullYear()}-${String(line.orderDate.getMonth() + 1).padStart(2, '0')}`;
        totalRevenue += line.netRevenue;
        totalQty += line.qty;
        orderIds.add(line.orderId);
        if (mk === curMonthKey) {
          thisMonthRevenue += line.netRevenue;
          thisMonthOrders.add(line.orderId);
        } else if (mk === prevMonthKey) {
          prevMonthRevenue += line.netRevenue;
        }
      });
    }

    const orderCount = orderIds.size;
    const avgOrder = orderCount > 0 ? Math.round(totalRevenue / orderCount) : 0;

    return {
      totalRevenue,
      totalQty,
      orderCount,
      avgOrder,
      thisMonthRevenue,
      prevMonthRevenue,
      thisMonthOrderCount: thisMonthOrders.size,
      curMonthLabel: `${MONTH_SHORT_ID[now.getMonth()]} ${now.getFullYear()}`,
    };
  }, [scopeMode, completedOrders, filteredLines]);

  // Grafik tren harian / pekanan / bulanan
  const trendBuckets = useMemo<TrendBucket[]>(() => {
    const now = new Date();
    const buckets: TrendBucket[] = [];
    const bucketMap = new Map<string, { revenue: number; qty: number; orderIds: Set<string> }>();

    if (granularity === 'daily') {
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = toLocalDateKey(d);
        buckets.push({
          key,
          label: `${d.getDate()}/${d.getMonth() + 1}`,
          fullLabel: `${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`,
          revenue: 0,
          qty: 0,
          orderCount: 0,
        });
        bucketMap.set(key, { revenue: 0, qty: 0, orderIds: new Set() });
      }
    } else if (granularity === 'weekly') {
      const currentMon = getStartOfWeekMonday(now);
      for (let i = 7; i >= 0; i -= 1) {
        const start = new Date(currentMon.getFullYear(), currentMon.getMonth(), currentMon.getDate() - i * 7);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
        const key = toLocalDateKey(start);
        buckets.push({
          key,
          label: `${start.getDate()} ${MONTH_SHORT_ID[start.getMonth()]}`,
          fullLabel: `Pekan ${start.getDate()} ${MONTH_SHORT_ID[start.getMonth()]} – ${end.getDate()} ${MONTH_SHORT_ID[end.getMonth()]} ${end.getFullYear()}`,
          revenue: 0,
          qty: 0,
          orderCount: 0,
        });
        bucketMap.set(key, { revenue: 0, qty: 0, orderIds: new Set() });
      }
    } else {
      for (let i = 11; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({
          key,
          label: `${MONTH_SHORT_ID[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
          fullLabel: `${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`,
          revenue: 0,
          qty: 0,
          orderCount: 0,
        });
        bucketMap.set(key, { revenue: 0, qty: 0, orderIds: new Set() });
      }
    }

    const resolveKey = (d: Date) => {
      if (granularity === 'daily') return toLocalDateKey(d);
      if (granularity === 'weekly') return toLocalDateKey(getStartOfWeekMonday(d));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };

    if (scopeMode === 'all') {
      completedOrders.forEach((ord) => {
        const key = resolveKey(getOrderEffectiveDate(ord));
        const target = bucketMap.get(key);
        if (target) {
          target.revenue += Number(ord.grandTotal || 0);
          target.qty += Number(ord.totalQty || 0);
          target.orderIds.add(ord.id);
        }
      });
    } else {
      filteredLines.forEach((line) => {
        const key = resolveKey(line.orderDate);
        const target = bucketMap.get(key);
        if (target) {
          target.revenue += line.netRevenue;
          target.qty += line.qty;
          target.orderIds.add(line.orderId);
        }
      });
    }

    return buckets.map((b) => {
      const m = bucketMap.get(b.key);
      return {
        ...b,
        revenue: m ? m.revenue : 0,
        qty: m ? m.qty : 0,
        orderCount: m ? m.orderIds.size : 0,
      };
    });
  }, [granularity, scopeMode, completedOrders, filteredLines]);

  const maxTrendRevenue = useMemo(
    () => Math.max(1, ...trendBuckets.map((b) => b.revenue)),
    [trendBuckets]
  );

  const selectedBucket = useMemo(
    () =>
      trendBuckets.find((b) => b.key === activeBucketKey) ||
      trendBuckets[trendBuckets.length - 1] ||
      null,
    [trendBuckets, activeBucketKey]
  );

  // Rekap bulanan keseluruhan (atau sesuai filter)
  const monthlyRecap = useMemo(() => {
    const map = new Map<
      string,
      { monthKey: string; label: string; orderIds: Set<string>; totalQty: number; discount: number; revenue: number }
    >();

    if (scopeMode === 'all') {
      completedOrders.forEach((ord) => {
        const d = getOrderEffectiveDate(ord);
        const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const existing = map.get(mk) || {
          monthKey: mk,
          label: `${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`,
          orderIds: new Set<string>(),
          totalQty: 0,
          discount: 0,
          revenue: 0,
        };
        existing.orderIds.add(ord.id);
        existing.totalQty += Number(ord.totalQty || 0);
        existing.discount += Number(ord.itemDiscountTotal || 0) + Number(ord.discount || 0);
        existing.revenue += Number(ord.grandTotal || 0);
        map.set(mk, existing);
      });
    } else {
      filteredLines.forEach((line) => {
        const d = line.orderDate;
        const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const existing = map.get(mk) || {
          monthKey: mk,
          label: `${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`,
          orderIds: new Set<string>(),
          totalQty: 0,
          discount: 0,
          revenue: 0,
        };
        existing.orderIds.add(line.orderId);
        existing.totalQty += line.qty;
        existing.discount += line.discountGiven;
        existing.revenue += line.netRevenue;
        map.set(mk, existing);
      });
    }

    return Array.from(map.values())
      .map((r) => ({
        monthKey: r.monthKey,
        label: r.label,
        orderCount: r.orderIds.size,
        totalQty: r.totalQty,
        discount: r.discount,
        revenue: r.revenue,
      }))
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [scopeMode, completedOrders, filteredLines]);

  // Ranking Kategori
  const categoryStats = useMemo(() => {
    const map = new Map<
      string,
      { category: string; qty: number; revenue: number; orderIds: Set<string>; lineCount: number }
    >();
    allLines.forEach((line) => {
      const existing = map.get(line.category) || {
        category: line.category,
        qty: 0,
        revenue: 0,
        orderIds: new Set<string>(),
        lineCount: 0,
      };
      existing.qty += line.qty;
      existing.revenue += line.netRevenue;
      existing.orderIds.add(line.orderId);
      existing.lineCount += 1;
      map.set(line.category, existing);
    });

    const list = Array.from(map.values()).map((c) => ({
      category: c.category,
      qty: c.qty,
      revenue: c.revenue,
      orderCount: c.orderIds.size,
      lineCount: c.lineCount,
    }));

    const totalAllQty = Math.max(1, list.reduce((s, c) => s + c.qty, 0));
    const totalAllRev = Math.max(1, list.reduce((s, c) => s + c.revenue, 0));

    return {
      byQty: [...list]
        .sort((a, b) => b.qty - a.qty || b.orderCount - a.orderCount)
        .map((c) => ({ ...c, sharePct: Math.round((c.qty / totalAllQty) * 100) })),
      byRevenue: [...list]
        .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
        .map((c) => ({ ...c, sharePct: Math.round((c.revenue / totalAllRev) * 100) })),
    };
  }, [allLines]);

  // Ranking Produk
  const productStats = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        category: string;
        unit: string;
        qty: number;
        revenue: number;
        orderIds: Set<string>;
      }
    >();

    const source = filteredLines;
    source.forEach((line) => {
      const key = line.productName.toLowerCase();
      const existing = map.get(key) || {
        productId: line.productId,
        productName: line.productName,
        category: line.category,
        unit: line.unit,
        qty: 0,
        revenue: 0,
        orderIds: new Set<string>(),
      };
      existing.qty += line.qty;
      existing.revenue += line.netRevenue;
      existing.orderIds.add(line.orderId);
      map.set(key, existing);
    });

    return Array.from(map.values())
      .map((p) => ({
        ...p,
        orderCount: p.orderIds.size,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
  }, [filteredLines]);

  return (
    <div className="space-y-6">
      {/* Header & Filter Toolbar */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              Laporan Penjualan &amp; Pemasukan
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Dihitung khusus dari pesanan berstatus <strong>Selesai</strong>. Saat ini ada{' '}
              <span className="font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                {formatNumber(inProgressStats.count)} pesanan Dalam Progres
              </span>{' '}
              ({formatRupiah(inProgressStats.value)}) yang belum dihitung sebelum diselesaikan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'daily', label: 'Harian' },
                { id: 'weekly', label: 'Pekanan' },
                { id: 'monthly', label: 'Bulanan' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGranularity(opt.id);
                  setActiveBucketKey('');
                }}
                className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  granularity === opt.id
                    ? 'bg-[#1E2D7D] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Periode Bulan / Tanggal & Lingkup Produk / Kategori */}
        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
              <Calendar className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
              <span>Periode:</span>
            </span>
            <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'ALL', label: 'Keseluruhan' },
                  { id: 'MONTH', label: 'Bulan Tertentu' },
                  { id: 'DATE', label: 'Tanggal Tertentu' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodMode(opt.id)}
                  className={`h-8 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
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
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {formatMonthLabelId(ym)}
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'DATE' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums"
              />
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
              <Filter className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
              <span>Saring Produk:</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'Keseluruhan' },
                  { id: 'category', label: 'Per Kategori' },
                  { id: 'product', label: 'Per Produk' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScopeMode(opt.id)}
                  className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    scopeMode === opt.id
                      ? 'bg-[#D91B24] text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {scopeMode === 'category' && (
              <select
                value={activeCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 sm:min-w-[220px]"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            {scopeMode === 'product' && (
              <select
                value={activeProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 sm:min-w-[260px]"
              >
                {productFilterOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.category})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </section>

      {/* 4 Kartu KPI Laporan */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {[
          {
            label: `Total Pemasukan (${periodLabel})`,
            value: formatRupiah(summary.totalRevenue),
            sub: `${formatNumber(summary.orderCount)} pesanan selesai`,
            icon: Wallet,
            tone: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
          },
          {
            label: `Bulan Ini (${summary.curMonthLabel})`,
            value: formatRupiah(summary.thisMonthRevenue),
            sub: `${formatNumber(summary.thisMonthOrderCount)} transaksi · Lalu ${formatRupiah(summary.prevMonthRevenue)}`,
            icon: Calendar,
            tone: 'bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300',
          },
          {
            label: 'Total Item Terjual',
            value: formatNumber(summary.totalQty),
            sub: 'Total kuantitas pesanan selesai',
            icon: Package,
            tone: 'bg-rose-50 dark:bg-rose-950/60 text-[#D91B24] dark:text-rose-300',
          },
          {
            label: 'Rata-rata Per Pesanan',
            value: formatRupiah(summary.avgOrder),
            sub: 'Nilai rata-rata nota selesai',
            icon: TrendingUp,
            tone: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-2.5"
            >
              <div className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl shrink-0 ${card.tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                  {card.label}
                </p>
                <p className="mt-1 font-mono text-base sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums break-words">
                  {card.value}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-snug line-clamp-2">
                  {card.sub}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Grafik Tren Pemasukan */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
              <span>
                Tren Pemasukan{' '}
                {granularity === 'daily' ? '(14 Hari Terakhir)' : granularity === 'weekly' ? '(8 Pekan Terakhir)' : '(12 Bulan Terakhir)'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ketuk atau arahkan kursor pada batang grafik untuk melihat detail periode.
            </p>
          </div>

          {selectedBucket && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs tabular-nums">
              <span className="font-bold text-slate-700 dark:text-slate-200">{selectedBucket.fullLabel}:</span>{' '}
              <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                {formatRupiah(selectedBucket.revenue)}
              </span>{' '}
              <span className="text-slate-500">
                ({formatNumber(selectedBucket.orderCount)} order · {formatNumber(selectedBucket.qty)} item)
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto pb-1">
          <div
            className={`grid gap-2 items-end h-56 pt-6 px-1 ${
              granularity === 'daily'
                ? 'min-w-[640px] grid-cols-14'
                : granularity === 'weekly'
                ? 'min-w-[480px] grid-cols-8'
                : 'min-w-[560px] grid-cols-12'
            }`}
          >
            {trendBuckets.map((b) => {
              const heightPct = b.revenue > 0 ? Math.max(8, Math.round((b.revenue / maxTrendRevenue) * 100)) : 3;
              const isSelected = selectedBucket?.key === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setActiveBucketKey(b.key)}
                  onMouseEnter={() => setActiveBucketKey(b.key)}
                  className="group flex flex-col items-center justify-end h-full gap-1.5 cursor-pointer focus:outline-none"
                  title={`${b.fullLabel}: ${formatRupiah(b.revenue)} (${b.orderCount} order)`}
                >
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums transition-opacity ${
                      b.revenue > 0
                        ? isSelected
                          ? 'text-[#1E2D7D] dark:text-blue-300 opacity-100'
                          : 'text-slate-500 dark:text-slate-400 opacity-80 group-hover:opacity-100'
                        : 'opacity-0'
                    }`}
                  >
                    {b.revenue >= 1000000
                      ? `${(b.revenue / 1000000).toFixed(1)}jt`
                      : b.revenue >= 1000
                      ? `${Math.round(b.revenue / 1000)}rb`
                      : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center px-0.5">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[34px] rounded-t-xl transition-all ${
                        b.revenue === 0
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : isSelected
                          ? 'bg-[#D91B24]'
                          : 'bg-[#1E2D7D] dark:bg-blue-500 group-hover:bg-[#D91B24]'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[10px] font-semibold whitespace-nowrap ${
                      isSelected ? 'text-[#D91B24] dark:text-rose-400 font-bold' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {b.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2 Kartu Peringkat Kategori */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                <span>Kategori Paling Banyak Dibeli</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Urutan berdasarkan total kuantitas terjual</p>
            </div>
          </div>

          {categoryStats.byQty.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada transaksi selesai.</p>
          ) : (
            <div className="space-y-3">
              {categoryStats.byQty.map((cat, idx) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-extrabold ${
                          idx === 0
                            ? 'bg-[#1E2D7D] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white leading-snug">{cat.category}</span>
                    </div>
                    <span className="font-mono font-extrabold text-[#1E2D7D] dark:text-blue-300 tabular-nums shrink-0">
                      {formatNumber(cat.qty)} item ({cat.orderCount} order)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, cat.sharePct)}%` }}
                      className="h-full rounded-full bg-[#1E2D7D] dark:bg-blue-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Kategori Paling Banyak Menghasilkan</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Urutan berdasarkan total pemasukan (Rupiah)</p>
            </div>
          </div>

          {categoryStats.byRevenue.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada pemasukan tercatat.</p>
          ) : (
            <div className="space-y-3">
              {categoryStats.byRevenue.map((cat, idx) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-extrabold ${
                          idx === 0
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white leading-snug">{cat.category}</span>
                    </div>
                    <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                      {formatRupiah(cat.revenue)} ({cat.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, cat.sharePct)}%` }}
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Rekap Total Pembelian Tiap Bulan */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            Rekap Total Pembelian &amp; Pemasukan Tiap Bulan
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Menampilkan seluruh bulan dengan pesanan selesai beserta total diskon/potongan yang diberikan.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 dark:text-slate-400">
                <th className="py-3 pr-4">Bulan</th>
                <th className="py-3 px-3 text-right">Pesanan Selesai</th>
                <th className="py-3 px-3 text-right">Total Item</th>
                <th className="py-3 px-3 text-right">Total Diskon/Potongan</th>
                <th className="py-3 pl-3 text-right">Total Pemasukan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {monthlyRecap.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    Belum ada data pemasukan bulanan untuk filter yang dipilih.
                  </td>
                </tr>
              ) : (
                monthlyRecap.map((row) => (
                  <tr key={row.monthKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(row.orderCount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(row.totalQty)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {row.discount > 0 ? `-${formatRupiah(row.discount)}` : '-'}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono font-extrabold tabular-nums text-[#1E2D7D] dark:text-blue-300 whitespace-nowrap">
                      {formatRupiah(row.revenue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabel Produk Terlaris */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            Peringkat Produk Terlaris &amp; Penghasil Tertinggi
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Urutan produk berdasarkan kontribusi pemasukan dan kuantitas terjual.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 dark:text-slate-400">
                <th className="py-3 pr-4">Produk</th>
                <th className="py-3 px-3">Kategori</th>
                <th className="py-3 px-3 text-right">Kuantitas Terjual</th>
                <th className="py-3 px-3 text-right">Pesanan</th>
                <th className="py-3 pl-3 text-right">Total Pemasukan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {productStats.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    Belum ada produk yang terjual pada filter yang dipilih.
                  </td>
                </tr>
              ) : (
                productStats.map((prod) => (
                  <tr key={prod.productName} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">
                      {prod.productName}
                    </td>
                    <td className="py-3 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {prod.category}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatNumber(prod.qty)} {prod.unit}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(prod.orderCount)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatRupiah(prod.revenue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
