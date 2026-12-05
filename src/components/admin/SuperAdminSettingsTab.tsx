import React, { useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  Globe,
  KeyRound,
  Landmark,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSettings, AuthSession, BankAccount } from '../../types';
import { api, DEFAULT_GAS_WEBAPP_URL, getGasUrl, resetGasUrlToDefault, setGasUrl } from '../../services/api';
import { extractDriveFolderId } from '../../utils/formatters';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { TextShimmer, TypingDots } from '../common/LoadingEffects';

interface SuperAdminSettingsTabProps {
  settings: AppSettings;
  session: AuthSession;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

function compressImageFile(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas tidak tersedia.'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const SuperAdminSettingsTab: React.FC<SuperAdminSettingsTabProps> = ({
  settings,
  session,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const [form, setForm] = useState<AppSettings>({
    ...settings,
    bankAccounts: settings.bankAccounts?.length ? settings.bankAccounts.map((b) => ({ ...b })) : [],
  });
  const [gasUrlInput, setGasUrlInput] = useState(getGasUrl());
  const [newSuperCode, setNewSuperCode] = useState('');
  const [testingGas, setTestingGas] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'stamp' | null>(null);

  const handleImageUpload = async (field: 'logoDataUrl' | 'stampDataUrl', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(field === 'logoDataUrl' ? 'logo' : 'stamp');
    try {
      const dataUrl = await compressImageFile(file, field === 'logoDataUrl' ? 420 : 520);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
      onNotify(`${field === 'logoDataUrl' ? 'Logo' : 'Stempel / Tanda Tangan'} siap disimpan. Klik Simpan Semua Pengaturan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses gambar.', 'error');
    } finally {
      setUploadingAsset(null);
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
        onNotify('Koneksi Google Apps Script berhasil! Silakan muat ulang atau simpan pengaturan.');
      } else {
        onNotify(`Gagal terhubung ke GAS: ${res.error || 'Periksa izin Web App Anyone.'}`, 'error');
      }
    } finally {
      setTestingGas(false);
    }
  };

  const handleSaveAll = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedGas = gasUrlInput.trim();
    setGasUrl(cleanedGas);
    const cleanedBanks = (form.bankAccounts || []).filter((b) => b.bankName.trim() && b.accountNumber.trim());
    const payload = {
      ...form,
      bankAccounts: cleanedBanks,
      driveFolderId: extractDriveFolderId(form.driveFolderId || ''),
      newSuperAdminCode: newSuperCode.trim() || undefined,
    };
    setNewSuperCode('');

    void onRunBackground({
      label: 'Menyimpan pengaturan identitas nota, Drive & integrasi...',
      doneLabel: 'Semua pengaturan berhasil disimpan',
      task: () => api.saveSettings(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Pengaturan Identitas Nota, Drive &amp; Integrasi
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Khusus Super Admin — ubah logo, stempel/tanda tangan, rekening nota, folder Google Drive, URL GAS, &amp; WA Gateway.
          </p>
        </div>
        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-5 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          <span>Simpan Semua Pengaturan</span>
        </button>
      </div>

      {/* 1. Identitas Usaha & Kop Nota */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300">
          1. Identitas Usaha &amp; Kop Nota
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
            <label className="block text-xs font-bold mb-1">Tagline</label>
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
            <label className="block text-xs font-bold mb-1">Nomor WA Resmi Admin</label>
            <input
              type="tel"
              value={form.whatsappAdmin}
              onChange={(e) => setForm({ ...form, whatsappAdmin: e.target.value })}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Email Order</label>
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
          <label className="block text-xs font-bold mb-1">Catatan Kaki Nota (Footer)</label>
          <textarea
            rows={2}
            value={form.invoiceFooterNote}
            onChange={(e) => setForm({ ...form, invoiceFooterNote: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
        </div>
      </section>

      {/* 2. Logo & Stempel / Tanda Tangan */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300">
          2. Logo Brand &amp; Stempel / Tanda Tangan Nota
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Logo Kop Nota &amp; Header</p>
              {form.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, logoDataUrl: '' })}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Reset Default
                </button>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="h-20 w-20 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden p-1.5 shrink-0">
                {form.logoDataUrl ? (
                  <img src={form.logoDataUrl} alt="Preview Logo" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-xs font-bold text-slate-400">Default TP</span>
                )}
              </div>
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
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Stempel / Tanda Tangan Pengesahan</p>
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
                  <img src={form.stampDataUrl} alt="Preview Stempel" className="max-h-full max-w-full object-contain" />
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
      </section>

      {/* 3. Multi-Rekening Pembayaran */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
            <Landmark className="h-4 w-4" />
            <span>3. Rekening Pembayaran pada Nota</span>
          </h3>
          <button
            type="button"
            onClick={handleAddBank}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Rekening</span>
          </button>
        </div>

        <div className="space-y-3">
          {(form.bankAccounts || []).map((bank, idx) => (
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
          ))}
        </div>
      </section>

      {/* 4. Backend GAS, Google Drive, WA Gateway & Kode Akses */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <h3 className="text-sm font-extrabold text-[#1E2D7D] dark:text-blue-300 inline-flex items-center gap-2">
          <Globe className="h-4 w-4" />
          <span>4. Koneksi Backend GAS, Google Drive &amp; WA Gateway</span>
        </h3>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-bold">URL Web App Google Apps Script (.../exec)</label>
            <button
              type="button"
              onClick={() => {
                resetGasUrlToDefault();
                setGasUrlInput(DEFAULT_GAS_WEBAPP_URL);
                onNotify('URL Web App dikembalikan ke endpoint utama tarbiyahprinting.web.id.');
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-bold mb-1">Provider WA Gateway</label>
            <select
              value={form.waGatewayProvider || 'none'}
              onChange={(e) => setForm({ ...form, waGatewayProvider: e.target.value })}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 text-sm"
            >
              <option value="none">Tidak Aktif (Manual wa.me)</option>
              <option value="fonnte">Fonnte</option>
              <option value="wablas">Wablas</option>
              <option value="custom">Custom Webhook JSON</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Endpoint URL Gateway</label>
            <input
              type="url"
              value={form.waGatewayUrl || ''}
              onChange={(e) => setForm({ ...form, waGatewayUrl: e.target.value })}
              placeholder="https://api.fonnte.com/send"
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">API Token Gateway</label>
            <input
              type="password"
              value={form.waGatewayToken || ''}
              onChange={(e) => setForm({ ...form, waGatewayToken: e.target.value })}
              placeholder="Masukkan token API gateway"
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="block text-xs font-bold mb-1 inline-flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
            <span>Perbarui Kode Akses Super Admin (Opsional)</span>
          </label>
          <input
            type="password"
            value={newSuperCode}
            onChange={(e) => setNewSuperCode(e.target.value)}
            placeholder="Kosongkan jika tetap menggunakan kode saat ini (bawaan awal: .)"
            className="w-full sm:w-96 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-sm"
          />
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Demi keamanan, segera ganti kode sementara <code className="font-mono font-bold">.</code> dengan kode rahasia yang kuat setelah proses deploy selesai.
          </p>
        </div>
      </section>
    </form>
  );
};
