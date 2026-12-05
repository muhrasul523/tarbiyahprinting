import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type PageSizeOption = 10 | 20 | 25 | 50 | 100 | 500 | 'ALL';

const PAGE_SIZE_OPTIONS: PageSizeOption[] = [10, 20, 25, 50, 100, 500, 'ALL'];

interface PaginationBarProps {
  totalItems: number;
  currentPage: number;
  pageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSizeOption) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
}) => {
  const effectiveSize = pageSize === 'ALL' ? Math.max(1, totalItems) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * effectiveSize + 1;
  const endIndex = Math.min(totalItems, safePage * effectiveSize);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs sm:text-sm">
      <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
        <span className="tabular-nums">
          Menampilkan <strong className="text-slate-900 dark:text-slate-100">{startIndex}–{endIndex}</strong> dari{' '}
          <strong className="text-slate-900 dark:text-slate-100">{totalItems}</strong> data
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
        <label className="inline-flex items-center gap-1.5">
          <span>Baris:</span>
          <select
            value={String(pageSize)}
            onChange={(e) => {
              const raw = e.target.value;
              onPageSizeChange(raw === 'ALL' ? 'ALL' : (Number(raw) as PageSizeOption));
              onPageChange(1);
            }}
            className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={String(opt)} value={String(opt)}>
                {opt === 'ALL' ? 'Semua' : opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      {pageSize !== 'ALL' && totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Halaman sebelumnya"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
            Hal {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Halaman berikutnya"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
