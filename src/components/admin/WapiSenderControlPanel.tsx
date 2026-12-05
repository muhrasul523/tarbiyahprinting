import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Wallet,
  Webhook,
  XCircle,
} from 'lucide-react';
import type { AuthSession, WapiDeviceStatusResponse, WapiValidationItem } from '../../types';
import { api } from '../../services/api';
import { sanitizeWaInput } from '../../utils/formatters';
import { TextShimmer, TypingDots } from '../common/LoadingEffects';

interface WapiSenderControlPanelProps {
  session: AuthSession;
  gasUrl: string;
  waGatewayUrl: string;
  waGatewayToken: string;
  waDeviceKey: string;
  waWebhookAutoReply: boolean;
  onChangeWebhookAutoReply: (val: boolean) => void;
  onSaveNow: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const WapiSenderControlPanel: React.FC<WapiSenderControlPanelProps> = ({
  session,
  gasUrl,
  waGatewayUrl,
  waGatewayToken,
  waDeviceKey,
  waWebhookAutoReply,
  onChangeWebhookAutoReply,
  onSaveNow,
  onNotify,
}) => {
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusData, setStatusData] = useState<WapiDeviceStatusResponse | null>(null);

  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [validatingNumber, setValidatingNumber] = useState(false);
  const [validationResult, setValidationResult] = useState<WapiValidationItem | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [testDeliveryInfo, setTestDeliveryInfo] = useState<string>('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const buildOverrides = () => ({
    waGatewayUrl: waGatewayUrl.trim() || 'https://wapisender.id/api',
    waGatewayToken: waGatewayToken.trim(),
    waDeviceKey: waDeviceKey.trim(),
  });

  const handleCopyWebhook = async () => {
    if (!gasUrl) return;
    try {
      await navigator.clipboard.writeText(gasUrl);
      setCopiedWebhook(true);
      window.setTimeout(() => setCopiedWebhook(false), 1800);
      onNotify('URL Webhook berhasil disalin. Tempel di pengaturan Device WapiSender.');
    } catch {
      onNotify('Gagal menyalin URL Webhook.', 'error');
    }
  };

  const handleCheckStatus = async () => {
    if (!waGatewayToken.trim()) {
      onNotify('Isi API Key WapiSender terlebih dahulu.', 'error');
      return;
    }
    setStatusLoading(true);
    try {
      const res = await api.wapiDeviceStatus(session, buildOverrides());
      setStatusData(res);
      if (res.device?.status?.toLowerCase() === 'connected') {
        onNotify(`Perangkat WapiSender terhubung (${res.device.phone || res.device.name || 'Aktif'}).`);
      } else if (res.deviceError && !res.profile) {
        onNotify(res.deviceError, 'error');
      } else {
        onNotify('Status akun & perangkat WapiSender berhasil diperbarui.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memeriksa status WapiSender.', 'error');
    } finally {
      setStatusLoading(false);
    }
  };

  const handleValidateTestNumber = async () => {
    if (!testPhone.trim()) {
      onNotify('Masukkan nomor WhatsApp yang ingin diperiksa.', 'error');
      return;
    }
    setValidatingNumber(true);
    setValidationResult(null);
    try {
      const res = await api.wapiValidateNumbers(session, [testPhone], buildOverrides());
      const first = res.results?.[0] || null;
      setValidationResult(first);
      if (first?.valid) {
        onNotify(`Nomor ${first.phone} terdaftar aktif di WhatsApp.`);
      } else {
        onNotify(`Nomor ${first?.phone || testPhone} tidak terdaftar di WhatsApp.`, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memvalidasi nomor WhatsApp.', 'error');
    } finally {
      setValidatingNumber(false);
    }
  };

  const handleSendTest = async () => {
    if (!testPhone.trim()) {
      onNotify('Masukkan nomor WhatsApp tujuan pesan tes.', 'error');
      return;
    }
    setSendingTest(true);
    setTestDeliveryInfo('');
    try {
      const res = await api.wapiSendTest(session, {
        targetWa: testPhone,
        message: testMessage.trim() || undefined,
        ...buildOverrides(),
      });
      const detail = [
        'Terkirim via WapiSender',
        res.messageId ? `ID: ${res.messageId}` : '',
        res.waStatus ? `Status: ${res.waStatus}` : '',
      ]
        .filter(Boolean)
        .join(' • ');
      setTestDeliveryInfo(detail);
      onNotify('Pesan uji WhatsApp berhasil dikirim via WapiSender!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan uji.', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const deviceStatusRaw = String(statusData?.device?.status || '').toLowerCase();
  const isConnected = deviceStatusRaw === 'connected' || deviceStatusRaw === 'open' || deviceStatusRaw === 'ready';

  return (
    <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-5">
      {/* Header Status Perangkat */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
              <Smartphone className="h-4 w-4" />
              <span>Status Koneksi &amp; Pengujian WapiSender</span>
            </span>
            {statusData?.device && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isConnected
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-white' : 'bg-amber-500'}`} />
                {isConnected ? 'Terhubung' : statusData.device.status || 'Terputus'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
            Penautan perangkat WhatsApp dikelola langsung di dashboard WapiSender. Gunakan tombol di bawah untuk menyimpan kredensial, memeriksa status, dan menguji pengiriman.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={statusLoading}
            onClick={() => void handleCheckStatus()}
            className="h-10 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 disabled:opacity-60 cursor-pointer"
          >
            {statusLoading ? (
              <>
                <TypingDots className="text-emerald-600" />
                <TextShimmer>Memeriksa...</TextShimmer>
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Cek Status &amp; Saldo</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSaveNow}
            className="h-10 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Simpan Koneksi WA</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Info Akun & Device */}
      {statusData && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Wallet className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
              <span>Akun WapiSender</span>
            </p>
            {statusData.profile ? (
              <div className="mt-1 space-y-0.5">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {statusData.profile.name || statusData.profile.username || 'Akun Aktif'}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  Saldo: Rp {Number(statusData.profile.balance || 0).toLocaleString('id-ID')}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                {statusData.profileError || 'Gagal memuat profil.'}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <PhoneCall className="h-3.5 w-3.5 text-emerald-600" />
              <span>Perangkat &amp; Nomor WA</span>
            </p>
            {statusData.device ? (
              <div className="mt-1 space-y-0.5">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {statusData.device.name || statusData.device.unique_id || waDeviceKey}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {statusData.device.phone ? `+${statusData.device.phone}` : 'Belum ada nomor tertaut'}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                {statusData.deviceError || 'Periksa Device Key Anda.'}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D91B24]" />
              <span>Paket Langganan</span>
            </p>
            {statusData.device?.subscription ? (
              <div className="mt-1 space-y-0.5">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {statusData.device.subscription.package_name || 'Aktif'}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  {statusData.device.subscription.is_expired
                    ? 'Kedaluwarsa'
                    : `Berlaku s/d ${statusData.device.subscription.end_date || '-'}`}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Info paket belum tersedia.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Grid 2 Kolom: Uji Kirim & Webhook Live Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Uji Kirim & Cek Nomor WA Aktif */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <p className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <span>Uji Kirim Pesan &amp; Cek Nomor WA Aktif</span>
          </p>

          <div className="space-y-2.5">
            <input
              type="tel"
              inputMode="numeric"
              value={testPhone}
              onChange={(e) => {
                setTestPhone(sanitizeWaInput(e.target.value));
                setValidationResult(null);
              }}
              placeholder="Nomor WA tujuan tes (contoh: 6281234567890)"
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs tabular-nums"
            />
            <textarea
              rows={2}
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              placeholder="Pesan uji opsional (kosongkan untuk memakai pesan tes bawaan Tarbiyah Printing)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 py-2 text-xs"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={validatingNumber}
                onClick={() => void handleValidateTestNumber()}
                className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
              >
                {validatingNumber ? (
                  <>
                    <TypingDots className="text-[#1E2D7D]" />
                    <TextShimmer>Mengecek...</TextShimmer>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
                    <span>Cek Aktif WA</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={sendingTest}
                onClick={() => void handleSendTest()}
                className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {sendingTest ? (
                  <>
                    <TypingDots dotClassName="bg-white" />
                    <TextShimmer light>Mengirim...</TextShimmer>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>Kirim Pesan Tes</span>
                  </>
                )}
              </button>
            </div>

            {validationResult && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                  validationResult.valid
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                }`}
              >
                {validationResult.valid ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {validationResult.valid
                    ? `Nomor ${validationResult.phone} aktif di WhatsApp.`
                    : `Nomor ${validationResult.phone} tidak terdaftar di WhatsApp.`}
                </span>
              </div>
            )}

            {testDeliveryInfo && (
              <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-3 py-2 text-[11px] font-semibold text-[#1E2D7D] dark:text-blue-300">
                {testDeliveryInfo}
              </div>
            )}
          </div>
        </div>

        {/* Webhook Masuk untuk Live Chat & Auto-Reply CEK */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div>
            <p className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Webhook className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
              <span>Webhook Live Chat &amp; Auto-Balas Cek Pesanan</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Tempel URL di bawah ke kolom <strong>Webhook URL</strong> perangkat Anda di dashboard WapiSender agar semua chat pelanggan masuk ke menu <strong>Live Chat</strong> dan sheet <code className="font-mono">WaInbox</code>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={gasUrl || 'Isi URL Web App Google Apps Script terlebih dahulu'}
              className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-300"
            />
            <button
              type="button"
              disabled={!gasUrl}
              onClick={() => void handleCopyWebhook()}
              className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {copiedWebhook ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedWebhook ? 'Tersalin' : 'Salin URL'}</span>
            </button>
          </div>

          <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={waWebhookAutoReply}
              onChange={(e) => onChangeWebhookAutoReply(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1E2D7D] focus:ring-[#1E2D7D]"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <strong>Aktifkan Auto-Balas Perintah &ldquo;CEK&rdquo;</strong> — Pelanggan yang mengirim{' '}
              <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]">CEK</code> atau{' '}
              <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]">CEK TP-2026...</code>{' '}
              otomatis dibalas status terbaru pesanannya (pesan grup diabaikan).
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};
