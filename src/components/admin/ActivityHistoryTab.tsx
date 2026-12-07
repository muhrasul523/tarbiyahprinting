import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { ActivityHistoryRecord, AuthSession } from '../../types';
import { formatDateTimeId } from '../../utils/formatters';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';

interface ActivityHistoryTabProps {
  history: ActivityHistoryRecord[];
  session: AuthSession;
}

const ACTION_META: Record<string, { label: string; badgeClass: string }> = {
  CREATE: {
    label: 'Data Baru',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
  },
  UPDATE: {
    label: 'Perubahan Data',
    badgeClass: 'bg-blue-50 dark:bg-blue-950/50 text-[#1E2D7D] dark:text-blue-300',
  },
  DELETE: {
    label: 'Penghapusan Data',
    badgeClass: 'bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-300',
  },
  STATUS_CHANGE: {
    label: 'Ubah Tahap',
    badgeClass: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300',
  },
  PAYMENT_UPDATE: {
    label: 'Pembayaran & Nota',
    badgeClass: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
  },
  BROADCAST: {
    label: 'Pesan Massal',
    badgeClass: 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300',
  },
  PROMOTE: {
    label: 'Naik Pelanggan',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
  },
  LOGIN: {
    label: 'Masuk Akun',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
  PASSWORD_SET: {
    label: 'Kata Sandi',
    badgeClass: 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300',
  },
  SETTINGS: {
    label: 'Pengaturan',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  },
};

const ENTITY_LABELS: Record<string, string> = {
  ORDER: 'Pesanan',
  CUSTOMER: 'Pelanggan',
  LEAD: 'Calon Pelanggan',
  PRODUCT: 'Barang Jualan',
  INVOICE: 'Nota',
  ADMIN: 'Tim Admin',
  BROADCAST: 'Pesan Massal',
  SETTINGS: 'Pengaturan',
};

const FIELD_LABELS_ID: Record<string, string> = {
  orderCode: 'Kode Pesanan',
  customerName: 'Nama Pelanggan',
  customerGender: 'Jenis Kelamin',
  customerWa: 'Nomor WA',
  customerAddress: 'Alamat',
  grandTotal: 'Total Tagihan',
  paidAmount: 'Sudah Dibayar',
  remainingAmount: 'Sisa Tagihan',
  paymentStatus: 'Status Bayar',
  orderStatus: 'Tahap Pesanan',
  statusNote: 'Catatan Tahap',
  notes: 'Catatan',
  name: 'Nama',
  gender: 'Jenis Kelamin',
  waNumber: 'Nomor WA',
  category: 'Kelompok',
  source: 'Sumber',
  completedOrderCount: 'Pesanan Selesai',
  broadcastCount: 'Jumlah Pesan Massal',
  basePrice: 'Harga Dasar',
  role: 'Peran',
  isActive: 'Status Aktif',
};

function parseSnapshotPairs(raw: string): Array<{ key: string; value: string }> {
  if (!raw || !raw.trim()) return [];
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return [];
    const entries: Array<{ key: string; value: string }> = [];
    Object.entries(obj).forEach(([k, v]) => {
      if (v === null || v === undefined || v === '') return;
      if (k === 'password' || k === 'password_hash' || k === 'password_salt' || k === 'waGatewayToken') return;
      const label = FIELD_LABELS_ID[k] || k;
      let valStr = '';
      if (Array.isArray(v)) {
        valStr = `${v.length} item`;
      } else if (typeof v === 'object') {
        valStr = Object.values(v as Record<string, unknown>).join(', ');
      } else if (typeof v === 'boolean') {
        valStr = v ? 'Ya' : 'Tidak';
      } else {
        valStr = String(v);
      }
      if (valStr.length > 140) valStr = `${valStr.slice(0, 140)}…`;
      entries.push({ key: label, value: valStr });
    });
    return entries.slice(0, 14);
  } catch {
    return [{ key: 'Rekaman', value: raw.slice(0, 220) }];
  }
}

export const ActivityHistoryTab: React.FC<ActivityHistoryTabProps> = ({ history, session }) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return history.filter((item) => {
      if (actionFilter !== 'ALL' && item.action !== actionFilter) return false;
      if (!q) return true;
      return (
        item.actorName.toLowerCase().includes(q) ||
        item.entityLabel.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.changesDetail.toLowerCase().includes(q)
      );
    });
  }, [history, deferredSearch, actionFilter]);

  const paginated = useMemo(() => {
    if (pageSize === 'ALL') return filtered;
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const deletedCount = useMemo(() => history.filter((h) => h.action === 'DELETE').length, [history]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {isSuperAdmin ? 'Riwayat Aktivitas & Audit Perubahan (ActivityHistory)' : 'Riwayat Aktivitas & Perubahan Data'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Seluruh penambahan, perubahan, status pesanan, pembayaran, pesan massal, hingga data yang terhapus tercatat rapi di sini agar selalu bisa dipantau kembali.
          </p>
        </div>

        {deletedCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setActionFilter(actionFilter === 'DELETE' ? 'ALL' : 'DELETE');
              setPage(1);
            }}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              actionFilter === 'DELETE'
                ? 'bg-[#D91B24] text-white'
                : 'bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[#D91B24] dark:text-rose-300'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>Pantau Data Terhapus ({deletedCount})</span>
          </button>
        )}
      </div>

      {/* Bilah Pencarian & Filter */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8 relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama admin, kode pesanan, nomor WA, atau keterangan perubahan..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3.5 text-sm"
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs sm:text-sm font-semibold"
            >
              <option value="ALL">Semua Jenis Aktivitas ({history.length})</option>
              <option value="DELETE">Penghapusan Data</option>
              <option value="STATUS_CHANGE">Perubahan Tahap Pesanan</option>
              <option value="PAYMENT_UPDATE">Pembayaran &amp; Nota</option>
              <option value="CREATE">Penambahan Data Baru</option>
              <option value="UPDATE">Perubahan Data</option>
              <option value="BROADCAST">Pesan Massal</option>
              <option value="PROMOTE">Calon Naik Jadi Pelanggan</option>
              <option value="LOGIN">Masuk Akun</option>
              <option value="PASSWORD_SET">Kata Sandi</option>
            </select>
          </div>
        </div>
      </div>

      {/* Daftar Riwayat */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        {paginated.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-xs text-slate-500">
            <History className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-700" />
            <p className="font-bold text-slate-700 dark:text-slate-300">Belum ada catatan aktivitas yang sesuai.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginated.map((item) => {
              const meta = ACTION_META[item.action] || {
                label: item.action,
                badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
              };
              const entityLabel = ENTITY_LABELS[item.entityType] || item.entityType;
              const isExpanded = expandedId === item.id;
              const hasSnapshots = Boolean(item.beforeSnapshot || item.afterSnapshot);
              const beforePairs = isExpanded ? parseSnapshotPairs(item.beforeSnapshot) : [];
              const afterPairs = isExpanded ? parseSnapshotPairs(item.afterSnapshot) : [];

              return (
                <div key={item.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-lg px-2.5 py-0.5 font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold text-slate-600 dark:text-slate-300">
                          {entityLabel}
                        </span>
                        {item.entityLabel && (
                          <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300">
                            {item.entityLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {item.summary}
                      </p>
                      {item.changesDetail && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2">
                          <strong className="text-slate-800 dark:text-slate-100">Rincian Perubahan:</strong>{' '}
                          {item.changesDetail}
                        </p>
                      )}
                    </div>

                    <div className="sm:text-right shrink-0 space-y-1 text-xs">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{item.actorName}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateTimeId(item.timestamp)}
                      </p>
                      {hasSnapshots && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                        >
                          <span>{isExpanded ? 'Tutup Rekaman' : 'Lihat Rekaman Data'}</span>
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && hasSnapshots && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      {beforePairs.length > 0 && (
                        <div className="rounded-2xl border border-rose-200/70 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 p-3.5 space-y-1.5">
                          <p className="text-[11px] font-extrabold text-[#D91B24] dark:text-rose-300">
                            {item.action === 'DELETE' ? 'Rekaman Data Sebelum Dihapus' : 'Kondisi Sebelumnya'}
                          </p>
                          <dl className="space-y-1 text-xs">
                            {beforePairs.map((pair) => (
                              <div key={pair.key} className="flex justify-between gap-2">
                                <dt className="text-slate-500 dark:text-slate-400">{pair.key}</dt>
                                <dd className="font-semibold text-slate-800 dark:text-slate-100 text-right break-all">
                                  {pair.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}

                      {afterPairs.length > 0 && (
                        <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-1.5">
                          <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                            Kondisi Sesudahnya
                          </p>
                          <dl className="space-y-1 text-xs">
                            {afterPairs.map((pair) => (
                              <div key={pair.key} className="flex justify-between gap-2">
                                <dt className="text-slate-500 dark:text-slate-400">{pair.key}</dt>
                                <dd className="font-semibold text-slate-800 dark:text-slate-100 text-right break-all">
                                  {pair.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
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
