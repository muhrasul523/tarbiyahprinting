import React, { useDeferredValue, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Edit3,
  FolderCog,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import type {
  AdminBootstrapData,
  AuthSession,
  CatalogUnitItem,
  ExpenseCategoryItem,
  ExpenseRecord,
} from '../../types';
import {
  formatDateId,
  formatMonthLabelId,
  formatNumber,
  formatRupiah,
  formatRupiahInput,
  getTodayDateInput,
  parseRupiahInput,
} from '../../utils/formatters';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';

interface ExpensesTabProps {
  expenses: ExpenseRecord[];
  categories: ExpenseCategoryItem[];
  units: CatalogUnitItem[];
  session: AuthSession;
  onOptimisticPatch?: (updater: (prev: AdminBootstrapData) => AdminBootstrapData) => void;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

const DEFAULT_EXPENSE_UNITS = [
  'pcs',
  'rim',
  'roll',
  'dus',
  'pak',
  'botol',
  'liter',
  'lembar',
  'meter',
  'paket',
  'bulan',
  'kali',
];

export const ExpensesTab: React.FC<ExpensesTabProps> = ({
  expenses,
  categories,
  units,
  session,
  onOptimisticPatch,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const orderedCategories = useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  );

  const unitOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_EXPENSE_UNITS);
    units.forEach((u) => {
      if (u.name.trim()) set.add(u.name.trim());
    });
    expenses.forEach((e) => {
      if (e.unit.trim()) set.add(e.unit.trim());
    });
    return Array.from(set);
  }, [units, expenses]);

  // Filter Riwayat Pengeluaran (Semua / Bulan Tertentu / Tanggal Tertentu)
  const [periodMode, setPeriodMode] = useState<'ALL' | 'MONTH' | 'DATE'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>(() => getTodayDateInput().slice(0, 7));
  const [dateFilter, setDateFilter] = useState<string>(() => getTodayDateInput());
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  // Modal Tambah / Edit Pengeluaran
  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [fDate, setFDate] = useState(getTodayDateInput());
  const [fCategory, setFCategory] = useState('');
  const [fDetail, setFDetail] = useState('');
  const [fQty, setFQty] = useState<string>('1');
  const [fUnit, setFUnit] = useState<string>('pcs');
  const [fAmountText, setFAmountText] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  // Modal Pop-up Kelola Kategori Pengeluaran
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatId, setEditingCatId] = useState('');
  const [editingCatName, setEditingCatName] = useState('');

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const currentYm = getTodayDateInput().slice(0, 7);
    set.add(currentYm);
    expenses.forEach((e) => {
      const ym = String(e.date || e.createdAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return [...expenses]
      .filter((item) => {
        const rawDate = String(item.date || item.createdAt || '').slice(0, 10);
        if (periodMode === 'MONTH' && monthFilter) {
          if (rawDate.slice(0, 7) !== monthFilter) return false;
        } else if (periodMode === 'DATE' && dateFilter) {
          if (rawDate !== dateFilter) return false;
        }
        if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.category.toLowerCase().includes(q) ||
          item.detail.toLowerCase().includes(q) ||
          item.unit.toLowerCase().includes(q) ||
          item.createdBy.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmp = (b.date || '').localeCompare(a.date || '');
        if (cmp !== 0) return cmp;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [expenses, periodMode, monthFilter, dateFilter, categoryFilter, deferredSearch]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'MONTH' && monthFilter) return formatMonthLabelId(monthFilter);
    if (periodMode === 'DATE' && dateFilter) return formatDateId(dateFilter);
    return 'Keseluruhan';
  }, [periodMode, monthFilter, dateFilter]);

  const paginatedExpenses = useMemo(() => {
    if (pageSize === 'ALL') return filteredExpenses;
    const start = (page - 1) * pageSize;
    return filteredExpenses.slice(start, start + pageSize);
  }, [filteredExpenses, page, pageSize]);

  const stats = useMemo(() => {
    const totalAmount = filteredExpenses.reduce((sum, e) => sum + Number(e.nominal || 0), 0);
    const byCat = new Map<string, number>();
    filteredExpenses.forEach((e) => {
      byCat.set(e.category, (byCat.get(e.category) || 0) + Number(e.nominal || 0));
    });
    let topCategory = '-';
    let topCategoryAmount = 0;
    byCat.forEach((val, key) => {
      if (val > topCategoryAmount) {
        topCategoryAmount = val;
        topCategory = key;
      }
    });
    return {
      totalAmount,
      count: filteredExpenses.length,
      topCategory,
      topCategoryAmount,
    };
  }, [filteredExpenses]);

  const openCreateModal = () => {
    setEditingExpense(null);
    setFDate(getTodayDateInput());
    setFCategory(orderedCategories[0]?.name || 'Bahan Baku & Kertas');
    setFDetail('');
    setFQty('1');
    setFUnit(unitOptions[0] || 'pcs');
    setFAmountText('');
    setShowModal(true);
  };

  const openEditModal = (exp: ExpenseRecord) => {
    setEditingExpense(exp);
    setFDate(exp.date || getTodayDateInput());
    setFCategory(exp.category || orderedCategories[0]?.name || '');
    setFDetail(exp.detail || '');
    setFQty(String(exp.qty || 1));
    setFUnit(exp.unit || 'pcs');
    setFAmountText(formatRupiahInput(exp.nominal));
    setShowModal(true);
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDate = fDate.trim() || getTodayDateInput();
    const cleanCat = fCategory.trim();
    const qtyNum = Number(String(fQty).replace(',', '.'));
    const amountNum = parseRupiahInput(fAmountText);

    if (!cleanCat) {
      onNotify('Kategori pengeluaran wajib dipilih.', 'error');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onNotify('Kuantiti harus lebih dari 0.', 'error');
      return;
    }
    if (amountNum <= 0) {
      onNotify('Nominal pengeluaran harus lebih dari Rp0.', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const tempId = editingExpense?.id || `TEMP-EXP-${Date.now()}`;
    const optimisticRecord: ExpenseRecord = {
      id: tempId,
      date: cleanDate,
      category: cleanCat,
      detail: fDetail.trim(),
      qty: qtyNum,
      unit: fUnit.trim() || 'pcs',
      nominal: amountNum,
      createdBy: editingExpense?.createdBy || session.user.name,
      createdAt: editingExpense?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setShowModal(false);
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => {
        const list = prev.expenses || [];
        const exists = list.some((x) => x.id === tempId);
        return {
          ...prev,
          expenses: exists
            ? list.map((x) => (x.id === tempId ? optimisticRecord : x))
            : [optimisticRecord, ...list],
        };
      });
    }

    void onRunBackground({
      label: editingExpense ? 'Memperbarui pengeluaran...' : 'Menyimpan catatan pengeluaran...',
      doneLabel: editingExpense ? 'Catatan pengeluaran diperbarui' : 'Pengeluaran berhasil dicatat',
      task: () =>
        api.saveExpense(session, {
          id: editingExpense?.id,
          date: cleanDate,
          category: cleanCat,
          detail: fDetail.trim(),
          qty: qtyNum,
          unit: fUnit.trim() || 'pcs',
          nominal: amountNum,
        }),
      onSuccess: (res) => {
        const saved = res?.expense;
        if (onOptimisticPatch && saved) {
          onOptimisticPatch((prev) => ({
            ...prev,
            expenses: [saved, ...(prev.expenses || []).filter((x) => x.id !== tempId && x.id !== saved.id)],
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

  const handleDeleteExpense = (exp: ExpenseRecord) => {
    setConfirmDeleteId('');
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        expenses: (prev.expenses || []).filter((x) => x.id !== exp.id),
      }));
    }
    void onRunBackground({
      label: 'Menghapus catatan pengeluaran...',
      doneLabel: 'Catatan pengeluaran telah dihapus',
      task: () => api.deleteExpense(session, exp.id),
      onSuccess: () => onRefresh(),
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  // === Kelola Kategori Pengeluaran (Tambah / Edit / Hapus / Urutkan Atas-Bawah) ===
  const persistCategories = (nextList: ExpenseCategoryItem[], label: string, doneLabel: string) => {
    const normalized = nextList.map((item, idx) => ({ ...item, order: idx + 1 }));
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        expenseCategories: normalized,
      }));
    }
    void onRunBackground({
      label,
      doneLabel,
      task: () => api.saveExpenseCategories(session, normalized),
      onSuccess: (res) => {
        const savedList = Array.isArray(res) ? res : res?.expenseCategories;
        if (onOptimisticPatch && Array.isArray(savedList)) {
          onOptimisticPatch((prev) => ({ ...prev, expenseCategories: savedList }));
        }
        onRefresh();
      },
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    if (orderedCategories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
      onNotify('Nama kategori pengeluaran sudah ada.', 'error');
      return;
    }
    const next: ExpenseCategoryItem[] = [
      ...orderedCategories,
      {
        id: `ECAT-${Date.now()}`,
        name: clean,
        order: orderedCategories.length + 1,
      },
    ];
    setNewCategoryName('');
    persistCategories(next, `Menambah kategori "${clean}"...`, `Kategori "${clean}" ditambahkan`);
  };

  const handleSaveRenameCategory = (catId: string) => {
    const clean = editingCatName.trim();
    if (!clean) {
      setEditingCatId('');
      return;
    }
    const next = orderedCategories.map((c) => (c.id === catId ? { ...c, name: clean } : c));
    setEditingCatId('');
    setEditingCatName('');
    persistCategories(next, 'Menyimpan perubahan kategori...', 'Nama kategori pengeluaran diperbarui');
  };

  const handleMoveCategory = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedCategories.length) return;
    const copy = [...orderedCategories];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    persistCategories(copy, 'Mengatur urutan kategori...', 'Urutan kategori pengeluaran diperbarui');
  };

  const handleDeleteCategory = (cat: ExpenseCategoryItem) => {
    if (orderedCategories.length <= 1) {
      onNotify('Minimal harus tersisa satu kategori pengeluaran.', 'error');
      return;
    }
    const next = orderedCategories.filter((c) => c.id !== cat.id);
    persistCategories(next, `Menghapus kategori "${cat.name}"...`, `Kategori "${cat.name}" dihapus`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Pengeluaran Usaha</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Catat biaya operasional, pembelian bahan, tinta, listrik, dan filter riwayat pengeluaran per bulan, tanggal, atau kategori.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCategoriesModal(true)}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderCog className="h-4 w-4" />
            <span>Kategori ({orderedCategories.length})</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Catat Pengeluaran</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Pengeluaran Sesuai Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <TrendingDown className="h-3.5 w-3.5 text-[#D91B24]" />
            <span>Total Pengeluaran ({periodLabel})</span>
          </p>
          <p className="mt-1.5 font-mono text-2xl font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
            {formatRupiah(stats.totalAmount)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Jumlah Transaksi</p>
          <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatNumber(stats.count)} <span className="text-xs font-semibold text-slate-400">catatan</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Kategori Terbesar</p>
          <p className="mt-1.5 text-sm sm:text-base font-extrabold text-[#1E2D7D] dark:text-blue-300 truncate">
            {stats.topCategory}
          </p>
          {stats.topCategoryAmount > 0 && (
            <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {formatRupiah(stats.topCategoryAmount)}
            </p>
          )}
        </div>
      </div>

      {/* Filter Bulan / Tanggal Tertentu, Kategori, & Pencarian */}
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
              placeholder="Cari detail pengeluaran, kategori, satuan..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Semua Kategori</option>
              {orderedCategories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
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
              <div className="relative flex-1 min-w-[130px]">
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
                className="flex-1 min-w-[130px] h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-2.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums"
              />
            )}
          </div>
        </div>
      </div>

          {/* Tabel & Daftar Pengeluaran */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
            {paginatedExpenses.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Receipt className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-700" />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  Belum ada catatan pengeluaran pada filter ini.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik tombol <strong>Catat Pengeluaran</strong> untuk menambahkan biaya operasional usaha.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatDateId(exp.date)}
                        </span>
                        <span className="rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/70 px-2 py-0.5 text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300">
                          {exp.category}
                        </span>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatNumber(exp.qty)} {exp.unit}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white break-words leading-snug">
                        {exp.detail || exp.category}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Dicatat oleh {exp.createdBy || 'Admin'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <p className="font-mono text-base sm:text-lg font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
                        {formatRupiah(exp.nominal)}
                      </p>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          aria-label="Ubah pengeluaran"
                          className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1E2D7D] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>

                        {confirmDeleteId === exp.id ? (
                          <div className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2 h-9">
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp)}
                              className="rounded-lg bg-[#D91B24] px-2 py-0.5 text-[11px] font-bold text-white cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId('')}
                              className="px-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(exp.id)}
                            aria-label="Hapus pengeluaran"
                            className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <PaginationBar
              totalItems={filteredExpenses.length}
              currentPage={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>

      {/* Modal Pop-up Kelola Kategori Pengeluaran */}
      <AnimatePresence>
        {showCategoriesModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setShowCategoriesModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Atur Kategori Pengeluaran
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tambah, ubah nama, hapus, atau atur urutan atas-bawah kategori pengeluaran.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCategoriesModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
                <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Tambah kategori baru (contoh: Kemasan & Lakban)"
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah</span>
                  </button>
                </form>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orderedCategories.map((cat, idx) => {
                    const isEditing = editingCatId === cat.id;
                    const usageCount = expenses.filter((e) => e.category === cat.name).length;
                    return (
                      <div key={cat.id} className="py-3 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold text-slate-500 flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>

                          {isEditing ? (
                            <div className="flex flex-wrap items-center gap-2 flex-1">
                              <input
                                type="text"
                                value={editingCatName}
                                onChange={(e) => setEditingCatName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveRenameCategory(cat.id);
                                  if (e.key === 'Escape') setEditingCatId('');
                                }}
                                autoFocus
                                className="flex-1 min-w-[150px] h-9 rounded-xl border border-[#1E2D7D] bg-white dark:bg-slate-950 px-3 text-sm"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveRenameCategory(cat.id)}
                                className="h-9 rounded-xl bg-[#1E2D7D] px-3 text-xs font-bold text-white cursor-pointer"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCatId('')}
                                className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{cat.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                Dipakai {usageCount} catatan
                              </p>
                            </div>
                          )}
                        </div>

                        {!isEditing && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveCategory(idx, -1)}
                              title="Naikkan urutan"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === orderedCategories.length - 1}
                              onClick={() => handleMoveCategory(idx, 1)}
                              title="Turunkan urutan"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCatId(cat.id);
                                setEditingCatName(cat.name);
                              }}
                              title="Ubah nama kategori"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1E2D7D] cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat)}
                              title="Hapus kategori"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowCategoriesModal(false)}
                  className="h-10 rounded-xl bg-slate-900 dark:bg-white px-5 text-xs font-bold text-white dark:text-slate-900 cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Tambah / Ubah Pengeluaran */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {editingExpense ? 'Ubah Catatan Pengeluaran' : 'Catat Pengeluaran Baru'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Data pengeluaran langsung tercatat di rekap keuangan Dashboard.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSaveExpense} className="p-5 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal *
                    </label>
                    <input
                      type="date"
                      required
                      value={fDate}
                      onChange={(e) => setFDate(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Kategori *
                    </label>
                    <select
                      required
                      value={fCategory}
                      onChange={(e) => setFCategory(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-medium"
                    >
                      {orderedCategories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                      {fCategory && !orderedCategories.some((c) => c.name === fCategory) && (
                        <option value={fCategory}>{fCategory}</option>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Detail (Opsional)
                  </label>
                  <input
                    type="text"
                    value={fDetail}
                    onChange={(e) => setFDetail(e.target.value)}
                    placeholder="Contoh: Kertas Art Paper 150gsm, Tinta Cyan 1L, Token Listrik..."
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Kuantiti *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={fQty}
                      onChange={(e) => setFQty(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Satuan *
                    </label>
                    <input
                      type="text"
                      list="expense-unit-suggestions"
                      required
                      value={fUnit}
                      onChange={(e) => setFUnit(e.target.value)}
                      placeholder="pcs / rim / roll / bulan"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                    <datalist id="expense-unit-suggestions">
                      {unitOptions.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nominal (Rp) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={fAmountText}
                    onChange={(e) => setFAmountText(formatRupiahInput(e.target.value))}
                    placeholder="Rp150.000"
                    className="w-full h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-4 font-mono text-lg font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Format otomatis <code className="font-mono">Rp#.###</code> — cukup ketik angkanya saja.
                  </p>
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    {editingExpense ? 'Simpan Perubahan' : 'Simpan Pengeluaran'}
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
