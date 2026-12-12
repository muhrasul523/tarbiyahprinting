import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  GitBranch,
  Globe,
  HardDriveDownload,
  Image as ImageIcon,
  KeyRound,
  Landmark,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSettings, AuthSession, BackupStatusResponse, BankAccount, PreviewAspectRatio } from '../../types';
import { api, DEFAULT_GAS_WEBAPP_URL, getGasUrl, resetGasUrlToDefault, setGasUrl } from '../../services/api';
import { extractDriveFolderId, formatDateTimeId } from '../../utils/formatters';
import {
  applyBrandToDocument,
  compressBrandImageForSheet,
  getPreviewDimensions,
  PREVIEW_ASPECT_OPTIONS,
  renderSquareBrandIconDataUrl,
  renderWhatsAppPreviewDataUrl,
  triggerDownloadDataUrl,
} from '../../utils/branding';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { TextShimmer, TypingDots } from '../common/LoadingEffects';
import { WapiSenderControlPanel } from './WapiSenderControlPanel';

interface SuperAdminSettingsTabProps {
  settings: AppSettings;
  session: AuthSession;
  onRefresh: () => void;
  onWaStatusSync?: (res: import('../../types').WapiDeviceStatusResponse) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

type SettingsSectionTab = 'identity' | 'branding' | 'banks' | 'backend';

export const SuperAdminSettingsTab: React.FC<SuperAdminSettingsTabProps> = ({
  settings,
  session,
  onRefresh,
  onWaStatusSync,
  onNotify,
  onRunBackground,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [sectionTab, setSectionTab] = useState<SettingsSectionTab>('identity');

  const [form, setForm] = useState<AppSettings>({
    ...settings,
    previewBadgeEnabled: Boolean(settings.previewBadgeEnabled),
    previewBadgeText: settings.previewBadgeText || '',
    previewAspectRatio: (settings.previewAspectRatio as PreviewAspectRatio) || '1.91:1',
    bankAccounts: settings.bankAccounts?.length ? settings.bankAccounts.map((b) => ({ ...b })) : [],
  });
  const [gasUrlInput, setGasUrlInput] = useState(getGasUrl());
  const [newSuperCode, setNewSuperCode] = useState('');
  const [testingGas, setTestingGas] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'stamp' | null>(null);
  const [waPreviewUrl, setWaPreviewUrl] = useState<string>('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [seedingDummy, setSeedingDummy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatusResponse | null>(null);
  const [loadingBackup, setLoadingBackup] = useState(false);
  const [togglingBackup, setTogglingBackup] = useState(false);
  const [runningBackupNow, setRunningBackupNow] = useState(false);
  const [togglingLiveChatAccess, setTogglingLiveChatAccess] = useState(false);

  const handleToggleLiveChatForAdmin = async (nextEnabled: boolean) => {
    if (!isSuperAdmin || togglingLiveChatAccess) return;
    const prevValue = Boolean(form.liveChatEnabledForAdmin);
    setForm((prev) => ({ ...prev, liveChatEnabledForAdmin: nextEnabled }));
    setTogglingLiveChatAccess(true);
    try {
      await api.saveSettings(session, { liveChatEnabledForAdmin: nextEnabled });
      onNotify(
        nextEnabled
          ? 'Menu Live Chat sekarang AKTIF dan tampil untuk seluruh Admin & Pemilik.'
          : 'Menu Live Chat disembunyikan dari Admin & Pemilik (hanya tampil untuk Super Admin).'
      );
      onRefresh();
    } catch (err) {
      setForm((prev) => ({ ...prev, liveChatEnabledForAdmin: prevValue }));
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui akses menu Live Chat.', 'error');
    } finally {
      setTogglingLiveChatAccess(false);
    }
  };

  const loadBackupStatus = async (folderOverride?: string) => {
    if (!isSuperAdmin) return;
    setLoadingBackup(true);
    try {
      const res = await api.getBackupStatus(session, folderOverride ?? form.backupFolderId);
      setBackupStatus(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat status backup.', 'error');
    } finally {
      setLoadingBackup(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && sectionTab === 'backend') {
      void loadBackupStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin, sectionTab]);

  const handleToggleBackupTrigger = async (enable: boolean) => {
    if (!isSuperAdmin || togglingBackup) return;
    const folderId = extractDriveFolderId(form.backupFolderId || '');
    if (enable && !folderId) {
      onNotify('Masukkan Link atau ID Folder Google Drive Backup terlebih dahulu.', 'error');
      return;
    }
    setTogglingBackup(true);
    try {
      const res = await api.configureBackupTrigger(session, {
        enabled: enable,
        backupFolderId: folderId,
        retentionDays: form.backupRetentionDays || 14,
      });
      setBackupStatus(res);
      setForm((prev) => ({
        ...prev,
        backupFolderId: res.backupFolderId || prev.backupFolderId,
        backupEnabled: res.triggerActive,
        backupRetentionDays: res.retentionDays,
      }));
      onNotify(res.message || (enable ? 'Jadwal backup 00.00 diaktifkan.' : 'Jadwal backup dinonaktifkan.'));
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengatur jadwal backup.', 'error');
    } finally {
      setTogglingBackup(false);
    }
  };

  const handleRunBackupNow = async () => {
    if (!isSuperAdmin || runningBackupNow) return;
    const folderId = extractDriveFolderId(form.backupFolderId || '');
    if (!folderId) {
      onNotify('Masukkan Link atau ID Folder Google Drive Backup terlebih dahulu.', 'error');
      return;
    }
    setRunningBackupNow(true);
    try {
      const res = await api.runBackupNow(session, {
        backupFolderId: folderId,
        retentionDays: form.backupRetentionDays || 14,
      });
      setBackupStatus(res);
      setForm((prev) => ({
        ...prev,
        backupFolderId: res.backupFolderId || prev.backupFolderId,
        backupLastRunAt: res.lastRunAt,
        backupLastFileName: res.lastFileName,
        backupLastFileUrl: res.lastFileUrl,
      }));
      onNotify(res.message || 'Salinan backup spreadsheet berhasil dibuat di Google Drive.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menjalankan backup spreadsheet.', 'error');
    } finally {
      setRunningBackupNow(false);
    }
  };

  const activePreviewDim = getPreviewDimensions(form.previewAspectRatio);

  useEffect(() => {
    let active = true;
    renderWhatsAppPreviewDataUrl({
      businessName: form.businessName || 'Tarbiyah Printing',
      tagline: form.tagline || 'Percetakan & Souvenir Custom',
      city: form.city || 'Makassar',
      logoDataUrl: form.logoDataUrl || '',
      previewTitle: form.previewTitle || '',
      previewDescription: form.previewDescription || '',
      previewBadgeEnabled: Boolean(form.previewBadgeEnabled),
      previewBadgeText: form.previewBadgeText || '',
      previewAspectRatio: form.previewAspectRatio || '1.91:1',
    })
      .then((url) => {
        if (active) setWaPreviewUrl(url);
      })
      .catch(() => {
        // Abaikan jika canvas gagal sementara
      });
    return () => {
      active = false;
    };
  }, [
    form.businessName,
    form.tagline,
    form.city,
    form.logoDataUrl,
    form.previewTitle,
    form.previewDescription,
    form.previewBadgeEnabled,
    form.previewBadgeText,
    form.previewAspectRatio,
  ]);

  const handleImageUpload = async (field: 'logoDataUrl' | 'stampDataUrl', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(field === 'logoDataUrl' ? 'logo' : 'stamp');
    try {
      const dataUrl = await compressBrandImageForSheet(file, {
        maxDim: field === 'logoDataUrl' ? 360 : 420,
        maxChars: 42000,
        preferTransparent: true,
      });
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
      if (field === 'logoDataUrl') {
        applyBrandToDocument({
          businessName: form.businessName,
          tagline: form.tagline,
          city: form.city,
          logoDataUrl: dataUrl,
          previewTitle: form.previewTitle,
          previewDescription: form.previewDescription,
        });
      }
      onNotify(
        field === 'logoDataUrl'
          ? 'Logo diperbarui pada pratinjau. Klik Simpan Profil Bisnis & Nota agar tersimpan permanen.'
          : 'Stempel / Tanda Tangan siap disimpan. Klik Simpan Profil Bisnis & Nota.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses gambar.', 'error');
    } finally {
      setUploadingAsset(null);
      e.target.value = '';
    }
  };

  const handleSeedDummyData = async () => {
    if (!isSuperAdmin || seedingDummy) return;
    setSeedingDummy(true);
    try {
      const res = await api.seedDummyData(session);
      onNotify(res.message || 'Data contoh berhasil dimuat ke semua menu.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat data contoh.', 'error');
    } finally {
      setSeedingDummy(false);
    }
  };

  const handleAddBank = () => {
    const newBank: BankAccount = {
      id: `bank-${Date.now().toString(36)}`,
      bankName: '',
      accountNumber: '',
      accountHolder: form.businessName || 'Tarbiyah Printing',
    };
    setForm((prev) => ({ ...prev, bankAccounts: [...(prev.bankAccounts || []), newBank] }));
  };

  const handleTestGas = async () => {
    if (!gasUrlInput.trim()) {
      onNotify('Masukkan URL Web App Google Apps Script terlebih dahulu.', 'error');
      return;
    }
    setTestingGas(true);
    try {
      const res = await api.testGasConnection(gasUrlInput.trim());
      if (res.ok) {
        setGasUrl(gasUrlInput.trim());
        onNotify('Koneksi Google Apps Script berhasil! Klik Simpan Pengaturan Backend & WA.');
      } else {
        onNotify(`Gagal terhubung ke GAS: ${res.error || 'Periksa izin Web App Anyone.'}`, 'error');
      }
    } finally {
      setTestingGas(false);
    }
  };

  const saveBusinessSettings = () => {
    const cleanedBanks = (form.bankAccounts || []).filter((b) => b.bankName.trim() && b.accountNumber.trim());
    const chosenDim = getPreviewDimensions(form.previewAspectRatio);
    const basePayload: Partial<AppSettings> = {
      businessName: form.businessName,
      tagline: form.tagline,
      city: form.city,
      address: form.address,
      whatsappAdmin: form.whatsappAdmin,
      email: form.email,
      operationalHours: form.operationalHours,
      logoDataUrl: form.logoDataUrl,
      stampDataUrl: form.stampDataUrl,
      invoiceFooterNote: form.invoiceFooterNote,
      previewTitle: form.previewTitle || '',
      previewDescription: form.previewDescription || '',
      previewBadgeEnabled: Boolean(form.previewBadgeEnabled),
      previewBadgeText: (form.previewBadgeText || '').trim(),
      previewAspectRatio: chosenDim.value,
      bankAccounts: cleanedBanks,
    };

    void onRunBackground({
      label: 'Menyimpan profil bisnis, logo & memperbarui pratinjau tautan WhatsApp...',
      doneLabel: 'Profil bisnis & pratinjau tautan WhatsApp langsung diperbarui',
      task: async () => {
        let ogPreviewDataUrl = waPreviewUrl || '';
        try {
          ogPreviewDataUrl = await renderWhatsAppPreviewDataUrl({
            businessName: basePayload.businessName || 'Tarbiyah Printing',
            tagline: basePayload.tagline || 'Percetakan & Souvenir Custom',
            city: basePayload.city || 'Makassar',
            logoDataUrl: basePayload.logoDataUrl || '',
            previewTitle: basePayload.previewTitle || '',
            previewDescription: basePayload.previewDescription || '',
            previewBadgeEnabled: Boolean(basePayload.previewBadgeEnabled),
            previewBadgeText: basePayload.previewBadgeText || '',
            previewAspectRatio: chosenDim.value,
          });
        } catch {
          // gunakan preview terakhir jika render ulang gagal
        }
        let faviconDataUrl = '';
        try {
          faviconDataUrl = await renderSquareBrandIconDataUrl(basePayload.logoDataUrl || '', 64);
        } catch {
          faviconDataUrl = '';
        }
        return api.saveSettings(session, {
          ...basePayload,
          ogPreviewDataUrl,
          ogPreviewWidth: chosenDim.width,
          ogPreviewHeight: chosenDim.height,
          faviconDataUrl,
        });
      },
      onSuccess: (res) => {
        applyBrandToDocument({
          businessName: basePayload.businessName,
          tagline: basePayload.tagline,
          city: basePayload.city,
          logoDataUrl: basePayload.logoDataUrl,
          previewTitle: basePayload.previewTitle,
          previewDescription: basePayload.previewDescription,
          previewBadgeEnabled: basePayload.previewBadgeEnabled,
          previewBadgeText: basePayload.previewBadgeText,
          previewAspectRatio: chosenDim.value,
          ogPreviewUrl: res?.ogPreviewUrl || '',
        });
        if (res?.githubSynced) {
          onNotify('Profil bisnis & pratinjau tautan WhatsApp langsung tersinkron otomatis ke situs web!');
        } else if (res?.githubSyncDetail && isSuperAdmin) {
          onNotify(`Pengaturan tersimpan. Catatan sinkronisasi situs: ${res.githubSyncDetail}`, 'error');
        }
        onRefresh();
      },
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const saveBackendSettings = () => {
    if (!isSuperAdmin) return;
    const cleanedGas = gasUrlInput.trim();
    setGasUrl(cleanedGas);
    const payload: Partial<AppSettings> & { newSuperAdminCode?: string } = {
      driveFolderId: extractDriveFolderId(form.driveFolderId || ''),
      backupFolderId: extractDriveFolderId(form.backupFolderId || ''),
      backupRetentionDays: Math.min(90, Math.max(1, Number(form.backupRetentionDays || 14))),
      waGatewayProvider: form.waGatewayProvider || 'wapisender',
      waGatewayUrl: form.waGatewayUrl || 'https://wapisender.id/api',
      waGatewayToken: form.waGatewayToken || '',
      waDeviceKey: form.waDeviceKey || '',
      waWebhookAutoReply: Boolean(form.waWebhookAutoReply),
      liveChatEnabledForAdmin: Boolean(form.liveChatEnabledForAdmin),
      githubRepo: (form.githubRepo || '').trim(),
      githubBranch: (form.githubBranch || 'main').trim() || 'main',
      githubToken: (form.githubToken || '').trim(),
      newSuperAdminCode: newSuperCode.trim() || undefined,
    };
    setNewSuperCode('');

    void onRunBackground({
      label: 'Menyimpan pengaturan backend, Google Drive, WhatsApp & sinkronisasi...',
      doneLabel: 'Pengaturan backend & koneksi WhatsApp berhasil disimpan',
      task: () => api.saveSettings(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (sectionTab === 'backend' && isSuperAdmin) {
      saveBackendSettings();
    } else {
      saveBusinessSettings();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header & Pemisah Tab Pengaturan */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {isSuperAdmin ? 'Pengaturan Bisnis & Backend' : 'Pengaturan Profil Bisnis & Nota'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Dipisah rapi antara Identitas Bisnis/Nota (bisa diatur Admin & Owner) dan Pengaturan Backend/WA (khusus Super Admin).'
              : 'Atur nama usaha, logo, stempel, rekening pembayaran nota, dan teks pratinjau tautan WhatsApp.'}
          </p>
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-5 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          <span>
            {sectionTab === 'backend' && isSuperAdmin
              ? 'Simpan Pengaturan Backend & WA'
              : 'Simpan Profil Bisnis & Nota'}
          </span>
        </button>
      </div>

      {/* Tab Switcher Rapi: 3 Tab Utama untuk Admin & Owner (+ Tab Backend khusus Super Admin) */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 p-1.5">
        <button
          type="button"
          onClick={() => setSectionTab('identity')}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            sectionTab === 'identity'
              ? 'bg-[#1E2D7D] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'
          }`}
        >
          <Building2 className="h-4 w-4 shrink-0" />
          <span>Identitas &amp; Kop Nota</span>
        </button>

        <button
          type="button"
          onClick={() => setSectionTab('branding')}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            sectionTab === 'branding'
              ? 'bg-[#1E2D7D] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'
          }`}
        >
          <ImageIcon className="h-4 w-4 shrink-0" />
          <span>Logo &amp; Pratinjau Link</span>
        </button>

        <button
          type="button"
          onClick={() => setSectionTab('banks')}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            sectionTab === 'banks'
              ? 'bg-[#1E2D7D] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'
          }`}
        >
          <Landmark className="h-4 w-4 shrink-0" />
          <span>Rekening Bank</span>
        </button>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setSectionTab('backend')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              sectionTab === 'backend'
                ? 'bg-[#D91B24] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'
            }`}
          >
            <Server className="h-4 w-4 shrink-0" />
            <span>Backend GAS, Drive &amp; WhatsApp</span>
          </button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: IDENTITAS USAHA & KOP NOTA                                     */}
      {/* ===================================================================== */}
      {sectionTab === 'identity' && (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            <span>Identitas Usaha &amp; Kop Nota</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Nama Usaha</label>
              <input
                type="text"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Slogan / Keterangan Usaha</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Kota pada Tanggal Nota</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Makassar"
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Nomor WhatsApp Resmi Admin</label>
              <input
                type="tel"
                value={form.whatsappAdmin}
                onChange={(e) => setForm({ ...form, whatsappAdmin: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Surel / Email Pesanan</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Jam Operasional</label>
              <input
                type="text"
                value={form.operationalHours}
                onChange={(e) => setForm({ ...form, operationalHours: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Alamat Lengkap Percetakan</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Catatan Kaki Nota</label>
            <textarea
              rows={2}
              value={form.invoiceFooterNote}
              onChange={(e) => setForm({ ...form, invoiceFooterNote: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-6 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>Simpan Profil Bisnis &amp; Nota</span>
            </button>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: LOGO, STEMPEL & PRATINJAU TAUTAN WHATSAPP                      */}
      {/* ===================================================================== */}
      {sectionTab === 'branding' && (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
              <ImageIcon className="h-4 w-4" />
              <span>Logo, Stempel &amp; Pratinjau Tautan WhatsApp</span>
            </h3>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              Logo yang diunggah langsung tampil di halaman utama, nota, dan ikon tab
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-900 dark:text-white">Logo Usaha &amp; Kop Nota</p>
                {form.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm({ ...form, logoDataUrl: '' });
                      applyBrandToDocument({ logoDataUrl: '' });
                    }}
                    className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Kembalikan Bawaan
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden p-1.5 shrink-0">
                  {form.logoDataUrl ? (
                    <img src={form.logoDataUrl} alt="Pratinjau Logo" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-xs font-bold text-slate-400">Logo TP</span>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer">
                    {uploadingAsset === 'logo' ? (
                      <>
                        <TypingDots dotClassName="bg-white" />
                        <TextShimmer light>Memproses...</TextShimmer>
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        <span>Unggah Logo PNG/JPG</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload('logoDataUrl', e)}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Disarankan gambar persegi berlatar transparan agar tajam di kop nota dan ikon tab.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-900 dark:text-white">Stempel / Tanda Tangan Nota</p>
                {form.stampDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, stampDataUrl: '' })}
                    className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <div className="h-20 w-28 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden p-1.5 shrink-0">
                  {form.stampDataUrl ? (
                    <img src={form.stampDataUrl} alt="Pratinjau Stempel" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-400 text-center">Stempel Otomatis</span>
                  )}
                </div>
                <label className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#D91B24] px-4 text-xs font-bold text-white hover:bg-[#B5151D] cursor-pointer">
                  {uploadingAsset === 'stamp' ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>Memproses...</TextShimmer>
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      <span>Unggah Stempel/TTD</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload('stampDataUrl', e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Isi Teks, Lencana Opsional & Rasio Kartu Pratinjau Tautan WhatsApp */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-5">
            <div>
              <p className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <Share2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Isi Teks &amp; Gambar Pratinjau Tautan WhatsApp</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Atur judul, keterangan, lencana opsional, serta ukuran rasio gambar kartu yang tampil saat tautan dibagikan di WhatsApp.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold mb-1">Judul Pratinjau Tautan</label>
                <input
                  type="text"
                  value={form.previewTitle || ''}
                  onChange={(e) => setForm({ ...form, previewTitle: e.target.value })}
                  placeholder="Tarbiyah Printing — Percetakan & Souvenir Custom"
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Keterangan / Isi Teks Pratinjau Tautan</label>
                <input
                  type="text"
                  value={form.previewDescription || ''}
                  onChange={(e) => setForm({ ...form, previewDescription: e.target.value })}
                  placeholder="Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan"
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs sm:text-sm"
                />
              </div>
            </div>

            {/* Kontrol Show/Hide & Edit Lencana Kecil di Atas Judul Gambar */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Lencana Merah di Atas Nama Usaha (Opsional)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Matikan agar kartu pratinjau tampil bersih tanpa tulisan tambahan, atau aktifkan untuk menampilkan label kustom.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(form.previewBadgeEnabled)}
                    onChange={(e) => setForm({ ...form, previewBadgeEnabled: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#D91B24]"
                  />
                  <span className={form.previewBadgeEnabled ? 'text-[#D91B24]' : 'text-slate-500'}>
                    {form.previewBadgeEnabled ? 'Tampilkan Lencana' : 'Disembunyikan'}
                  </span>
                </label>
              </div>

              {form.previewBadgeEnabled && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Isi Teks Lencana
                  </label>
                  <input
                    type="text"
                    value={form.previewBadgeText || ''}
                    onChange={(e) => setForm({ ...form, previewBadgeText: e.target.value })}
                    placeholder="Contoh: CETAK CEPAT & BERKUALITAS"
                    maxLength={40}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs sm:text-sm"
                  />
                </div>
              )}
            </div>

            {/* Pilihan Rasio / Ukuran Gambar Pratinjau */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-900 dark:text-white">
                  Ukuran &amp; Rasio Gambar Pratinjau Link
                </label>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  Aktif: {activePreviewDim.width} × {activePreviewDim.height} px ({activePreviewDim.orientation})
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {PREVIEW_ASPECT_OPTIONS.map((opt) => {
                  const selected = (form.previewAspectRatio || '1.91:1') === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setForm({ ...form, previewAspectRatio: opt.value })}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#1E2D7D] bg-[#1E2D7D] text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold tabular-nums">{opt.shortLabel}</span>
                        <span
                          className={`text-[10px] font-semibold ${
                            selected ? 'text-blue-200' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {opt.orientation}
                        </span>
                      </div>
                      <p
                        className={`mt-1 font-mono text-[10px] tabular-nums ${
                          selected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.width}×{opt.height}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pratinjau Langsung Sesuai Rasio Terpilih */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-7 flex items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-950/90 p-3 min-h-[220px]">
                {waPreviewUrl ? (
                  <img
                    src={waPreviewUrl}
                    alt="Pratinjau Kartu Tautan WhatsApp"
                    className="max-h-[340px] w-auto max-w-full rounded-xl object-contain shadow-md"
                  />
                ) : (
                  <div className="py-12 text-xs text-slate-400">Menyiapkan pratinjau kartu WhatsApp...</div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-3">
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Otomatis Diperbarui Saat Disimpan</span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Begitu Anda klik <strong>Simpan Profil Bisnis &amp; Nota</strong>, judul, teks keterangan, lencana, logo, dan gambar kartu pratinjau tautan WhatsApp (<strong>{activePreviewDim.width}×{activePreviewDim.height}</strong>) <strong>langsung diperbarui otomatis</strong>.
                </p>

                {waPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => triggerDownloadDataUrl(waPreviewUrl, `og-preview-${activePreviewDim.value.replace(':', 'x')}.jpg`)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Gambar Pratinjau</span>
                  </button>
                )}

                {isSuperAdmin && !form.githubRepo && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-2.5 leading-relaxed">
                    Tip Super Admin: Isi pengaturan <strong>Sinkronisasi Otomatis GitHub Pages</strong> di tab <em>Backend GAS, Drive &amp; WhatsApp</em> sekali saja agar pratinjau link statis di domain utama ikut berubah otomatis saat tombol Simpan ditekan.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-6 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>Simpan Profil Bisnis &amp; Nota</span>
            </button>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: REKENING PEMBAYARAN PADA NOTA                                  */}
      {/* ===================================================================== */}
      {sectionTab === 'banks' && (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
                <Landmark className="h-4 w-4" />
                <span>Rekening Pembayaran pada Nota</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Daftar rekening di bawah akan otomatis ditampilkan pada lembar nota resmi pelanggan.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddBank}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Rekening</span>
            </button>
          </div>

          <div className="space-y-3">
            {(form.bankAccounts || []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada rekening bank. Klik tombol <strong>Tambah Rekening</strong> di atas untuk menambahkan.
              </div>
            ) : (
              (form.bankAccounts || []).map((bank, idx) => (
                <div
                  key={bank.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3"
                >
                  <input
                    type="text"
                    value={bank.bankName}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        bankAccounts: prev.bankAccounts.map((b, i) => (i === idx ? { ...b, bankName: e.target.value } : b)),
                      }))
                    }
                    placeholder="Nama Bank (mis. BSI / BCA)"
                    className="sm:col-span-4 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={bank.accountNumber}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        bankAccounts: prev.bankAccounts.map((b, i) =>
                          i === idx ? { ...b, accountNumber: e.target.value } : b
                        ),
                      }))
                    }
                    placeholder="Nomor Rekening"
                    className="sm:col-span-4 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                  />
                  <input
                    type="text"
                    value={bank.accountHolder}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        bankAccounts: prev.bankAccounts.map((b, i) =>
                          i === idx ? { ...b, accountHolder: e.target.value } : b
                        ),
                      }))
                    }
                    placeholder="Atas Nama"
                    className="sm:col-span-3 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        bankAccounts: prev.bankAccounts.filter((_, i) => i !== idx),
                      }))
                    }
                    className="sm:col-span-1 inline-flex h-10 w-10 items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-6 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>Simpan Profil Bisnis &amp; Nota</span>
            </button>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: BACKEND GAS, DRIVE, WA WAPISENDER & KODE AKSES (SUPER ADMIN)   */}
      {/* ===================================================================== */}
      {sectionTab === 'backend' && isSuperAdmin && (
        <div className="space-y-6">
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
            <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
              <Globe className="h-4 w-4" />
              <span>1. Koneksi Backend Google Apps Script &amp; Google Drive</span>
            </h3>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold">URL Web App Google Apps Script (.../exec)</label>
                <button
                  type="button"
                  onClick={() => {
                    resetGasUrlToDefault();
                    setGasUrlInput(DEFAULT_GAS_WEBAPP_URL);
                    onNotify('URL Web App dikembalikan ke endpoint utama.');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Gunakan URL Bawaan</span>
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={gasUrlInput}
                  onChange={(e) => setGasUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={testingGas}
                  onClick={handleTestGas}
                  className="h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {testingGas ? (
                    <>
                      <TypingDots className="text-[#1E2D7D]" />
                      <TextShimmer>Menguji...</TextShimmer>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span>Tes Koneksi GAS</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold inline-flex items-center gap-1.5">
                <FolderOpen className="h-3.5 w-3.5 text-[#D91B24]" />
                <span>Link / ID Folder Google Drive (Arsip Aset &amp; Nota)</span>
              </label>
              <input
                type="text"
                value={form.driveFolderId || ''}
                onChange={(e) => setForm({ ...form, driveFolderId: e.target.value })}
                placeholder="Tempel link folder Drive atau ID folder (contoh: 1AbCdeFgHiJkLmNoPqR)"
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-xs"
              />
              {form.driveFolderId && (
                <p className="text-[11px] text-slate-500 font-mono">
                  ID Folder terdeteksi: <strong>{extractDriveFolderId(form.driveFolderId)}</strong>
                </p>
              )}
            </div>
          </section>

          {/* 2. Backup Otomatis Harian Spreadsheet (00.00 · Simpan 14 Hari) */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
                  <HardDriveDownload className="h-4 w-4 text-emerald-600" />
                  <span>2. Backup Otomatis Harian Spreadsheet (Pukul 00.00 · 14 Hari)</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Setiap hari pukul <strong>00.00</strong>, sistem hanya membuat salinan utuh Spreadsheet asli beserta seluruh sheet &amp; isinya (dengan tanggal di nama file) ke folder Google Drive di bawah. Salinan yang melewati batas masa simpan otomatis dipindahkan ke Sampah Drive sehingga hanya tersisa <strong>{form.backupRetentionDays || 14} file terbaru</strong>.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingBackup}
                onClick={() => void loadBackupStatus()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingBackup ? 'animate-spin' : ''}`} />
                <span>Segarkan Status</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-9 space-y-1.5">
                <label className="block text-xs font-bold inline-flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Link / ID Folder Google Drive Khusus Backup Spreadsheet</span>
                </label>
                <input
                  type="text"
                  value={form.backupFolderId || ''}
                  onChange={(e) => setForm({ ...form, backupFolderId: e.target.value })}
                  placeholder="Tempel link folder Google Drive tujuan backup (contoh: https://drive.google.com/drive/folders/1AbC...)"
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-xs"
                />
                {form.backupFolderId && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono">
                    <span>
                      ID Folder Backup: <strong>{extractDriveFolderId(form.backupFolderId)}</strong>
                    </span>
                    {backupStatus?.backupFolderUrl && (
                      <a
                        href={backupStatus.backupFolderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1E2D7D] dark:text-blue-400 font-sans font-bold hover:underline"
                      >
                        <span>Buka Folder ({backupStatus.backupFolderName || 'Drive'})</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold">Batas Simpan (Hari)</label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={form.backupRetentionDays || 14}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      backupRetentionDays: Math.min(90, Math.max(1, Number(e.target.value || 14))),
                    })
                  }
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-sm font-bold tabular-nums"
                />
                <p className="text-[11px] text-slate-500">Bawaan: 14 hari (14 file).</p>
              </div>
            </div>

            {/* Panel Status & Tombol Aksi Backup */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {backupStatus?.triggerActive ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Jadwal Otomatis 00.00 Aktif</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-xs font-extrabold text-amber-800 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5" />
                        <span>Jadwal Otomatis 00.00 Belum Aktif</span>
                      </span>
                    )}

                    <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      {backupStatus?.files?.length ?? 0} / {backupStatus?.retentionDays || form.backupRetentionDays || 14} salinan tersimpan
                    </span>
                  </div>

                  {(backupStatus?.lastRunAt || form.backupLastRunAt) && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Backup terakhir:{' '}
                      <strong className="text-slate-900 dark:text-slate-200">
                        {formatDateTimeId(backupStatus?.lastRunAt || form.backupLastRunAt)}
                      </strong>
                      {(backupStatus?.lastFileUrl || form.backupLastFileUrl) && (
                        <>
                          {' '}·{' '}
                          <a
                            href={backupStatus?.lastFileUrl || form.backupLastFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[#1E2D7D] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                          >
                            <span>{backupStatus?.lastFileName || form.backupLastFileName || 'Buka Salinan'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </>
                      )}
                    </p>
                  )}

                  {backupStatus?.message && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">{backupStatus.message}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={togglingBackup}
                    onClick={() => void handleToggleBackupTrigger(!backupStatus?.triggerActive)}
                    className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                      backupStatus?.triggerActive
                        ? 'border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-[#D91B24] dark:text-rose-300 hover:bg-rose-100'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {togglingBackup ? (
                      <>
                        <TypingDots dotClassName={backupStatus?.triggerActive ? 'bg-[#D91B24]' : 'bg-white'} />
                        <TextShimmer light={!backupStatus?.triggerActive}>Mengatur...</TextShimmer>
                      </>
                    ) : backupStatus?.triggerActive ? (
                      <>
                        <Clock className="h-3.5 w-3.5" />
                        <span>Nonaktifkan Jadwal 00.00</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Aktifkan Jadwal 00.00</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={runningBackupNow}
                    onClick={() => void handleRunBackupNow()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {runningBackupNow ? (
                      <>
                        <TypingDots dotClassName="bg-white" />
                        <TextShimmer light>Menyalin Spreadsheet...</TextShimmer>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Backup Sekarang (Tes Manual)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Daftar Salinan Backup yang Tersimpan di Drive */}
              {backupStatus && backupStatus.files.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Daftar Salinan Backup di Folder Drive ({backupStatus.files.length} file terbaru):
                  </p>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    {backupStatus.files.map((file) => (
                      <div
                        key={file.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Dibuat: {formatDateTimeId(file.createdAt)}
                          </p>
                        </div>
                        <a
                          href={file.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          <span>Buka</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 3. Koneksi WhatsApp Gateway (WapiSender) */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
            <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
              <Server className="h-4 w-4 text-emerald-600" />
              <span>3. Koneksi WhatsApp Gateway (WapiSender)</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Provider WA Gateway</label>
                <select
                  value={form.waGatewayProvider || 'wapisender'}
                  onChange={(e) => {
                    const nextProvider = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      waGatewayProvider: nextProvider,
                      waGatewayUrl:
                        nextProvider === 'wapisender' && (!prev.waGatewayUrl || !/wapisender/i.test(prev.waGatewayUrl))
                          ? 'https://wapisender.id/api'
                          : prev.waGatewayUrl,
                    }));
                  }}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-sm"
                >
                  <option value="wapisender">WapiSender (wapisender.id — Direkomendasikan)</option>
                  <option value="none">Tidak Aktif (Manual wa.me)</option>
                  <option value="fonnte">Fonnte</option>
                  <option value="wablas">Wablas</option>
                  <option value="custom">Custom Webhook JSON</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  {form.waGatewayProvider === 'wapisender' ? 'Base API URL WapiSender' : 'Endpoint URL Gateway'}
                </label>
                <input
                  type="url"
                  value={form.waGatewayUrl || ''}
                  onChange={(e) => setForm({ ...form, waGatewayUrl: e.target.value })}
                  placeholder={
                    form.waGatewayProvider === 'wapisender'
                      ? 'https://wapisender.id/api'
                      : 'https://api.fonnte.com/send'
                  }
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  {form.waGatewayProvider === 'wapisender' ? 'API Key WapiSender' : 'API Token Gateway'}
                </label>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={form.waGatewayToken || ''}
                    onChange={(e) => setForm({ ...form, waGatewayToken: e.target.value })}
                    placeholder={
                      form.waGatewayProvider === 'wapisender' ? 'Masukkan API Key akun' : 'Masukkan token API gateway'
                    }
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-3 pr-10 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {form.waGatewayProvider === 'wapisender' && (
                <div>
                  <label className="block text-xs font-bold mb-1">Device Key WapiSender</label>
                  <input
                    type="text"
                    value={form.waDeviceKey || ''}
                    onChange={(e) => setForm({ ...form, waDeviceKey: e.target.value })}
                    placeholder="Contoh: WAPI-XXXXXX"
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs"
                  />
                </div>
              )}
            </div>

            {form.waGatewayProvider === 'wapisender' && (
              <WapiSenderControlPanel
                session={session}
                gasUrl={gasUrlInput.trim()}
                waGatewayUrl={form.waGatewayUrl || 'https://wapisender.id/api'}
                waGatewayToken={form.waGatewayToken || ''}
                waDeviceKey={form.waDeviceKey || ''}
                waWebhookAutoReply={Boolean(form.waWebhookAutoReply)}
                onChangeWebhookAutoReply={(val) => setForm((prev) => ({ ...prev, waWebhookAutoReply: val }))}
                onSaveNow={saveBackendSettings}
                onWaStatusSync={onWaStatusSync}
                onNotify={onNotify}
              />
            )}

            {/* Kontrol Tampilan Menu Live Chat untuk Admin & Pemilik */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    Tampilkan Menu Live Chat untuk Admin &amp; Pemilik
                  </p>
                  <span
                    className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[10px] font-extrabold ${
                      form.liveChatEnabledForAdmin
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {form.liveChatEnabledForAdmin ? 'Aktif untuk Admin' : 'Disembunyikan dari Admin'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Saat nonaktif, menu <strong>Live Chat</strong> disembunyikan dari akun Admin &amp; Pemilik (hanya tampil di panel Super Admin untuk pengujian &amp; penyempurnaan). Menu lain tetap tampil normal.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(form.liveChatEnabledForAdmin)}
                disabled={togglingLiveChatAccess}
                onClick={() => void handleToggleLiveChatForAdmin(!form.liveChatEnabledForAdmin)}
                className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  form.liveChatEnabledForAdmin
                    ? 'border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {togglingLiveChatAccess ? (
                  <>
                    <TypingDots dotClassName={form.liveChatEnabledForAdmin ? 'bg-amber-700' : 'bg-white'} />
                    <TextShimmer light={!form.liveChatEnabledForAdmin}>Menyimpan...</TextShimmer>
                  </>
                ) : form.liveChatEnabledForAdmin ? (
                  <span>Sembunyikan dari Admin</span>
                ) : (
                  <span>Aktifkan untuk Admin</span>
                )}
              </button>
            </div>

            {/* 4. Sinkronisasi Otomatis Pratinjau Tautan WA ke GitHub Pages */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-1.5">
                  <GitBranch className="h-4 w-4 text-emerald-600" />
                  <span>4. Sinkronisasi Otomatis Pratinjau Link WhatsApp ke GitHub Pages (Sekali Atur)</span>
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Setelah diisi sekali di sini, setiap kali Admin/Pemilik mengubah logo atau teks pratinjau link lalu menekan <strong>Simpan</strong>, server GAS otomatis memperbarui <code className="font-mono">public/og-preview.jpg</code>, <code className="font-mono">public/favicon.png</code>, dan <code className="font-mono">index.html</code> di GitHub tanpa perlu unduh &amp; unggah manual.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Repository GitHub (owner/repo)</label>
                  <input
                    type="text"
                    value={form.githubRepo || ''}
                    onChange={(e) => setForm({ ...form, githubRepo: e.target.value })}
                    placeholder="Contoh: username/tarbiyahprinting"
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Branch Utama</label>
                  <input
                    type="text"
                    value={form.githubBranch || 'main'}
                    onChange={(e) => setForm({ ...form, githubBranch: e.target.value })}
                    placeholder="main"
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">GitHub Personal Access Token (PAT)</label>
                  <div className="relative">
                    <input
                      type={showGithubToken ? 'text' : 'password'}
                      value={form.githubToken || ''}
                      onChange={(e) => setForm({ ...form, githubToken: e.target.value })}
                      placeholder="ghp_... atau github_pat_..."
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-3 pr-10 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGithubToken((v) => !v)}
                      aria-label={showGithubToken ? 'Sembunyikan Token' : 'Tampilkan Token'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showGithubToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Data Contoh (Dummy) Semua Menu */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border p-4">
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Database className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                  <span>Muat Data Contoh (Dummy) ke Semua Menu</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mengisi contoh Pelanggan, Calon Pelanggan, Pesanan, Nota, Live Chat (dengan label &amp; penugasan CS), dan Log Pesan Massal tanpa menimpa data asli yang sudah ada.
                </p>
              </div>
              <button
                type="button"
                disabled={seedingDummy}
                onClick={() => void handleSeedDummyData()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#1E2D7D] bg-[#1E2D7D]/10 dark:bg-blue-950/50 px-4 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-[#1E2D7D] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {seedingDummy ? (
                  <>
                    <TypingDots className="text-[#1E2D7D]" />
                    <TextShimmer>Mengisi Data Contoh...</TextShimmer>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Isi Data Contoh (Dummy)</span>
                  </>
                )}
              </button>
            </div>

            {/* Kode Akses Super Admin + Tombol Simpan Bawah */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex-1">
                <label className="block text-xs font-bold mb-1 inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
                  <span>Perbarui Kode Akses Super Admin (Opsional)</span>
                </label>
                <input
                  type="password"
                  value={newSuperCode}
                  onChange={(e) => setNewSuperCode(e.target.value)}
                  placeholder="Kosongkan jika tetap menggunakan kode akses saat ini"
                  className="w-full sm:w-96 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-sm"
                />
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Gunakan kode akses yang kuat dan rahasia untuk menjaga keamanan pengaturan backend aplikasi.
                </p>
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-6 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#B5151D] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>Simpan Pengaturan Backend &amp; WA</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </form>
  );
};
