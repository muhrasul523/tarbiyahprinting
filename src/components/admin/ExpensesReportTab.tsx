import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Filter,
  Layers,
  Receipt,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import type { ExpenseCategoryItem, ExpenseRecord } from '../../types';
import {
  formatDateId,
  formatMonthLabelId,
  formatNumber,
  formatRupiah,
  getTodayDateInput,
} from '../../utils/formatters';

interface ExpensesReportTabProps {
  expenses: ExpenseRecord[];
  categories: ExpenseCategoryItem[];
}

type TrendGranularity = 'daily' | 'weekly' | 'monthly';
type PeriodMode = 'ALL' | 'MONTH' | 'DATE';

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

function parseExpenseDate(exp: ExpenseRecord): Date {
  const raw = String(exp.date || exp.createdAt || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const [y, m, d] = raw.slice(0, 10).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  const dt = new Date(raw || Date.now());
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getStartOfWeekMonday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export const ExpensesReportTab: React.FC<ExpensesReportTabProps> = ({ expenses, categories }) => {
  const [granularity, setGranularity] = useState<TrendGranularity>('monthly');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayDateInput().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateInput());
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [activeBucketKey, setActiveBucketKey] = useState<string>('');

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    [...categories]
      .sort((a, b) => a.order - b.order)
      .forEach((c) => {
        if (c.name) set.add(c.name);
      });
    expenses.forEach((e) => {
      if (e.category) set.add(e.category);
    });
    return Array.from(set);
  }, [categories, expenses]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(getTodayDateInput().slice(0, 7));
    expenses.forEach((e) => {
      const ym = String(e.date || e.createdAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [expenses]);

  const scopedExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      const dateStr = String(e.date || e.createdAt || '').slice(0, 10);
      if (periodMode === 'MONTH' && selectedMonth) {
        return dateStr.slice(0, 7) === selectedMonth;
      }
      if (periodMode === 'DATE' && selectedDate) {
        return dateStr === selectedDate;
      }
      return true;
    });
  }, [expenses, categoryFilter, periodMode, selectedMonth, selectedDate]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'MONTH' && selectedMonth) return formatMonthLabelId(selectedMonth);
    if (periodMode === 'DATE' && selectedDate) return formatDateId(selectedDate);
    return 'Keseluruhan';
  }, [periodMode, selectedMonth, selectedDate]);

  // Ringkasan KPI
  const summary = useMemo(() => {
    const now = new Date();
    const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    const totalExpense = scopedExpenses.reduce((s, e) => s + Number(e.nominal || 0), 0);
    const count = scopedExpenses.length;
    const avgExpense = count > 0 ? Math.round(totalExpense / count) : 0;

    let thisMonthExpense = 0;
    let prevMonthExpense = 0;
    let thisMonthCount = 0;
    expenses.forEach((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return;
      const ym = String(e.date || e.createdAt || '').slice(0, 7);
      const val = Number(e.nominal || 0);
      if (ym === curMonthKey) {
        thisMonthExpense += val;
        thisMonthCount += 1;
      } else if (ym === prevMonthKey) {
        prevMonthExpense += val;
      }
    });

    return {
      totalExpense,
      count,
      avgExpense,
      thisMonthExpense,
      prevMonthExpense,
      thisMonthCount,
      curMonthLabel: `${MONTH_SHORT_ID[now.getMonth()]} ${now.getFullYear()}`,
    };
  }, [scopedExpenses, expenses, categoryFilter]);

  // Grafik tren harian / pekanan / bulanan (mengikuti filter kategori)
  const trendBuckets = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; fullLabel: string; total: number; count: number }> = [];
    const map = new Map<string, { total: number; count: number }>();

    if (granularity === 'daily') {
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = toLocalDateKey(d);
        buckets.push({
          key,
          label: `${d.getDate()}/${d.getMonth() + 1}`,
          fullLabel: `${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`,
          total: 0,
          count: 0,
        });
        map.set(key, { total: 0, count: 0 });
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
          total: 0,
          count: 0,
        });
        map.set(key, { total: 0, count: 0 });
      }
    } else {
      for (let i = 11; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({
          key,
          label: `${MONTH_SHORT_ID[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
          fullLabel: `${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`,
          total: 0,
          count: 0,
        });
        map.set(key, { total: 0, count: 0 });
      }
    }

    const resolveKey = (d: Date) => {
      if (granularity === 'daily') return toLocalDateKey(d);
      if (granularity === 'weekly') return toLocalDateKey(getStartOfWeekMonday(d));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };

    expenses.forEach((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return;
      const key = resolveKey(parseExpenseDate(e));
      const target = map.get(key);
      if (target) {
        target.total += Number(e.nominal || 0);
        target.count += 1;
      }
    });

    return buckets.map((b) => {
      const m = map.get(b.key);
      return { ...b, total: m ? m.total : 0, count: m ? m.count : 0 };
    });
  }, [expenses, granularity, categoryFilter]);

  const maxTrendTotal = useMemo(() => Math.max(1, ...trendBuckets.map((b) => b.total)), [trendBuckets]);
  const selectedBucket = useMemo(
    () => trendBuckets.find((b) => b.key === activeBucketKey) || trendBuckets[trendBuckets.length - 1] || null,
    [trendBuckets, activeBucketKey]
  );

  // Ranking Kategori Pengeluaran (sesuai periode yang dipilih)
  const categoryRanking = useMemo(() => {
    const map = new Map<string, { category: string; total: number; count: number; totalQty: number }>();
    scopedExpenses.forEach((e) => {
      const cat = e.category || 'Lain-lain';
      const cur = map.get(cat) || { category: cat, total: 0, count: 0, totalQty: 0 };
      cur.total += Number(e.nominal || 0);
      cur.count += 1;
      cur.totalQty += Number(e.qty || 0);
      map.set(cat, cur);
    });
    const list = Array.from(map.values()).sort((a, b) => b.total - a.total || b.count - a.count);
    const grand = Math.max(1, list.reduce((s, c) => s + c.total, 0));
    return list.map((c) => ({ ...c, sharePct: Math.round((c.total / grand) * 100) }));
  }, [scopedExpenses]);

  // Rekap Pengeluaran per Bulan
  const monthlyRecap = useMemo(() => {
    const map = new Map<
      string,
      { monthKey: string; label: string; total: number; count: number; byCat: Map<string, number> }
    >();
    scopedExpenses.forEach((e) => {
      const dt = parseExpenseDate(e);
      const mk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const existing = map.get(mk) || {
        monthKey: mk,
        label: `${MONTH_NAMES_ID[dt.getMonth()]} ${dt.getFullYear()}`,
        total: 0,
        count: 0,
        byCat: new Map<string, number>(),
      };
      const val = Number(e.nominal || 0);
      existing.total += val;
      existing.count += 1;
      existing.byCat.set(e.category, (existing.byCat.get(e.category) || 0) + val);
      map.set(mk, existing);
    });

    return Array.from(map.values())
      .map((r) => {
        let topCat = '-';
        let topVal = 0;
        r.byCat.forEach((v, k) => {
          if (v > topVal) {
            topVal = v;
            topCat = k;
          }
        });
        return {
          monthKey: r.monthKey,
          label: r.label,
          total: r.total,
          count: r.count,
          topCategory: topCat,
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [scopedExpenses]);

  const monthDeltaPct = useMemo(() => {
    if (summary.prevMonthExpense <= 0) return summary.thisMonthExpense > 0 ? 100 : 0;
    return Math.round(((summary.thisMonthExpense - summary.prevMonthExpense) / summary.prevMonthExpense) * 100);
  }, [summary]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Laporan Pengeluaran</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pantau tren biaya harian/pekanan/bulanan, kategori pengeluaran terbesar, dan rekap pengeluaran per bulan atau tanggal tertentu.
          </p>
        </div>
      </div>

      {/* Bilah Filter Periode & Kategori */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <Filter className="h-3.5 w-3.5" />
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

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Kategori:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">Semua Kategori</option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Kartu KPI Pengeluaran */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <TrendingDown className="h-3.5 w-3.5 text-[#D91B24]" />
            <span>Total ({periodLabel})</span>
          </p>
          <p className="mt-2 font-mono text-lg sm:text-2xl font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
            {formatRupiah(summary.totalExpense)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {categoryFilter === 'ALL' ? 'Semua kategori' : categoryFilter}
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
            <span>Bulan Ini ({summary.curMonthLabel})</span>
          </p>
          <p className="mt-2 font-mono text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatRupiah(summary.thisMonthExpense)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.thisMonthCount} transaksi ·{' '}
            <span className={monthDeltaPct > 0 ? 'text-[#D91B24] font-bold' : 'text-emerald-600 font-bold'}>
              {monthDeltaPct >= 0 ? `+${monthDeltaPct}%` : `${monthDeltaPct}%`} vs bulan lalu
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <Receipt className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
            <span>Jumlah Transaksi</span>
          </p>
          <p className="mt-2 font-mono text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatNumber(summary.count)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Catatan pada filter aktif</p>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-emerald-600" />
            <span>Rata-rata / Transaksi</span>
          </p>
          <p className="mt-2 font-mono text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatRupiah(summary.avgExpense)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Nilai per catatan keluar</p>
        </div>
      </div>

      {/* Grafik Tren Pengeluaran */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#D91B24]" />
              <span>Tren Pengeluaran</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ketuk batang grafik untuk melihat nominal detail periode tersebut.
            </p>
          </div>

          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start">
            {(
              [
                { id: 'daily', label: 'Harian (14H)' },
                { id: 'weekly', label: 'Pekanan (8P)' },
                { id: 'monthly', label: 'Bulanan (12B)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGranularity(opt.id);
                  setActiveBucketKey('');
                }}
                className={`h-8 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                  granularity === opt.id
                    ? 'bg-[#D91B24] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {selectedBucket && (
          <div className="rounded-2xl bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-200">{selectedBucket.fullLabel}</span>
            <span className="font-mono font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
              {formatRupiah(selectedBucket.total)} ({selectedBucket.count} transaksi)
            </span>
          </div>
        )}

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[520px] grid grid-cols-12 gap-2 items-end h-48 pt-6" style={{ gridTemplateColumns: `repeat(${trendBuckets.length}, minmax(0, 1fr))` }}>
            {trendBuckets.map((b) => {
              const pct = b.total > 0 ? Math.max(8, Math.round((b.total / maxTrendTotal) * 100)) : 3;
              const isSelected = selectedBucket?.key === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setActiveBucketKey(b.key)}
                  className="flex flex-col items-center justify-end h-full gap-1.5 group cursor-pointer"
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full max-w-[30px] rounded-t-lg transition-all ${
                        isSelected
                          ? 'bg-[#D91B24] shadow-sm'
                          : b.total > 0
                            ? 'bg-rose-300 dark:bg-rose-800/80 group-hover:bg-[#D91B24]/80'
                            : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[10px] font-mono tabular-nums truncate max-w-full ${
                      isSelected ? 'font-extrabold text-[#D91B24] dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {b.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2 Kolom: Kategori Terbesar & Rekap Bulanan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Peringkat Kategori Pengeluaran */}
        <div className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Award className="h-4 w-4 text-[#D91B24]" />
              <span>Kategori Pengeluaran Terbesar</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">{periodLabel}</span>
          </div>

          {categoryRanking.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">Belum ada data pengeluaran pada periode ini.</p>
          ) : (
            <div className="space-y-3.5">
              {categoryRanking.map((cat, idx) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      {idx + 1}. {cat.category}
                    </span>
                    <span className="font-mono font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums shrink-0">
                      {formatRupiah(cat.total)} ({cat.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#D91B24] to-rose-400"
                      style={{ width: `${Math.max(4, cat.sharePct)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatNumber(cat.count)} transaksi
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Rekap Pengeluaran per Bulan */}
        <div className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
              <span>Rekap Pengeluaran per Bulan</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
              {monthlyRecap.length} bulan
            </span>
          </div>

          {monthlyRecap.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">Belum ada catatan pengeluaran.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-bold">Bulan</th>
                    <th className="py-2 px-2 font-bold text-right">Transaksi</th>
                    <th className="py-2 px-2 font-bold">Pos Terbesar</th>
                    <th className="py-2 pl-2 font-bold text-right">Total Keluar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {monthlyRecap.map((row) => (
                    <tr key={row.monthKey}>
                      <td className="py-2.5 pr-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumber(row.count)}
                      </td>
                      <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                        {row.topCategory}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums whitespace-nowrap">
                        {formatRupiah(row.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
