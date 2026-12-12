import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudCog,
  FileText,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AuthSession,
  BroadcastJob,
  BroadcastJobStatus,
  BroadcastLog,
  BroadcastQueueItem,
} from '../../types';
import {
  formatClockTimeId,
  formatDateTimeId,
  formatNumber,
  formatWaDisplay,
} from '../../utils/formatters';
import { api } from '../../services/api';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';
import { PercentBar, TextShimmer, TypingDots } from '../common/LoadingEffects';

interface BroadcastHistoryTabProps {
  jobs: BroadcastJob[];
  legacyLogs: BroadcastLog[];
  session: AuthSession;
  onJobsSync: (jobs: BroadcastJob[]) => void;
  onOpenNewBroadcast: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRefresh: () => void;
}

function formatDelayShort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s} detik`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} jam`);
  if (m > 0) parts.push(`${m} menit`);
  if (rem > 0 && h === 0) parts.push(`${rem} detik`);
  return parts.join(' ');
}

function getJobStatusMeta(status: BroadcastJobStatus) {
  switch (status) {
    case 'RUNNING':
      return {
        label: 'Sedang Berjalan',
        badge: 'bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300 border border-blue-200 dark:border-blue-800',
      };
    case 'PAUSED':
      return {
        label: 'Dijeda',
        badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
      };
    case 'COMPLETED':
      return {
        label: 'Selesai',
        badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800',
      };
    case 'CANCELLED':
      return {
        label: 'Dibatalkan',
        badge: 'bg-rose-50 dark:bg-rose-950/60 text-[#D91B24] dark:text-rose-300 border border-rose-200 dark:border-rose-800',
      };
    default:
      return {
        label: 'Gagal',
        badge: 'bg-rose-50 dark:bg-rose-950/60 text-[#D91B24] dark:text-rose-300 border border-rose-200 dark:border-rose-800',
      };
  }
}

export const BroadcastHistoryTab: React.FC<BroadcastHistoryTabProps> = ({
  jobs,
  legacyLogs,
  session,
  onJobsSync,
  onOpenNewBroadcast,
  onNotify,
  onRefresh,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const [refreshing, setRefreshing] = useState(false);
  const [busyJobId, setBusyJobId] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const [expandedJobId, setExpandedJobId] = useState('');
  const [detailItemsMap, setDetailItemsMap] = useState<Record<string, BroadcastQueueItem[]>>({});
  const [loadingDetailId, setLoadingDetailId] = useState('');

  const hasActiveJob = useMemo(
    () => jobs.some((j) => j.status === 'RUNNING' || j.status === 'PAUSED'),
    [jobs]
  );
  const hasRunningJob = useMemo(() => jobs.some((j) => j.status === 'RUNNING'), [jobs]);

  const syncJobs = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await api.getBroadcastJobs(session);
      onJobsSync(res.jobs || []);
      if (expandedJobId) {
        const det = await api.getBroadcastJobDetail(session, expandedJobId);
        setDetailItemsMap((prev) => ({ ...prev, [expandedJobId]: det.items || [] }));
      }
    } catch (err) {
      if (!silent) {
        onNotify(err instanceof Error ? err.message : 'Gagal memperbarui progres broadcast.', 'error');
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  };

  // Auto-poll setiap 5 detik saat ada antrean broadcast aktif agar progres real-time
  useEffect(() => {
    if (!hasRunningJob) return;
    const timer = window.setInterval(() => {
      void syncJobs(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [hasRunningJob, expandedJobId, session]);

  const handleToggleDetail = async (jobId: string) => {
    if (expandedJobId === jobId) {
      setExpandedJobId('');
      return;
    }
    setExpandedJobId(jobId);
    setLoadingDetailId(jobId);
    try {
      const res = await api.getBroadcastJobDetail(session, jobId);
      setDetailItemsMap((prev) => ({ ...prev, [jobId]: res.items || [] }));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat rincian penerima broadcast.', 'error');
    } finally {
      setLoadingDetailId('');
    }
  };

  const handlePause = async (job: BroadcastJob) => {
    setBusyJobId(job.id);
    onJobsSync(jobs.map((j) => (j.id === job.id ? { ...j, status: 'PAUSED' } : j)));
    try {
      const res = await api.pauseBroadcastJob(session, job.id);
      if (res.job) {
        onJobsSync(jobs.map((j) => (j.id === job.id ? res.job : j)));
      }
      onNotify(`Broadcast "${job.title}" dijeda. Anda bisa melanjutkannya kapan saja.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menjeda broadcast.', 'error');
      void syncJobs(true);
    } finally {
      setBusyJobId('');
    }
  };

  const handleResume = async (job: BroadcastJob) => {
    setBusyJobId(job.id);
    onJobsSync(jobs.map((j) => (j.id === job.id ? { ...j, status: 'RUNNING' } : j)));
    try {
      const res = await api.resumeBroadcastJob(session, job.id);
      if (res.job) {
        onJobsSync(jobs.map((j) => (j.id === job.id ? res.job : j)));
      }
      onNotify(
        isSuperAdmin
          ? `Broadcast "${job.title}" dilanjutkan secara otomatis di server.`
          : `Pengiriman "${job.title}" dilanjutkan secara otomatis.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal melanjutkan broadcast.', 'error');
      void syncJobs(true);
    } finally {
      setBusyJobId('');
    }
  };

  const handleCancel = async (job: BroadcastJob) => {
    setBusyJobId(job.id);
    setConfirmCancelId('');
    onJobsSync(jobs.map((j) => (j.id === job.id ? { ...j, status: 'CANCELLED' } : j)));
    try {
      const res = await api.cancelBroadcastJob(session, job.id);
      if (res.job) {
        onJobsSync(jobs.map((j) => (j.id === job.id ? res.job : j)));
      }
      onNotify(`Broadcast "${job.title}" telah dibatalkan.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membatalkan broadcast.', 'error');
      void syncJobs(true);
    } finally {
      setBusyJobId('');
    }
  };

  const handleDelete = async (job: BroadcastJob) => {
    setBusyJobId(job.id);
    setConfirmDeleteId('');
    onJobsSync(jobs.filter((j) => j.id !== job.id));
    try {
      await api.deleteBroadcastJob(session, job.id);
      onNotify('Riwayat broadcast berhasil dihapus.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus riwayat broadcast.', 'error');
      void syncJobs(true);
    } finally {
      setBusyJobId('');
    }
  };

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === 'RUNNING' || j.status === 'PAUSED'),
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return jobs.filter((job) => {
      if (statusFilter === 'ACTIVE' && job.status !== 'RUNNING' && job.status !== 'PAUSED') return false;
      if (statusFilter === 'COMPLETED' && job.status !== 'COMPLETED') return false;
      if (statusFilter === 'CANCELLED' && job.status !== 'CANCELLED' && job.status !== 'FAILED') return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.templatePreview.toLowerCase().includes(q) ||
        job.createdBy.toLowerCase().includes(q) ||
        job.id.toLowerCase().includes(q)
      );
    });
  }, [jobs, statusFilter, deferredSearch]);

  const paginatedJobs = useMemo(() => {
    if (pageSize === 'ALL') return filteredJobs;
    const start = (page - 1) * pageSize;
    return filteredJobs.slice(start, start + pageSize);
  }, [filteredJobs, page, pageSize]);

  const summaryStats = useMemo(() => {
    const totalJobs = jobs.length;
    const totalSent = jobs.reduce((sum, j) => sum + Number(j.successCount || 0), 0);
    const totalFailed = jobs.reduce((sum, j) => sum + Number(j.failedCount || 0), 0);
    return { totalJobs, totalSent, totalFailed, activeCount: activeJobs.length };
  }, [jobs, activeJobs.length]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Riwayat &amp; Progres Broadcast
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Pantau antrean pengiriman WhatsApp secara real-time. Pengiriman berjalan otomatis di server sehingga tetap tersambung 100% walaupun tab browser ditutup.'
              : 'Pantau perkembangan pengiriman pesan WhatsApp secara langsung. Pengiriman tetap berjalan otomatis walaupun halaman ditutup.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void syncJobs(false)}
            className="h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewBroadcast}
            className="h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D91B24] px-4 text-xs font-bold text-white hover:bg-[#B5151D] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Buat Broadcast Baru</span>
          </button>
        </div>
      </div>

      {/* Ringkasan KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Sedang Aktif / Dijeda</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
            {formatNumber(summaryStats.activeCount)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Kampanye</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatNumber(summaryStats.totalJobs)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pesan Berhasil</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatNumber(summaryStats.totalSent)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pesan Gagal</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
            {formatNumber(summaryStats.totalFailed)}
          </p>
        </div>
      </div>

      {/* Antrean Aktif (RUNNING / PAUSED) */}
      {hasActiveJob && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <CloudCog className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
              <span>Antrean Broadcast Aktif (Berjalan Otomatis di Server)</span>
            </h3>
            {hasRunningJob && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1E2D7D] dark:text-blue-300">
                <TypingDots className="text-[#1E2D7D] dark:text-blue-300" />
                <span>Sinkronisasi otomatis setiap 5 detik</span>
              </span>
            )}
          </div>

          <div className="space-y-3">
            {activeJobs.map((job) => {
              const meta = getJobStatusMeta(job.status);
              const pct = job.totalCount > 0 ? Math.min(100, Math.round((job.sentCount / job.totalCount) * 100)) : 0;
              const isBusy = busyJobId === job.id;
              return (
                <div
                  key={job.id}
                  className="rounded-3xl border border-[#1E2D7D]/25 dark:border-blue-800/70 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {job.audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{job.id}</span>
                      </div>
                      <h4 className="text-base font-extrabold text-slate-900 dark:text-white break-words">
                        {job.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Dibuat oleh <strong>{job.createdBy}</strong> · Mulai {formatDateTimeId(job.startedAt)} · Perkiraan selesai{' '}
                        <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                          {formatClockTimeId(job.estimatedFinishAt)}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {job.status === 'RUNNING' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePause(job)}
                          className="h-10 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-60 cursor-pointer"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          <span>Jeda (Pause)</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResume(job)}
                          className="h-10 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Lanjutkan</span>
                        </button>
                      )}

                      {confirmCancelId === job.id ? (
                        <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2.5 h-10">
                          <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Batalkan?</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleCancel(job)}
                            className="rounded-lg bg-[#D91B24] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId('')}
                            className="rounded-lg bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Tidak
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmCancelId(job.id)}
                          className="h-10 inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 text-xs font-bold text-[#D91B24] dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 disabled:opacity-60 cursor-pointer"
                        >
                          <Square className="h-3.5 w-3.5" />
                          <span>Batalkan</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="font-bold text-[#1E2D7D] dark:text-blue-300">
                        Progres: {formatNumber(job.sentCount)} / {formatNumber(job.totalCount)} penerima ({pct}%)
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Berhasil: <strong className="text-emerald-600">{job.successCount}</strong> · Gagal:{' '}
                        <strong className="text-[#D91B24]">{job.failedCount}</strong> · Menunggu:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {Math.max(0, job.totalCount - job.sentCount)}
                        </strong>{' '}
                        · Jeda: <strong>{formatDelayShort(job.delaySeconds)}</strong>
                      </span>
                    </div>
                    <PercentBar percent={pct} compact />
                    {job.lastError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        Catatan terakhir: {job.lastError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>
                        {isSuperAdmin
                          ? 'Aman jika tab ditutup — server otomatis melanjutkan antrean sampai selesai.'
                          : 'Aman jika halaman ditutup — pengiriman tetap berjalan otomatis sampai selesai.'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggleDetail(job.id)}
                      className="inline-flex items-center gap-1 font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                    >
                      <span>{expandedJobId === job.id ? 'Tutup Rincian Penerima' : 'Lihat Rincian Penerima'}</span>
                      {expandedJobId === job.id ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {expandedJobId === job.id && (
                    <QueueDetailTable
                      items={detailItemsMap[job.id] || []}
                      loading={loadingDetailId === job.id}
                      isSuperAdmin={isSuperAdmin}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter & Daftar Semua Riwayat Broadcast */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari judul broadcast, cuplikan pesan, atau pembuat..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'ALL', label: `Semua (${jobs.length})` },
                { id: 'ACTIVE', label: `Aktif (${activeJobs.length})` },
                {
                  id: 'COMPLETED',
                  label: `Selesai (${jobs.filter((j) => j.status === 'COMPLETED').length})`,
                },
                {
                  id: 'CANCELLED',
                  label: `Dibatalkan (${jobs.filter((j) => j.status === 'CANCELLED' || j.status === 'FAILED').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#1E2D7D] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {paginatedJobs.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Send className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-700" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
              Belum ada riwayat broadcast yang sesuai.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Setiap broadcast yang dijalankan akan tercatat lengkap di sini beserta progres dan status per penerima.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedJobs.map((job) => {
              const meta = getJobStatusMeta(job.status);
              const pct = job.totalCount > 0 ? Math.min(100, Math.round((job.sentCount / job.totalCount) * 100)) : 0;
              const isExpanded = expandedJobId === job.id;
              const isBusy = busyJobId === job.id;

              return (
                <div key={job.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          <span>{job.audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}</span>
                        </span>
                        {job.mediaName && (
                          <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                            <FileText className="h-3 w-3" />
                            <span className="truncate max-w-[160px]">{job.mediaName}</span>
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white break-words">
                        {job.title}
                      </h4>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {job.templatePreview || '(Lampiran berkas tanpa teks tambahan)'}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Mulai: {formatDateTimeId(job.startedAt)}
                        </span>
                        <span>
                          {job.completedAt
                            ? `Selesai: ${formatDateTimeId(job.completedAt)}`
                            : `Est. selesai: ${formatDateTimeId(job.estimatedFinishAt)}`}
                        </span>
                        <span>Jeda: {formatDelayShort(job.delaySeconds)}</span>
                        <span>Oleh: {job.createdBy}</span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-2.5 shrink-0">
                      <div className="lg:text-right tabular-nums space-y-0.5">
                        <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                          {formatNumber(job.sentCount)} / {formatNumber(job.totalCount)} ({pct}%)
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="text-emerald-600 font-bold">{job.successCount} berhasil</span>
                          {' · '}
                          <span className="text-[#D91B24] font-bold">{job.failedCount} gagal</span>
                          {job.status !== 'CANCELLED' && job.totalCount > job.sentCount
                            ? ` · ${job.totalCount - job.sentCount} antre`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.status === 'RUNNING' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePause(job)}
                            className="h-9 inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 text-xs font-bold text-white hover:bg-amber-600 cursor-pointer"
                          >
                            <Pause className="h-3.5 w-3.5" />
                            <span>Jeda</span>
                          </button>
                        )}
                        {job.status === 'PAUSED' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleResume(job)}
                            className="h-9 inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Lanjutkan</span>
                          </button>
                        )}
                        {(job.status === 'RUNNING' || job.status === 'PAUSED') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleCancel(job)}
                            className="h-9 inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 px-3 text-xs font-bold text-[#D91B24] dark:text-rose-300 cursor-pointer"
                          >
                            <Square className="h-3.5 w-3.5" />
                            <span>Batalkan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleToggleDetail(job.id)}
                          className="h-9 inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
                        >
                          <span>Rincian</span>
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>

                        {job.status !== 'RUNNING' && (
                          confirmDeleteId === job.id ? (
                            <div className="inline-flex items-center gap-1 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2 h-9">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(job)}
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
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(job.id)}
                              aria-label="Hapus riwayat broadcast"
                              className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <QueueDetailTable
                      items={detailItemsMap[job.id] || []}
                      loading={loadingDetailId === job.id}
                      isSuperAdmin={isSuperAdmin}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        <PaginationBar
          totalItems={filteredJobs.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Catatan Riwayat Broadcast Lama (jika ada) */}
      {legacyLogs.length > 0 && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Arsip Ringkas Pengiriman Sebelumnya ({legacyLogs.length})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {legacyLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    {log.audience === 'CUSTOMER' ? 'Broadcast Pelanggan' : 'Broadcast Calon Pelanggan'} · {log.sentBy}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-xl">
                    {log.templatePreview}
                  </p>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <p className="font-mono font-bold text-emerald-600">
                    {log.successCount}/{log.targetCount} terkirim
                  </p>
                  <p className="text-[11px] text-slate-400">{formatDateTimeId(log.sentAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const QueueDetailTable: React.FC<{
  items: BroadcastQueueItem[];
  loading: boolean;
  isSuperAdmin: boolean;
}> = ({ items, loading, isSuperAdmin }) => {
  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 flex items-center gap-2 text-xs text-slate-500">
        <TypingDots className="text-[#1E2D7D]" />
        <TextShimmer>Memuat rincian penerima...</TextShimmer>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 text-xs text-slate-500">
        Rincian penerima tidak tersedia untuk riwayat ini.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <th className="py-2 px-3 font-bold">#</th>
            <th className="py-2 px-3 font-bold">Penerima</th>
            <th className="py-2 px-3 font-bold">Nomor WA</th>
            <th className="py-2 px-3 font-bold">Status</th>
            <th className="py-2 px-3 font-bold">Waktu Kirim</th>
            <th className="py-2 px-3 font-bold">Keterangan</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
          {items.map((item, idx) => (
            <tr key={item.id}>
              <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">{idx + 1}</td>
              <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">{item.recipientName}</td>
              <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                {formatWaDisplay(item.waNumber)}
              </td>
              <td className="py-2 px-3 whitespace-nowrap">
                {item.status === 'SENT' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    Terkirim
                  </span>
                ) : item.status === 'FAILED' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 text-[10px] font-bold text-[#D91B24] dark:text-rose-300">
                    <XCircle className="h-3 w-3" />
                    Gagal
                  </span>
                ) : item.status === 'CANCELLED' ? (
                  <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-400">
                    Dibatalkan
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    <Clock className="h-3 w-3" />
                    Menunggu
                  </span>
                )}
              </td>
              <td className="py-2 px-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                {item.sentAt ? formatDateTimeId(item.sentAt) : '-'}
              </td>
              <td className="py-2 px-3 text-[11px] text-slate-500 dark:text-slate-400">
                {(() => {
                  const rawInfo = String(item.info || '').trim();
                  if (!rawInfo) {
                    return item.status === 'SENT' ? (isSuperAdmin ? 'Sukses via WapiSender' : 'Terkirim') : '-';
                  }
                  if (!isSuperAdmin && /wapisender|gateway|api key|device key|webhook|code\.gs/i.test(rawInfo)) {
                    return item.status === 'SENT' ? 'Terkirim' : 'Gagal terkirim';
                  }
                  return rawInfo;
                })()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
