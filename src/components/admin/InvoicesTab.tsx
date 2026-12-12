import React, { useDeferredValue, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, FileText, Search } from 'lucide-react';
import type { Invoice } from '../../types';
import {
  formatDateId,
  formatDateTimeId,
  formatMonthLabelId,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  getTodayDateInput,
} from '../../utils/formatters';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';

interface InvoicesTabProps {
  invoices: Invoice[];
  onOpenInvoice: (invoice: Invoice) => void;
}

export const InvoicesTab: React.FC<InvoicesTabProps> = ({ invoices, onOpenInvoice }) => {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [periodMode, setPeriodMode] = useState<'ALL' | 'MONTH' | 'DATE'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>(() => getTodayDateInput().slice(0, 7));
  const [dateFilter, setDateFilter] = useState<string>(() => getTodayDateInput());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(getTodayDateInput().slice(0, 7));
    invoices.forEach((inv) => {
      const ym = String(inv.issuedAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      const rawDate = String(inv.issuedAt || '').slice(0, 10);
      if (periodMode === 'MONTH' && monthFilter && rawDate.slice(0, 7) !== monthFilter) return false;
      if (periodMode === 'DATE' && dateFilter && rawDate !== dateFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.orderCode.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerWa.toLowerCase().includes(q)
      );
    });
  }, [invoices, deferredSearch, periodMode, monthFilter, dateFilter]);

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, inv) => sum + Number(inv.grandTotal || 0), 0),
    [filtered]
  );

  const periodLabel = useMemo(() => {
    if (periodMode === 'MONTH' && monthFilter) return formatMonthLabelId(monthFilter);
    if (periodMode === 'DATE' && dateFilter) return formatDateId(dateFilter);
    return 'Keseluruhan';
  }, [periodMode, monthFilter, dateFilter]);

  const paginated = useMemo(() => {
    if (pageSize === 'ALL') return filtered;
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Daftar Nota &amp; Pemasukan</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Setiap pesanan yang diselesaikan otomatis menerbitkan nota resmi, terhitung sebagai pemasukan, dan siap diunduh atau dikirim via WhatsApp.
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 shrink-0">
          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            Total Pemasukan ({periodLabel})
          </p>
          <p className="font-mono text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatRupiah(filteredTotal)}{' '}
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              ({formatNumber(filtered.length)} nota)
            </span>
          </p>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nomor nota, kode pesanan, atau nama pelanggan..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm"
            />
          </div>

          <div className="md:col-span-5 flex items-center gap-2">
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

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        {paginated.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Belum ada nota pada filter ini. Selesaikan pesanan di menu Pesanan untuk menerbitkan nota.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginated.map((inv) => (
              <div
                key={inv.id}
                className="py-4 first:pt-1 last:pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                      {inv.invoiceNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Sudah Dibayar
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTimeId(inv.issuedAt)}</span>
                  </div>
                  <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                    {inv.customerName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
                    {formatWaDisplay(inv.customerWa)} · {formatNumber(inv.totalQty)} item · Kode {inv.orderCode}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="sm:text-right tabular-nums">
                    <p className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(inv.grandTotal)}
                    </p>
                    {Number(inv.discount || 0) > 0 || Number(inv.itemDiscountTotal || 0) > 0 ? (
                      <p className="text-[11px] font-semibold text-[#D91B24] dark:text-rose-400">
                        Termasuk diskon/potongan
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Masuk Pemasukan</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(inv)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3.5 text-xs font-bold text-white hover:bg-[#15205B] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Lihat &amp; Unduh</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <PaginationBar
          totalItems={filtered.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>
    </div>
  );
};
