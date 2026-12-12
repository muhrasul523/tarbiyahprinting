import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Paperclip,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminBootstrapData,
  AppSettings,
  AuthSession,
  BroadcastJob,
  BroadcastLog,
  Customer,
  Gender,
  Lead,
  Order,
} from '../../types';
import {
  buildWaMeUrl,
  formatClockTimeId,
  formatDateTimeId,
  formatGenderLabel,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  normalizeWa,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../../utils/formatters';
import {
  downloadLeadsExcelTemplate,
  parseExcelLeadsFile,
  parsePastedLeadsText,
} from '../../utils/excelLeads';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';
import { PercentBar, TextShimmer, TypingDots } from '../common/LoadingEffects';

interface BroadcastTabProps {
  orders: Order[];
  customers: Customer[];
  leads: Lead[];
  broadcastLogs: BroadcastLog[];
  broadcastJobs?: BroadcastJob[];
  settings: AppSettings;
  session: AuthSession;
  onRefresh: () => void;
  onOptimisticPatch?: (updater: (prev: AdminBootstrapData) => AdminBootstrapData) => void;
  onOpenHistory?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

interface BroadcastTarget {
  key: string;
  name: string;
  gender: Gender;
  waNumber: string;
  broadcastCount: number;
  subtitle: string;
  leadId?: string;
}

const DEFAULT_CUSTOMER_TEMPLATES = [
  "Assalamu'alaikum {sapaan} {nama},\nTerima kasih telah menjadi pelanggan setia *{brand}*. Bulan ini tersedia penawaran khusus cetak spanduk, buku agenda, dan cendera mata tumbler atau mug.\n\nBalas pesan ini jika ada kebutuhan cetak terbaru ya.",
  "Halo {sapaan} {nama}, salam hangat dari *{brand}* ({kota}).\nKami siap membantu kebutuhan cetak brosur, stiker kemasan, maupun cendera mata acara berikutnya dengan harga khusus pelanggan tetap.",
];

const DEFAULT_PROSPECT_TEMPLATES = [
  "Assalamu'alaikum {sapaan} {nama},\nPerkenalkan kami dari *{brand}* ({kota}) — Percetakan & Souvenir Custom (spanduk, buku, brosur, stiker, mug, tumbler, tas kain).\n\nJika instansi atau usaha {sapaan} membutuhkan penawaran harga cetak rapi dan cepat, silakan balas pesan ini.",
  "Halo {sapaan} {nama}, butuh percetakan atau cendera mata untuk acara di {kota}?\n*{brand}* melayani cetak satuan hingga partai besar dengan patokan harga jelas dan nota resmi.",
];

function getSapaan(gender: Gender): string {
  if (gender === 'LAKI_LAKI') return 'Bapak';
  if (gender === 'PEREMPUAN') return 'Ibu';
  return 'Bapak/Ibu';
}

interface BroadcastAttachment {
  base64: string;
  filename: string;
  mimetype: string;
  size: number;
  isImage: boolean;
}

const MAX_BROADCAST_FILE_BYTES = 4 * 1024 * 1024; // 4 MB aman untuk GAS + WapiSender

const DELAY_PRESETS: Array<{ value: string; label: string; seconds: number }> = [
  { value: '5', label: '5 detik', seconds: 5 },
  { value: '15', label: '15 detik', seconds: 15 },
  { value: '30', label: '30 detik', seconds: 30 },
  { value: '60', label: '1 menit', seconds: 60 },
  { value: '120', label: '2 menit', seconds: 120 },
  { value: '180', label: '3 menit', seconds: 180 },
  { value: '240', label: '4 menit', seconds: 240 },
  { value: '300', label: '5 menit', seconds: 300 },
  { value: '600', label: '10 menit', seconds: 600 },
  { value: '900', label: '15 menit', seconds: 900 },
  { value: '1800', label: '30 menit', seconds: 1800 },
  { value: '3600', label: '60 menit (1 jam)', seconds: 3600 },
];

function formatDurationLabel(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) return `${sec} detik`;
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (mins > 0) parts.push(`${mins} menit`);
  if (remSec > 0 && hours === 0) parts.push(`${remSec} detik`);
  return parts.join(' ');
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BroadcastTab: React.FC<BroadcastTabProps> = ({
  orders,
  customers,
  leads,
  broadcastLogs,
  broadcastJobs = [],
  settings,
  session,
  onRefresh,
  onOptimisticPatch,
  onOpenHistory,
  onNotify,
  onRunBackground,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [audience, setAudience] = useState<'CUSTOMER' | 'PROSPECT'>('CUSTOMER');
  const [customerFilter, setCustomerFilter] = useState<'ALL' | 'COMPLETED' | 'NEVER_SENT'>('ALL');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const [selectedWaSet, setSelectedWaSet] = useState<Set<string>>(new Set());
  const [templates, setTemplates] = useState<string[]>(DEFAULT_CUSTOMER_TEMPLATES);
  const [delayPreset, setDelayPreset] = useState<string>('60');
  const [customDelayValue, setCustomDelayValue] = useState<number>(2);
  const [customDelayUnit, setCustomDelayUnit] = useState<'seconds' | 'minutes'>('minutes');
  const [attachment, setAttachment] = useState<BroadcastAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showConfirm, setShowConfirm] = useState(false);
  const [campaignTitle, setCampaignTitle] = useState('');
  const [previewClockMs, setPreviewClockMs] = useState(() => Date.now());
  const [submittingJob, setSubmittingJob] = useState(false);
  const [busyJobAction, setBusyJobAction] = useState(false);

  const [checkingWa, setCheckingWa] = useState(false);
  const [waVerifiedMap, setWaVerifiedMap] = useState<Record<string, boolean>>({});

  const effectiveDelaySeconds = useMemo(() => {
    if (delayPreset === 'custom') {
      const cleanVal = Math.max(1, Number(customDelayValue) || 1);
      return customDelayUnit === 'minutes' ? cleanVal * 60 : cleanVal;
    }
    return Math.max(1, Number(delayPreset) || 60);
  }, [delayPreset, customDelayValue, customDelayUnit]);

  // Perbarui jam mulai & perkiraan selesai setiap detik saat modal pratinjau terbuka
  useEffect(() => {
    if (!showConfirm) return;
    setPreviewClockMs(Date.now());
    const timer = window.setInterval(() => setPreviewClockMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [showConfirm]);

  const activeJobs = useMemo(
    () => broadcastJobs.filter((j) => j.status === 'RUNNING' || j.status === 'PAUSED'),
    [broadcastJobs]
  );
  const hasRunningJob = useMemo(() => activeJobs.some((j) => j.status === 'RUNNING'), [activeJobs]);

  // Auto-poll progres antrean aktif saat user masih berada di halaman Broadcast
  useEffect(() => {
    if (!hasRunningJob || !onOptimisticPatch) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.getBroadcastJobs(session);
        onOptimisticPatch((prev) => ({ ...prev, broadcastJobs: res.jobs || [] }));
      } catch {
        // Biarkan polling berikutnya mencoba lagi
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [hasRunningJob, onOptimisticPatch, session]);

  const [showLeadModal, setShowLeadModal] = useState(false);
  const [leadTab, setLeadTab] = useState<'single' | 'bulk'>('single');
  const [singleName, setSingleName] = useState('');
  const [singleGender, setSingleGender] = useState<Gender>('');
  const [singleWa, setSingleWa] = useState('');
  const [singleCat, setSingleCat] = useState('Umum');
  const [singleNotes, setSingleNotes] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkCategory, setBulkCategory] = useState('Calon Pelanggan');

  const existingLeadWaSet = useMemo(() => new Set(leads.map((l) => normalizeWa(l.waNumber))), [leads]);
  const existingCustomerWaSet = useMemo(() => new Set(customers.map((c) => normalizeWa(c.waNumber))), [customers]);

  const customerTargets = useMemo<BroadcastTarget[]>(() => {
    // Gunakan daftar pelanggan bersih; jika masih kosong saat transisi awal, bangun dari orders
    const sourceList: Customer[] =
      customers.length > 0
        ? customers
        : Array.from(
            orders.reduce((map, o) => {
              const wa = normalizeWa(o.customerWa);
              if (!wa || map.has(wa)) return map;
              map.set(wa, {
                id: `TMP-${wa}`,
                name: o.customerName,
                gender: o.customerGender,
                waNumber: wa,
                address: o.customerAddress,
                completedOrderCount: o.orderStatus === 'SELESAI' ? 1 : 0,
                totalOrderCount: 1,
                totalSpent: o.grandTotal,
                broadcastCount: 0,
                lastBroadcastAt: '',
                lastOrderAt: o.createdAt,
                notes: '',
                createdAt: o.createdAt,
                updatedAt: o.updatedAt,
              });
              return map;
            }, new Map<string, Customer>()).values()
          );

    return sourceList
      .filter((c) => {
        if (customerFilter === 'COMPLETED') return c.completedOrderCount > 0;
        if (customerFilter === 'NEVER_SENT') return (c.broadcastCount || 0) === 0;
        return true;
      })
      .map((c) => ({
        key: c.waNumber,
        name: c.name,
        gender: c.gender,
        waNumber: c.waNumber,
        broadcastCount: Number(c.broadcastCount || 0),
        subtitle: `${formatGenderLabel(c.gender)} · Selesai ${c.completedOrderCount}× · ${formatRupiah(c.totalSpent)}`,
      }));
  }, [customers, orders, customerFilter]);

  const prospectTargets = useMemo<BroadcastTarget[]>(() => {
    return leads.map((l) => ({
      key: l.waNumber,
      name: l.name,
      gender: l.gender,
      waNumber: l.waNumber,
      broadcastCount: Number(l.broadcastCount || 0),
      subtitle: `${formatGenderLabel(l.gender)} · ${l.category} · ${l.source || 'Calon Pelanggan'}`,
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
      .replace(/\{sapaan\}/gi, getSapaan(target.gender))
      .replace(/\{nama\}/gi, target.name)
      .replace(/\{brand\}/gi, settings.businessName || 'Tarbiyah Printing')
      .replace(/\{kota\}/gi, settings.city || 'Makassar');
  };

  const previewTarget: BroadcastTarget = selectedTargets[0] ||
    filteredTargets[0] || {
      key: 'preview',
      name: 'Ahmad',
      gender: 'LAKI_LAKI',
      waNumber: '6281234567890',
      broadcastCount: 0,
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

  const handleManualWaClick = (target: BroadcastTarget) => {
    void onRunBackground({
      label: `Mencatat pengiriman manual ke ${target.name}...`,
      doneLabel: `Hitungan pesan massal ${target.name} bertambah (+1)`,
      task: () =>
        api.recordManualBroadcast(session, {
          waNumber: target.waNumber,
          name: target.name,
          audience,
        }),
      onSuccess: () => onRefresh(),
    });
  };

  const handlePickAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BROADCAST_FILE_BYTES) {
      onNotify('Ukuran lampiran maksimal 4 MB agar pengiriman WhatsApp tetap stabil.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setAttachment({
        base64: dataUrl,
        filename: file.name,
        mimetype: file.type || 'application/octet-stream',
        size: file.size,
        isImage: file.type.startsWith('image/'),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleValidateWaNumbers = async () => {
    const sourceList = selectedTargets.length > 0 ? selectedTargets : paginatedTargets;
    const phonesToCheck = sourceList.map((t) => t.waNumber).slice(0, 50);
    if (phonesToCheck.length === 0) {
      onNotify('Belum ada nomor WhatsApp untuk diperiksa.', 'error');
      return;
    }
    setCheckingWa(true);
    try {
      const res = await api.wapiValidateNumbers(session, phonesToCheck);
      const nextMap: Record<string, boolean> = { ...waVerifiedMap };
      let activeCount = 0;
      let inactiveCount = 0;
      const inactiveSet = new Set<string>();
      for (const item of res.results || []) {
        const key = normalizeWa(item.phone);
        if (!key) continue;
        nextMap[key] = Boolean(item.valid);
        if (item.valid) {
          activeCount++;
        } else {
          inactiveCount++;
          inactiveSet.add(key);
        }
      }
      setWaVerifiedMap(nextMap);
      if (inactiveSet.size > 0) {
        setSelectedWaSet((prev) => {
          const next = new Set(prev);
          inactiveSet.forEach((wa) => next.delete(wa));
          return next;
        });
      }
      onNotify(
        `Pemeriksaan selesai: ${activeCount} nomor WhatsApp aktif, ${inactiveCount} tidak terdaftar${
          inactiveCount > 0 ? ' (otomatis dilepas dari pilihan).' : '.'
        }`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Pemeriksaan nomor WhatsApp aktif belum dapat dijalankan.',
        'error'
      );
    } finally {
      setCheckingWa(false);
    }
  };

  const handleOpenPreviewModal = () => {
    if (selectedTargets.length === 0) {
      onNotify('Pilih minimal satu kontak penerima terlebih dahulu.', 'error');
      return;
    }
    const hasText = templates.some((t) => t.trim().length > 0);
    if (!hasText && !attachment) {
      onNotify('Isi teks pesan atau lampirkan berkas terlebih dahulu.', 'error');
      return;
    }
    const defaultTitle = `${audience === 'CUSTOMER' ? 'Broadcast Pelanggan' : 'Broadcast Calon Pelanggan'} (${selectedTargets.length} kontak)`;
    setCampaignTitle(defaultTitle);
    setPreviewClockMs(Date.now());
    setShowConfirm(true);
  };

  const handleStartBroadcast = async () => {
    if (selectedTargets.length === 0) {
      onNotify('Pilih minimal satu kontak penerima terlebih dahulu.', 'error');
      return;
    }
    const hasText = templates.some((t) => t.trim().length > 0);
    if (!hasText && !attachment) {
      onNotify('Isi teks pesan atau lampirkan berkas terlebih dahulu.', 'error');
      return;
    }

    setSubmittingJob(true);
    try {
      const recipients = selectedTargets.map((target, idx) => ({
        name: target.name,
        waNumber: target.waNumber,
        message: renderMessageFor(target, idx),
      }));

      const res = await api.createBroadcastJob(session, {
        title:
          campaignTitle.trim() ||
          `${audience === 'CUSTOMER' ? 'Broadcast Pelanggan' : 'Broadcast Calon Pelanggan'} (${recipients.length} kontak)`,
        audience,
        delaySeconds: effectiveDelaySeconds,
        templatePreview: `${attachment ? `[Lampiran: ${attachment.filename}] ` : ''}${templates[0] || ''}`,
        mediaBase64: attachment?.base64,
        mediaFilename: attachment?.filename,
        mediaMimetype: attachment?.mimetype,
        recipients,
      });

      setShowConfirm(false);
      if (onOptimisticPatch && res.job) {
        onOptimisticPatch((prev) => ({
          ...prev,
          broadcastJobs: [res.job, ...(prev.broadcastJobs || []).filter((j) => j.id !== res.job.id)],
        }));
      }
      onNotify(
        isSuperAdmin
          ? `Broadcast "${res.job.title}" dimulai di server (${recipients.length} penerima). Aman walau tab ditutup!`
          : `Pengiriman "${res.job.title}" telah dimulai (${recipients.length} penerima). Tetap berjalan otomatis walau halaman ditutup!`
      );
      if (onOpenHistory) {
        onOpenHistory();
      }
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulai antrean broadcast.', 'error');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleQuickJobAction = async (job: BroadcastJob, action: 'pause' | 'resume' | 'cancel') => {
    setBusyJobAction(true);
    try {
      const res =
        action === 'pause'
          ? await api.pauseBroadcastJob(session, job.id)
          : action === 'resume'
          ? await api.resumeBroadcastJob(session, job.id)
          : await api.cancelBroadcastJob(session, job.id);
      if (onOptimisticPatch && res.job) {
        onOptimisticPatch((prev) => ({
          ...prev,
          broadcastJobs: (prev.broadcastJobs || []).map((j) => (j.id === job.id ? res.job : j)),
        }));
      }
      onNotify(
        action === 'pause'
          ? `Broadcast "${job.title}" dijeda.`
          : action === 'resume'
          ? `Broadcast "${job.title}" dilanjutkan.`
          : `Broadcast "${job.title}" dibatalkan.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status broadcast.', 'error');
    } finally {
      setBusyJobAction(false);
    }
  };

  const handleSaveSingleLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleName.trim()) {
      onNotify('Nama calon pelanggan wajib diisi.', 'error');
      return;
    }
    if (!singleGender) {
      onNotify('Pilih jenis kelamin calon pelanggan terlebih dahulu.', 'error');
      return;
    }
    const waCheck = validateIndonesianMobile(singleWa);
    if (!waCheck.valid) {
      onNotify(waCheck.error || 'Nomor WhatsApp tidak valid.', 'error');
      return;
    }

    const payload = {
      name: singleName.trim(),
      gender: singleGender,
      waNumber: waCheck.normalized,
      category: singleCat,
      source: 'Input Manual',
      notes: singleNotes,
    };
    setSingleName('');
    setSingleGender('');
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
    const parsed = parsePastedLeadsText(bulkText, bulkCategory, existingLeadWaSet, existingCustomerWaSet);
    const validOnly = parsed.filter((r) => r.status === 'VALID');

    if (validOnly.length === 0) {
      onNotify(
        'Tidak ditemukan nomor WhatsApp baru yang valid. Pastikan format: Nama, L/P, 0812xxxxxxxx dan nomor belum terdaftar.',
        'error'
      );
      return;
    }

    const cat = bulkCategory;
    const payload = validOnly.map((r) => ({
      name: r.name,
      gender: r.gender,
      waNumber: r.normalizedWa,
      category: r.category,
      notes: r.notes,
    }));
    setBulkText('');
    setShowLeadModal(false);

    void onRunBackground({
      label: `Menambahkan ${payload.length} kontak calon pelanggan...`,
      doneLabel: `Daftar calon pelanggan berhasil disimpan`,
      task: () => api.bulkSaveLeads(session, payload, cat, 'Tempel Massal'),
      onSuccess: (res) => {
        onRefresh();
        onNotify(
          `${res.added.length} kontak ditambahkan (${res.skippedExistingCustomer} sudah pelanggan, ${res.skippedDuplicate} ganda, ${res.skippedInvalid} nomor tidak valid dilewati).`
        );
      },
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseExcelLeadsFile(file, bulkCategory, existingLeadWaSet, existingCustomerWaSet);
      const validOnly = parsed.filter((r) => r.status === 'VALID');
      if (validOnly.length === 0) {
        onNotify('Tidak ada kontak baru yang valid pada berkas Excel tersebut.', 'error');
        return;
      }
      setShowLeadModal(false);
      void onRunBackground({
        label: `Mengimpor ${validOnly.length} calon pelanggan dari ${file.name}...`,
        doneLabel: `${validOnly.length} calon pelanggan berhasil diimpor dari Excel`,
        task: () =>
          api.bulkSaveLeads(
            session,
            validOnly.map((r) => ({
              name: r.name,
              gender: r.gender,
              waNumber: r.normalizedWa,
              category: r.category,
              notes: r.notes,
            })),
            bulkCategory,
            `Impor Excel (${file.name})`
          ),
        onSuccess: (res) => {
          onRefresh();
          onNotify(`${res.added.length} calon pelanggan berhasil diimpor dari Excel.`);
        },
        onError: (err) => onNotify(err.message, 'error'),
      });
    } catch {
      onNotify('Gagal membaca berkas Excel. Pastikan berkas berformat .xlsx, .xls, atau .csv.', 'error');
    } finally {
      e.target.value = '';
    }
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

  const estimatedTotalSeconds = Math.max(0, (Math.max(1, selectedTargets.length) - 1) * effectiveDelaySeconds);
  const previewStartDate = new Date(previewClockMs);
  const previewEndDate = new Date(previewClockMs + estimatedTotalSeconds * 1000);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {isSuperAdmin ? 'Broadcast Customer & Calon Customer' : 'Pesan Massal Pelanggan & Calon Pelanggan'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Kirim pesan teks maupun lampiran gambar, PDF, atau dokumen dengan jeda aman. Antrean berjalan di server sehingga tetap terkirim walau tab ditutup.'
              : 'Kirim pesan teks maupun lampiran gambar, PDF, atau dokumen dengan jeda aman. Pengiriman berjalan otomatis di latar belakang walau halaman ditutup.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
              <span>Riwayat &amp; Progres</span>
              {activeJobs.length > 0 && (
                <span className="rounded-md bg-[#D91B24] px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                  {activeJobs.length}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800">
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
      </div>

      {/* Banner Progres Broadcast Aktif di Server */}
      {activeJobs.length > 0 && (
        <div className="rounded-2xl border border-[#1E2D7D]/25 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/35 p-4 space-y-3">
          {activeJobs.map((job) => {
            const pct = job.totalCount > 0 ? Math.min(100, Math.round((job.sentCount / job.totalCount) * 100)) : 0;
            return (
              <div key={job.id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold ${
                        job.status === 'RUNNING'
                          ? 'bg-[#1E2D7D] text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {job.status === 'RUNNING' ? 'SEDANG BERJALAN DI SERVER' : 'DIJEDA'}
                    </span>
                    <span className="font-extrabold text-slate-900 dark:text-white">{job.title}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {job.sentCount}/{job.totalCount} ({pct}%)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {job.status === 'RUNNING' ? (
                      <button
                        type="button"
                        disabled={busyJobAction}
                        onClick={() => void handleQuickJobAction(job, 'pause')}
                        className="h-8 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-white hover:bg-amber-600 cursor-pointer"
                      >
                        <Pause className="h-3 w-3" />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyJobAction}
                        onClick={() => void handleQuickJobAction(job, 'resume')}
                        className="h-8 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        <span>Lanjutkan</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyJobAction}
                      onClick={() => void handleQuickJobAction(job, 'cancel')}
                      className="h-8 inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 px-2.5 text-[11px] font-bold text-[#D91B24] cursor-pointer"
                    >
                      <Square className="h-3 w-3" />
                      <span>Batalkan</span>
                    </button>
                    {onOpenHistory && (
                      <button
                        type="button"
                        onClick={onOpenHistory}
                        className="h-8 inline-flex items-center gap-1 rounded-lg bg-[#1E2D7D] px-2.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <span>Lihat Detail</span>
                      </button>
                    )}
                  </div>
                </div>
                <PercentBar percent={pct} compact />
              </div>
            );
          })}
        </div>
      )}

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
                onChange={(e) => setCustomerFilter(e.target.value as 'ALL' | 'COMPLETED' | 'NEVER_SENT')}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold"
              >
                <option value="ALL">Semua Pelanggan</option>
                <option value="COMPLETED">Ada Pesanan Selesai</option>
                <option value="NEVER_SENT">Belum Pernah Dikirim (0×)</option>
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

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={filteredTargets.length > 0 && filteredTargets.every((t) => selectedWaSet.has(t.waNumber))}
                onChange={toggleSelectAllFiltered}
                className="h-4 w-4 rounded accent-[#1E2D7D]"
              />
              <span>Pilih semua ({filteredTargets.length})</span>
            </label>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={checkingWa || filteredTargets.length === 0}
                onClick={() => void handleValidateWaNumbers()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50 cursor-pointer"
              >
                {checkingWa ? (
                  <>
                    <TypingDots className="text-emerald-700 dark:text-emerald-300" />
                    <TextShimmer>Mengecek WA...</TextShimmer>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Cek Nomor WA Aktif</span>
                  </>
                )}
              </button>
              <span className="font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                {selectedTargets.length} kontak dipilih
              </span>
            </div>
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
                const waStatus = waVerifiedMap[target.waNumber];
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
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{target.name}</p>
                          <span
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                              target.broadcastCount > 0
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-[#1E2D7D] dark:text-blue-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            Terkirim {target.broadcastCount}×
                          </span>
                          {waStatus !== undefined && (
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                                waStatus
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {waStatus ? 'WA Aktif' : 'Tidak Terdaftar'}
                            </span>
                          )}
                        </div>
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
                        onClick={() => handleManualWaClick(target)}
                        title="Buka WhatsApp & catat hitungan pesan massal"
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
              Kata kunci otomatis: <code className="font-mono text-[#D91B24]">{'{sapaan}'}</code> (Bapak/Ibu sesuai jenis kelamin),{' '}
              <code className="font-mono text-[#D91B24]">{'{nama}'}</code>,{' '}
              <code className="font-mono text-[#D91B24]">{'{brand}'}</code>, dan{' '}
              <code className="font-mono text-[#D91B24]">{'{kota}'}</code>.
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

            {/* Lampiran Gambar / PDF / Berkas */}
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
                    <span>Lampiran Gambar / PDF / Dokumen (Opsional)</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Mendukung JPG, PNG, PDF, Word, Excel, PowerPoint, atau ZIP (maks. 4 MB). Teks pesan akan otomatis menjadi keterangan lampiran.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
                  onChange={handlePickAttachment}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{attachment ? 'Ganti File' : 'Pilih File'}</span>
                </button>
              </div>

              {attachment && (
                <div className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {attachment.isImage ? (
                      <img
                        src={attachment.base64}
                        alt={attachment.filename}
                        className="h-11 w-11 rounded-lg object-cover border border-emerald-200 shrink-0"
                      />
                    ) : (
                      <div className="h-11 w-11 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                        <FileText className="h-5 w-5 text-[#D91B24]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{attachment.filename}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatFileSize(attachment.size)} · Siap dikirim bersama pesan massal
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    title="Hapus lampiran"
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4 space-y-1.5">
              <p className="text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300">
                Pratinjau Pesan ({previewTarget.name})
              </p>
              {attachment && (
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Lampiran: {attachment.filename} ({formatFileSize(attachment.size)})
                </p>
              )}
              <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                {renderMessageFor(previewTarget, 0) || (attachment ? '(Lampiran tanpa teks tambahan)' : '')}
              </p>
            </div>

            {/* Pengaturan Jeda Antar Pesan Lengkap + Custom */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
                  <span>Jeda Antar Pesan</span>
                </label>
                <select
                  value={delayPreset}
                  onChange={(e) => setDelayPreset(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold tabular-nums"
                >
                  {DELAY_PRESETS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="custom">Custom (Atur Sendiri)</option>
                </select>
              </div>

              {delayPreset === 'custom' && (
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Angka Jeda</label>
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      value={customDelayValue}
                      onChange={(e) => setCustomDelayValue(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Satuan Waktu</label>
                    <select
                      value={customDelayUnit}
                      onChange={(e) => setCustomDelayUnit(e.target.value as 'seconds' | 'minutes')}
                      className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold"
                    >
                      <option value="seconds">Detik</option>
                      <option value="minutes">Menit</option>
                    </select>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-400 tabular-nums">
                Jeda aktif: <strong>{formatDurationLabel(effectiveDelaySeconds)}</strong> per penerima.
                {selectedTargets.length > 1 && (
                  <>
                    {' '}
                    Perkiraan total: <strong>± {formatDurationLabel((selectedTargets.length - 1) * effectiveDelaySeconds)}</strong>.
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={selectedTargets.length === 0 || submittingJob}
              onClick={handleOpenPreviewModal}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-5 py-3 text-sm font-bold text-white hover:bg-[#B5151D] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Eye className="h-4 w-4" />
              <span>Pratinjau &amp; Kirim Broadcast ({selectedTargets.length})</span>
            </button>
          </div>

          {(broadcastJobs.length > 0 || broadcastLogs.length > 0) && (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Riwayat Pengiriman Terbaru</h3>
                {onOpenHistory && (
                  <button
                    type="button"
                    onClick={onOpenHistory}
                    className="text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                  >
                    Lihat Semua &rarr;
                  </button>
                )}
              </div>
              <div className="space-y-2.5">
                {broadcastJobs.slice(0, 4).map((job) => (
                  <div
                    key={job.id}
                    className="text-xs border-b last:border-b-0 border-slate-100 dark:border-slate-800 pb-2.5 last:pb-0"
                  >
                    <div className="flex justify-between gap-2 font-semibold text-slate-800 dark:text-slate-200">
                      <span className="truncate">{job.title}</span>
                      <span className="tabular-nums text-emerald-600 shrink-0">
                        {job.successCount}/{job.totalCount} terkirim
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {job.createdBy} · {formatDateTimeId(job.startedAt)} · {job.status}
                    </p>
                  </div>
                ))}
                {broadcastJobs.length === 0 &&
                  broadcastLogs.slice(0, 4).map((log) => (
                    <div
                      key={log.id}
                      className="text-xs border-b last:border-b-0 border-slate-100 dark:border-slate-800 pb-2.5 last:pb-0"
                    >
                      <div className="flex justify-between font-semibold text-slate-800 dark:text-slate-200">
                        <span>{log.audience === 'CUSTOMER' ? 'Broadcast Pelanggan' : 'Broadcast Calon Pelanggan'}</span>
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

      {/* Modal Pratinjau & Jadwal Broadcast Lengkap */}
      <AnimatePresence>
        {showConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-3"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300 shrink-0">
                    <Eye className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Pratinjau &amp; Jadwal Broadcast
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Periksa isi pesan, jeda pengiriman, jumlah penerima, serta waktu mulai &amp; perkiraan selesai.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfirm(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                {/* Judul Kampanye */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Judul / Nama Broadcast (Untuk Riwayat)
                  </label>
                  <input
                    type="text"
                    value={campaignTitle}
                    onChange={(e) => setCampaignTitle(e.target.value)}
                    placeholder="Contoh: Promo Cetak Spanduk Bulan Ini"
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm font-semibold"
                  />
                </div>

                {/* Metrik Jadwal & Durasi */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Penerima</p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-[#1E2D7D] dark:text-blue-300">
                      {formatNumber(selectedTargets.length)} kontak
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Jeda Antar Pesan</p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-slate-900 dark:text-white">
                      {formatDurationLabel(effectiveDelaySeconds)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Waktu Mulai</p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatClockTimeId(previewStartDate)}
                    </p>
                    <p className="text-[10px] text-slate-400">{formatDateTimeId(previewStartDate.toISOString())}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Perkiraan Selesai</p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-[#D91B24] dark:text-rose-400">
                      {formatClockTimeId(previewEndDate)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Durasi ± {formatDurationLabel(Math.max(1, estimatedTotalSeconds))}
                    </p>
                  </div>
                </div>

                {/* Pratinjau Pesan WhatsApp */}
                <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/25 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                      Pratinjau Pesan (Contoh Penerima #1: {previewTarget.name})
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {templates.filter((t) => t.trim()).length} variasi pesan bergilir
                    </span>
                  </div>

                  {attachment && (
                    <div className="flex items-center gap-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 p-2.5">
                      {attachment.isImage ? (
                        <img
                          src={attachment.base64}
                          alt={attachment.filename}
                          className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="h-12 w-12 rounded-lg bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
                          <FileText className="h-5 w-5 text-[#D91B24]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{attachment.filename}</p>
                        <p className="text-[11px] text-slate-500">{formatFileSize(attachment.size)}</p>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                    {renderMessageFor(previewTarget, 0) || '(Lampiran berkas tanpa teks tambahan)'}
                  </div>
                </div>

                {/* Daftar Ringkas Penerima */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Daftar Penerima ({audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTargets.slice(0, 6).map((t) => (
                      <span
                        key={t.key}
                        className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                      >
                        {t.name} ({formatWaDisplay(t.waNumber)})
                      </span>
                    ))}
                    {selectedTargets.length > 6 && (
                      <span className="rounded-lg bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                        +{selectedTargets.length - 6} kontak lainnya
                      </span>
                    )}
                  </div>
                </div>

                {/* Jaminan Berjalan di Server */}
                <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/70 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#1E2D7D] dark:text-blue-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {isSuperAdmin ? (
                      <>
                        Broadcast akan masuk ke antrean server otomatis. <strong>Walaupun tab browser ditutup</strong>, pengiriman tetap berjalan sampai selesai dan dapat dipantau, dijeda (<strong>Pause</strong>), atau dibatalkan kapan saja di menu <strong>Riwayat Broadcast</strong>.
                      </>
                    ) : (
                      <>
                        Pesan akan masuk ke antrean otomatis. <strong>Walaupun halaman ditutup</strong>, pengiriman tetap berjalan sampai selesai dan dapat dipantau, dijeda (<strong>Pause</strong>), atau dibatalkan kapan saja di menu <strong>Riwayat Broadcast</strong>.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={submittingJob}
                    onClick={() => setShowConfirm(false)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Kembali
                  </button>
                  <button
                    type="button"
                    disabled={submittingJob}
                    onClick={() => void handleStartBroadcast()}
                    className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D91B24] text-sm font-bold text-white hover:bg-[#B5151D] disabled:opacity-60 cursor-pointer"
                  >
                    {submittingJob ? (
                      <>
                        <TypingDots dotClassName="bg-white" />
                        <TextShimmer light>Menjadwalkan...</TextShimmer>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>Mulai Kirim Sekarang</span>
                      </>
                    )}
                  </button>
                </div>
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
                    Tempel Banyak / Impor Excel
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
                    <div>
                      <label className="block text-xs font-bold mb-1">Jenis Kelamin *</label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { value: 'LAKI_LAKI', label: 'Laki-laki' },
                            { value: 'PEREMPUAN', label: 'Perempuan' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setSingleGender(opt.value)}
                            className={`h-10 rounded-xl border text-xs font-bold cursor-pointer ${
                              singleGender === opt.value
                                ? 'bg-[#1E2D7D] border-[#1E2D7D] text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Nomor WhatsApp *</label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          value={singleWa}
                          onChange={(e) => setSingleWa(sanitizeWaInput(e.target.value, false))}
                          placeholder="081234567890"
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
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
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3">
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer hover:underline">
                        <FileSpreadsheet className="h-4 w-4" />
                        <span>Impor Langsung File Excel (.xlsx / .csv)</span>
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          onChange={(e) => void handleExcelUpload(e)}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={downloadLeadsExcelTemplate}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1E2D7D] px-2.5 text-[11px] font-bold text-white hover:bg-[#15205B] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh Format Excel (.xlsx)</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold">Atau Tempel Daftar (1 baris: Nama, L/P, Nomor WA)</label>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <Upload className="h-3 w-3" /> Otomatis cegah ganda
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={'Ahmad Fauzi, L, 081234567891\nIbu Rahma, P, 085211223344'}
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
