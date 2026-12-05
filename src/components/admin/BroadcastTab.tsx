import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppSettings, AuthSession, BroadcastLog, Lead, Order } from '../../types';
import {
  buildWaMeUrl,
  formatDateTimeId,
  formatRupiah,
  formatWaDisplay,
  normalizeWa,
} from '../../utils/formatters';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';
import { PercentBar, TextShimmer, TypingDots } from '../common/LoadingEffects';

interface BroadcastTabProps {
  orders: Order[];
  leads: Lead[];
  broadcastLogs: BroadcastLog[];
  settings: AppSettings;
  session: AuthSession;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

interface BroadcastTarget {
  key: string;
  name: string;
  waNumber: string;
  subtitle: string;
  leadId?: string;
}

const DEFAULT_CUSTOMER_TEMPLATES = [
  "Assalamu'alaikum Bapak/Ibu {nama},\nTerima kasih telah menjadi pelanggan setia *{brand}*. Bulan ini tersedia penawaran khusus cetak spanduk, buku agenda, dan cendera mata tumbler atau mug.\n\nBalas pesan ini jika ada kebutuhan cetak terbaru ya.",
  "Halo Bapak/Ibu {nama}, salam hangat dari *{brand}* ({kota}).\nKami siap membantu kebutuhan cetak brosur, stiker kemasan, maupun cendera mata acara berikutnya dengan harga khusus pelanggan tetap.",
];

const DEFAULT_PROSPECT_TEMPLATES = [
  "Assalamu'alaikum Bapak/Ibu {nama},\nPerkenalkan kami dari *{brand}* ({kota}) — Percetakan & Souvenir Custom (spanduk, buku, brosur, stiker, mug, tumbler, tas kain).\n\nJika instansi atau usaha Bapak/Ibu membutuhkan penawaran harga cetak rapi dan cepat, silakan balas pesan ini.",
  "Halo Bapak/Ibu {nama}, butuh percetakan atau cendera mata untuk acara di {kota}?\n*{brand}* melayani cetak satuan hingga partai besar dengan patokan harga jelas dan nota resmi.",
];

export const BroadcastTab: React.FC<BroadcastTabProps> = ({
  orders,
  leads,
  broadcastLogs,
  settings,
  session,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [audience, setAudience] = useState<'CUSTOMER' | 'PROSPECT'>('CUSTOMER');
  const [customerFilter, setCustomerFilter] = useState<'ALL' | 'LUNAS' | 'UNPAID'>('ALL');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const [selectedWaSet, setSelectedWaSet] = useState<Set<string>>(new Set());
  const [templates, setTemplates] = useState<string[]>(DEFAULT_CUSTOMER_TEMPLATES);
  const [delaySeconds, setDelaySeconds] = useState(4);

  const [showConfirm, setShowConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, success: 0, failed: 0 });
  const abortRef = useRef(false);

  const [showLeadModal, setShowLeadModal] = useState(false);
  const [leadTab, setLeadTab] = useState<'single' | 'bulk'>('single');
  const [singleName, setSingleName] = useState('');
  const [singleWa, setSingleWa] = useState('');
  const [singleCat, setSingleCat] = useState('Umum');
  const [singleNotes, setSingleNotes] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkCategory, setBulkCategory] = useState('Calon Pelanggan');

  const customerTargets = useMemo<BroadcastTarget[]>(() => {
    const map = new Map<
      string,
      { name: string; wa: string; count: number; total: number; hasUnpaid: boolean; hasLunas: boolean }
    >();
    for (const o of orders) {
      const wa = normalizeWa(o.customerWa);
      if (!wa) continue;
      const prev = map.get(wa);
      if (prev) {
        prev.count += 1;
        prev.total += o.grandTotal;
        if (o.paymentStatus === 'LUNAS') prev.hasLunas = true;
        else prev.hasUnpaid = true;
      } else {
        map.set(wa, {
          name: o.customerName,
          wa,
          count: 1,
          total: o.grandTotal,
          hasUnpaid: o.paymentStatus !== 'LUNAS',
          hasLunas: o.paymentStatus === 'LUNAS',
        });
      }
    }
    const result: BroadcastTarget[] = [];
    map.forEach((c) => {
      if (customerFilter === 'LUNAS' && !c.hasLunas) return;
      if (customerFilter === 'UNPAID' && !c.hasUnpaid) return;
      result.push({
        key: c.wa,
        name: c.name,
        waNumber: c.wa,
        subtitle: `${c.count} pesanan · Total ${formatRupiah(c.total)}`,
      });
    });
    return result;
  }, [orders, customerFilter]);

  const prospectTargets = useMemo<BroadcastTarget[]>(() => {
    return leads.map((l) => ({
      key: l.waNumber,
      name: l.name,
      waNumber: l.waNumber,
      subtitle: `${l.category} · ${l.source || 'Calon Pelanggan'}`,
      leadId: l.id,
    }));
  }, [leads]);

  const activeTargets = audience === 'CUSTOMER' ? customerTargets : prospectTargets;

  const filteredTargets = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return activeTargets;
    return activeTargets.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.waNumber.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q)
    );
  }, [activeTargets, deferredSearch]);

  const paginatedTargets = useMemo(() => {
    if (pageSize === 'ALL') return filteredTargets;
    const start = (page - 1) * pageSize;
    return filteredTargets.slice(start, start + pageSize);
  }, [filteredTargets, page, pageSize]);

  const selectedTargets = useMemo(
    () => activeTargets.filter((t) => selectedWaSet.has(t.waNumber)),
    [activeTargets, selectedWaSet]
  );

  const renderMessageFor = (target: BroadcastTarget, index: number) => {
    const validTemplates = templates.filter((t) => t.trim());
    const chosen = validTemplates.length > 0 ? validTemplates[index % validTemplates.length] : '';
    return chosen
      .replace(/\{nama\}/gi, target.name)
      .replace(/\{brand\}/gi, settings.businessName || 'Tarbiyah Printing')
      .replace(/\{kota\}/gi, settings.city || 'Makassar');
  };

  const previewTarget: BroadcastTarget = selectedTargets[0] ||
    filteredTargets[0] || {
      key: 'preview',
      name: 'Bapak/Ibu Ahmad',
      waNumber: '6281234567890',
      subtitle: 'Contoh pratinjau',
    };

  const switchAudience = (next: 'CUSTOMER' | 'PROSPECT') => {
    setAudience(next);
    setSelectedWaSet(new Set());
    setPage(1);
    setTemplates(next === 'CUSTOMER' ? DEFAULT_CUSTOMER_TEMPLATES : DEFAULT_PROSPECT_TEMPLATES);
  };

  const toggleSelect = (wa: string) => {
    setSelectedWaSet((prev) => {
      const next = new Set(prev);
      if (next.has(wa)) next.delete(wa);
      else next.add(wa);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allSelected = filteredTargets.length > 0 && filteredTargets.every((t) => selectedWaSet.has(t.waNumber));
    setSelectedWaSet((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        filteredTargets.forEach((t) => next.delete(t.waNumber));
      } else {
        filteredTargets.forEach((t) => next.add(t.waNumber));
      }
      return next;
    });
  };

  const handleStartBroadcast = async () => {
    if (selectedTargets.length === 0) {
      onNotify('Pilih minimal satu kontak penerima terlebih dahulu.', 'error');
      return;
    }
    setShowConfirm(false);
    setSending(true);
    abortRef.current = false;

    let successCount = 0;
    let failedCount = 0;
    setProgress({ current: 0, total: selectedTargets.length, success: 0, failed: 0 });

    for (let i = 0; i < selectedTargets.length; i++) {
      if (abortRef.current) break;
      const target = selectedTargets[i];
      const msg = renderMessageFor(target, i);
      const res = await api.sendWhatsApp(session, {
        targetWa: target.waNumber,
        message: msg,
      });

      if (res.ok) {
        successCount++;
      } else {
        failedCount++;
        if (res.gatewayNotConfigured) {
          onNotify(res.error || 'Pengiriman otomatis belum diaktifkan.', 'error');
          setProgress({ current: i + 1, total: selectedTargets.length, success: successCount, failed: failedCount });
          break;
        }
      }
      setProgress({ current: i + 1, total: selectedTargets.length, success: successCount, failed: failedCount });

      if (i < selectedTargets.length - 1 && !abortRef.current) {
        await new Promise((r) => setTimeout(r, Math.max(1, delaySeconds) * 1000));
      }
    }

    await api.logBroadcastLocal(session, {
      audience,
      targetCount: selectedTargets.length,
      successCount,
      failedCount,
      templatePreview: templates[0] || '',
    });

    setSending(false);
    onRefresh();
    if (successCount > 0) {
      onNotify(`Pengiriman selesai: ${successCount} terkirim, ${failedCount} gagal.`);
    }
  };

  const handleSaveSingleLead = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: singleName,
      waNumber: singleWa,
      category: singleCat,
      notes: singleNotes,
    };
    setSingleName('');
    setSingleWa('');
    setSingleNotes('');
    setShowLeadModal(false);

    void onRunBackground({
      label: `Menyimpan kontak ${payload.name}...`,
      doneLabel: `Kontak ${payload.name} berhasil ditambahkan`,
      task: () => api.saveLead(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleSaveBulkLeads = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: Array<{ name: string; waNumber: string; category?: string }> = [];
    for (const line of lines) {
      const parts = line.split(/[,;\t|]+/).map((p) => p.trim());
      if (parts.length >= 2) {
        const waCandidate = normalizeWa(parts[1]).length >= 10 ? parts[1] : parts[0];
        const nameCandidate = waCandidate === parts[1] ? parts[0] : parts[1];
        parsed.push({ name: nameCandidate || 'Calon Pelanggan', waNumber: waCandidate, category: bulkCategory });
      } else if (normalizeWa(parts[0]).length >= 10) {
        parsed.push({ name: 'Calon Pelanggan', waNumber: parts[0], category: bulkCategory });
      }
    }

    if (parsed.length === 0) {
      onNotify('Tidak ditemukan nomor WhatsApp yang sesuai. Format: Nama, 0812xxxxxxxx per baris.', 'error');
      return;
    }

    const cat = bulkCategory;
    setBulkText('');
    setShowLeadModal(false);

    void onRunBackground({
      label: `Menambahkan ${parsed.length} kontak calon pelanggan...`,
      doneLabel: `Daftar calon pelanggan berhasil disimpan`,
      task: () => api.bulkSaveLeads(session, parsed, cat),
      onSuccess: (res) => {
        onRefresh();
        onNotify(`${res.added.length} kontak ditambahkan (${res.skipped} ganda/tidak sesuai dilewati).`);
      },
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBulkText(String(reader.result || ''));
      setLeadTab('bulk');
    };
    reader.readAsText(file);
  };

  const handleDeleteLead = (leadId: string) => {
    void onRunBackground({
      label: 'Menghapus kontak calon pelanggan...',
      doneLabel: 'Kontak calon pelanggan telah dihapus',
      task: () => api.deleteLead(session, leadId),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const progressPercent = progress.total ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {isSuperAdmin ? 'Broadcast Customer & Calon Customer' : 'Siaran Pesan Pelanggan & Calon Pelanggan'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Variasi pesan bergilir dengan jeda aman, bisa dikirim otomatis maupun lewat WhatsApp langsung per kontak.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800 self-start">
          <button
            type="button"
            onClick={() => switchAudience('CUSTOMER')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              audience === 'CUSTOMER' ? 'bg-[#1E2D7D] text-white' : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Pelanggan ({customerTargets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => switchAudience('PROSPECT')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              audience === 'PROSPECT' ? 'bg-[#D91B24] text-white' : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Calon Pelanggan ({prospectTargets.length})</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama atau nomor WhatsApp..."
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3 text-sm"
              />
            </div>

            {audience === 'CUSTOMER' ? (
              <select
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value as 'ALL' | 'LUNAS' | 'UNPAID')}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold"
              >
                <option value="ALL">Semua Pelanggan</option>
                <option value="LUNAS">Pernah Lunas</option>
                <option value="UNPAID">Masih DP / Belum Bayar</option>
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setShowLeadModal(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3.5 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Calon Pelanggan</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={filteredTargets.length > 0 && filteredTargets.every((t) => selectedWaSet.has(t.waNumber))}
                onChange={toggleSelectAllFiltered}
                className="h-4 w-4 rounded accent-[#1E2D7D]"
              />
              <span>Pilih semua ({filteredTargets.length})</span>
            </label>
            <span className="font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
              {selectedTargets.length} kontak dipilih
            </span>
          </div>

          {paginatedTargets.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Belum ada daftar kontak pada kategori ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedTargets.map((target, idx) => {
                const checked = selectedWaSet.has(target.waNumber);
                const msg = renderMessageFor(target, idx);
                return (
                  <div key={target.key} className="py-3 flex items-center justify-between gap-3">
                    <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(target.waNumber)}
                        className="h-4 w-4 rounded accent-[#1E2D7D] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{target.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {formatWaDisplay(target.waNumber)} · {target.subtitle}
                        </p>
                      </div>
                    </label>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(msg);
                          onNotify(`Pesan untuk ${target.name} berhasil disalin.`);
                        }}
                        title="Salin pesan"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1E2D7D] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <a
                        href={buildWaMeUrl(target.waNumber, msg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Buka WhatsApp"
                        className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                      >
                        <span>WhatsApp</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      {target.leadId && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLead(target.leadId!)}
                          title="Hapus kontak"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:text-[#D91B24] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <PaginationBar
            totalItems={filteredTargets.length}
            currentPage={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Variasi Pola Pesan Bergilir
              </h3>
              <button
                type="button"
                onClick={() => setTemplates((prev) => [...prev, ''])}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Variasi
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Gunakan kata kunci <code className="font-mono text-[#D91B24]">{'{nama}'}</code>,{' '}
              <code className="font-mono text-[#D91B24]">{'{brand}'}</code>, dan{' '}
              <code className="font-mono text-[#D91B24]">{'{kota}'}</code>. Setiap variasi pesan otomatis bergantian untuk penerima berikutnya.
            </p>

            <div className="space-y-3">
              {templates.map((tpl, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-400">
                    <span>Variasi Pesan #{i + 1}</span>
                    {templates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setTemplates((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-rose-500 hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    value={tpl}
                    onChange={(e) =>
                      setTemplates((prev) => prev.map((val, idx) => (idx === i ? e.target.value : val)))
                    }
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs sm:text-sm leading-relaxed"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4 space-y-1.5">
              <p className="text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300">
                Pratinjau Pesan ({previewTarget.name})
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                {renderMessageFor(previewTarget, 0)}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Jeda Aman Antar Pesan
              </label>
              <select
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(Number(e.target.value))}
                className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold tabular-nums"
              >
                <option value={2}>2 detik</option>
                <option value={4}>4 detik (Disarankan)</option>
                <option value={6}>6 detik (Lebih Aman)</option>
                <option value={10}>10 detik</option>
              </select>
            </div>

            {sending ? (
              <div className="rounded-2xl bg-[#1E2D7D]/10 dark:bg-blue-950/50 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-[#1E2D7D] dark:text-blue-200">
                  <span className="inline-flex items-center gap-2">
                    <TypingDots className="text-[#1E2D7D] dark:text-blue-300" />
                    <TextShimmer>
                      Mengirim {progress.current} dari {progress.total}
                    </TextShimmer>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      abortRef.current = true;
                    }}
                    className="text-[#D91B24] underline cursor-pointer"
                  >
                    Hentikan
                  </button>
                </div>
                <PercentBar percent={progressPercent} />
                <p className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  Berhasil: {progress.success} · Gagal: {progress.failed}
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={selectedTargets.length === 0}
                onClick={() => setShowConfirm(true)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-5 py-3 text-sm font-bold text-white hover:bg-[#B5151D] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>Kirim Pesan Massal ({selectedTargets.length})</span>
              </button>
            )}
          </div>

          {broadcastLogs.length > 0 && (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Riwayat Pengiriman Terbaru</h3>
              <div className="space-y-2.5">
                {broadcastLogs.slice(0, 5).map((log) => (
                  <div
                    key={log.id}
                    className="text-xs border-b last:border-b-0 border-slate-100 dark:border-slate-800 pb-2.5 last:pb-0"
                  >
                    <div className="flex justify-between font-semibold text-slate-800 dark:text-slate-200">
                      <span>{log.audience === 'CUSTOMER' ? 'Siaran Pelanggan' : 'Siaran Calon Pelanggan'}</span>
                      <span className="tabular-nums text-emerald-600">
                        {log.successCount}/{log.targetCount} terkirim
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {log.sentBy} · {formatDateTimeId(log.sentAt)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Konfirmasi */}
      <AnimatePresence>
        {showConfirm && (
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
              className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Konfirmasi Pengiriman Pesan
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Pastikan isi pesan dan daftar tujuan sudah tepat sebelum pengiriman dimulai.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Tujuan</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Penerima</span>
                  <span className="font-bold text-[#1E2D7D] dark:text-blue-300">{selectedTargets.length} nomor WA</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Variasi Pesan</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {templates.filter((t) => t.trim()).length} variasi
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Perkiraan Waktu</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    ± {Math.max(1, (selectedTargets.length - 1) * delaySeconds)} detik
                  </span>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfirm(false)}
                  className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartBroadcast()}
                  className="flex-1 h-11 rounded-xl bg-[#D91B24] text-sm font-bold text-white hover:bg-[#B5151D] cursor-pointer"
                >
                  Mulai Kirim Sekarang
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Tambah Calon Pelanggan */}
      <AnimatePresence>
        {showLeadModal && (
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
              className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Tambah Daftar Calon Pelanggan
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLeadModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setLeadTab('single')}
                    className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      leadTab === 'single' ? 'bg-white dark:bg-slate-900 text-[#1E2D7D] dark:text-white shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Catat Satuan
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeadTab('bulk')}
                    className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      leadTab === 'bulk' ? 'bg-white dark:bg-slate-900 text-[#1E2D7D] dark:text-white shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Tempel Banyak / Unggah Daftar
                  </button>
                </div>

                {leadTab === 'single' ? (
                  <form onSubmit={handleSaveSingleLead} className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">Nama / Instansi *</label>
                      <input
                        type="text"
                        required
                        value={singleName}
                        onChange={(e) => setSingleName(e.target.value)}
                        placeholder="Contoh: Panitia Seminar FKIP"
                        className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Nomor WhatsApp *</label>
                        <input
                          type="tel"
                          required
                          value={singleWa}
                          onChange={(e) => setSingleWa(e.target.value)}
                          placeholder="0812xxxxxxxx"
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Kelompok</label>
                        <input
                          type="text"
                          value={singleCat}
                          onChange={(e) => setSingleCat(e.target.value)}
                          placeholder="Sekolah / UMKM"
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Catatan</label>
                      <input
                        type="text"
                        value={singleNotes}
                        onChange={(e) => setSingleNotes(e.target.value)}
                        placeholder="Kebutuhan cetak yang diminati..."
                        className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                    >
                      <span>Simpan Kontak</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSaveBulkLeads} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold">Daftar Kontak (1 baris = Nama, Nomor WA)</label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer hover:underline">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Pilih Berkas Daftar</span>
                        <input type="file" accept=".csv,.txt" onChange={handleFileImport} className="hidden" />
                      </label>
                    </div>
                    <textarea
                      rows={6}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={'SDIT Al-Azhar, 081234567891\nUMKM Kue Makmur, 085211223344\n082199887766'}
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs"
                    />
                    <div>
                      <label className="block text-xs font-bold mb-1">Kelompok Bawaan</label>
                      <input
                        type="text"
                        value={bulkCategory}
                        onChange={(e) => setBulkCategory(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                    >
                      <span>Simpan Semua Kontak</span>
                    </button>
                  </form>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
