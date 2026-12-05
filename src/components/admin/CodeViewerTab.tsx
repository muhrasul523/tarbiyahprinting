import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Search } from 'lucide-react';
import gasCodeRaw from '../../../backend/Code.gs?raw';

interface CodeViewerTabProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const CodeViewerTab: React.FC<CodeViewerTabProps> = ({ onNotify }) => {
  const [copied, setCopied] = useState(false);
  const [filterLine, setFilterLine] = useState('');

  const lines = useMemo(() => gasCodeRaw.split('\n'), []);

  const matchCount = useMemo(() => {
    const q = filterLine.trim().toLowerCase();
    if (!q) return 0;
    return lines.filter((l) => l.toLowerCase().includes(q)).length;
  }, [lines, filterLine]);

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(gasCodeRaw);
      setCopied(true);
      onNotify('Seluruh kode backend/Code.gs berhasil disalin ke clipboard.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan gunakan tombol Unduh Code.gs.', 'error');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([gasCodeRaw], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('File Code.gs berhasil diunduh.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Code2 className="h-5 w-5 text-[#1E2D7D] dark:text-blue-400" />
            <span>Kode Backend Google Apps Script (backend/Code.gs)</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {lines.length} baris kode lengkap siap salin ke Google Apps Script (dinamis per header, LockService, CacheService, Google Drive, WA Gateway).
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Kode Tersalin' : 'Salin Semua Code.gs'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-11 items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Unduh Code.gs</span>
          </button>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3 bg-slate-50 dark:bg-slate-900/90">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={filterLine}
              onChange={(e) => setFilterLine(e.target.value)}
              placeholder="Cari fungsi di Code.gs (mis. setupDatabase, doPost)..."
              className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 text-xs"
            />
          </div>
          {filterLine.trim() && (
            <span className="text-xs font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
              {matchCount} baris cocok
            </span>
          )}
        </div>

        <div className="max-h-[65vh] overflow-auto bg-slate-950 text-slate-100 p-4 font-mono text-xs leading-relaxed">
          <pre className="whitespace-pre">
            {lines.map((line, i) => {
              const q = filterLine.trim().toLowerCase();
              const highlighted = Boolean(q) && line.toLowerCase().includes(q);
              return (
                <div
                  key={i}
                  className={`flex gap-4 px-2 rounded ${highlighted ? 'bg-amber-500/25 text-amber-200' : ''}`}
                >
                  <span className="w-10 select-none text-right text-slate-600 tabular-nums shrink-0">
                    {i + 1}
                  </span>
                  <span className="flex-1">{line || ' '}</span>
                </div>
              );
            })}
          </pre>
        </div>
      </div>
    </div>
  );
};
