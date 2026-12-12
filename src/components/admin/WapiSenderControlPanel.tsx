import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  MessageSquare,
  PhoneCall,
  QrCode,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Unlink,
  Wallet,
  Webhook,
  XCircle,
} from 'lucide-react';
import type { AuthSession, WapiDeviceStatusResponse, WapiValidationItem } from '../../types';
import { api } from '../../services/api';
import { sanitizeWaInput } from '../../utils/formatters';
import {
  isAlreadyConnectedMessage,
  isWapiDeviceConnected,
  normalizeQrDurationMs,
  resolveQrImageDataUrl,
} from '../../utils/qrHelper';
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
  onWaStatusSync?: (res: WapiDeviceStatusResponse) => void;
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
  onWaStatusSync,
  onNotify,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';

  const [statusLoading, setStatusLoading] = useState(false);
  const [statusData, setStatusData] = useState<WapiDeviceStatusResponse | null>(null);

  // Tautkan WhatsApp (Khusus Super Admin: Scan QR Code / Pairing Code)
  const [connectMode, setConnectMode] = useState<'qr' | 'pair'>('qr');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [qrErrorText, setQrErrorText] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState(0);
  const [qrRemainSec, setQrRemainSec] = useState(0);

  const [pairPhone, setPairPhone] = useState('');
  const [pairLoading, setPairLoading] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [copiedPair, setCopiedPair] = useState(false);

  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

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

  const isConnected = isWapiDeviceConnected(statusData?.device as Record<string, unknown> | null | undefined);

  const markConnectedLocally = () => {
    setQrImageUrl('');
    setQrErrorText('');
    setQrExpiresAt(0);
    setPairCode('');
    const next: WapiDeviceStatusResponse = {
      ok: true,
      profile: statusData?.profile || null,
      device: {
        ...(statusData?.device || {}),
        name: statusData?.device?.name || waDeviceKey || 'WhatsApp Bisnis',
        status: 'connected',
      },
    };
    setStatusData(next);
    onWaStatusSync?.(next);
  };

  // Hitung mundur masa berlaku QR Code
  useEffect(() => {
    if (!qrImageUrl || !qrExpiresAt) {
      setQrRemainSec(0);
      return;
    }
    const updateRemain = () => {
      const diff = Math.max(0, Math.ceil((qrExpiresAt - Date.now()) / 1000));
      setQrRemainSec(diff);
    };
    updateRemain();
    const timer = window.setInterval(updateRemain, 1000);
    return () => window.clearInterval(timer);
  }, [qrImageUrl, qrExpiresAt]);

  // Auto-cek koneksi setiap 4 detik saat QR sedang ditampilkan agar langsung terdeteksi setelah scan
  useEffect(() => {
    if (!qrImageUrl || isConnected) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.wapiDeviceStatus(session, buildOverrides());
        if (cancelled) return;
        setStatusData(res);
        onWaStatusSync?.(res);
        if (isWapiDeviceConnected(res.device as Record<string, unknown> | null | undefined)) {
          setQrImageUrl('');
          setQrErrorText('');
          setQrExpiresAt(0);
          setPairCode('');
          onNotify(
            `WhatsApp berhasil terhubung (${res.device?.phone ? `+${res.device.phone}` : res.device?.name || 'Aktif'})!`
          );
        }
      } catch {
        // Biarkan polling berikutnya mencoba lagi tanpa mengganggu
      }
    };
    const interval = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [qrImageUrl, isConnected, session, waGatewayUrl, waGatewayToken, waDeviceKey]);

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
      onWaStatusSync?.(res);
      if (isWapiDeviceConnected(res.device as Record<string, unknown> | null | undefined)) {
        setQrImageUrl('');
        setQrErrorText('');
        setQrExpiresAt(0);
        onNotify(`Perangkat WapiSender terhubung (${res.device?.phone || res.device?.name || 'Aktif'}).`);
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

  const handleFetchQr = async () => {
    if (!waGatewayToken.trim() || !waDeviceKey.trim()) {
      onNotify('Isi API Key dan Device Key WapiSender terlebih dahulu.', 'error');
      return;
    }
    setQrLoading(true);
    setQrErrorText('');
    setPairCode('');
    try {
      const res = await api.wapiConnectQr(session, buildOverrides());
      if (res.alreadyConnected || isAlreadyConnectedMessage(res.message)) {
        markConnectedLocally();
        onNotify('Perangkat WhatsApp Anda sudah terhubung ke WapiSender.');
        return;
      }
      const resolved = await resolveQrImageDataUrl(res.code, res.qrType, {
        isSuperAdmin: true,
        qrDebug: res.qrDebug,
      });
      if (!resolved.dataUrl) {
        setQrImageUrl('');
        setQrErrorText(
          resolved.error || res.message || 'Kode QR belum tersedia dari WapiSender. Coba periksa status perangkat.'
        );
        onNotify(resolved.error || res.message || 'Gagal memuat gambar QR Code WapiSender.', 'error');
        return;
      }
      setQrImageUrl(resolved.dataUrl);
      setQrExpiresAt(Date.now() + normalizeQrDurationMs(res.duration));
      onNotify('QR Code siap dipindai menggunakan WhatsApp di HP Admin.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengambil QR Code WapiSender.';
      if (isAlreadyConnectedMessage(msg)) {
        markConnectedLocally();
        onNotify('Perangkat WhatsApp Anda sudah terhubung ke WapiSender.');
        return;
      }
      setQrErrorText(msg);
      onNotify(msg, 'error');
    } finally {
      setQrLoading(false);
    }
  };

  const handleFetchPairCode = async () => {
    if (!waGatewayToken.trim() || !waDeviceKey.trim()) {
      onNotify('Isi API Key dan Device Key WapiSender terlebih dahulu.', 'error');
      return;
    }
    const cleanPhone = sanitizeWaInput(pairPhone);
    if (!cleanPhone || cleanPhone.length < 10) {
      onNotify('Masukkan nomor WhatsApp HP yang ingin ditautkan (contoh: 6281234567890).', 'error');
      return;
    }
    setPairLoading(true);
    setPairCode('');
    try {
      const res = await api.wapiPairCode(session, cleanPhone, buildOverrides());
      if (res.code) {
        setPairCode(res.code);
        onNotify('Kode Pairing berhasil dibuat. Masukkan di menu Tautkan dengan Nomor Telepon di WhatsApp.');
      } else {
        onNotify(res.message || 'Kode Pairing belum diterima dari WapiSender.', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat Pairing Code WapiSender.', 'error');
    } finally {
      setPairLoading(false);
    }
  };

  const handleCopyPairCode = async () => {
    if (!pairCode) return;
    try {
      await navigator.clipboard.writeText(pairCode);
      setCopiedPair(true);
      window.setTimeout(() => setCopiedPair(false), 1800);
      onNotify('Kode Pairing berhasil disalin.');
    } catch {
      onNotify('Gagal menyalin Kode Pairing.', 'error');
    }
  };

  const handleDisconnect = async () => {
    if (!waGatewayToken.trim() || !waDeviceKey.trim()) {
      onNotify('API Key dan Device Key WapiSender belum diisi.', 'error');
      return;
    }
    setDisconnecting(true);
    setConfirmDisconnect(false);
    try {
      await api.wapiDisconnect(session, buildOverrides());
      setQrImageUrl('');
      setQrExpiresAt(0);
      setPairCode('');
      onNotify('Perangkat WhatsApp berhasil diputuskan dari WapiSender. Anda bisa menautkan ulang lewat QR Code.');
      await handleCheckStatus();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memutuskan koneksi perangkat.', 'error');
    } finally {
      setDisconnecting(false);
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
      markConnectedLocally();
      onNotify('Pesan uji WhatsApp berhasil dikirim via WapiSender!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan uji.', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-5">
      {/* Header Status Perangkat */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
              <Smartphone className="h-4 w-4" />
              <span>Panel Kontrol Perangkat WapiSender</span>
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
            Kelola koneksi WhatsApp langsung dari sini: simpan kredensial, pindai QR Code WapiSender, cek status perangkat, dan uji pengiriman.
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

          {isSuperAdmin && (
            confirmDisconnect ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2.5 h-10">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Putuskan WA?</span>
                <button
                  type="button"
                  disabled={disconnecting}
                  onClick={() => void handleDisconnect()}
                  className="rounded-lg bg-[#D91B24] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#B5151D] cursor-pointer"
                >
                  Ya
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDisconnect(false)}
                  className="rounded-lg bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={disconnecting}
                onClick={() => setConfirmDisconnect(true)}
                className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-[#D91B24] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50 cursor-pointer"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>{disconnecting ? 'Memutus...' : 'Putuskan'}</span>
              </button>
            )
          )}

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

      {/* Tautkan WhatsApp (Scan QR Code / Pairing Code) — Khusus Super Admin */}
      {isSuperAdmin && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <p className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                <span>Tautkan WhatsApp ke WapiSender (Scan Barcode / Pairing)</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Pindai QR Code langsung dari panel ini untuk menghubungkan nomor WhatsApp ke perangkat WapiSender{' '}
                <code className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {waDeviceKey || '(isi Device Key)'}
                </code>
                .
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start shrink-0">
              <button
                type="button"
                onClick={() => setConnectMode('qr')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  connectMode === 'qr'
                    ? 'bg-[#1E2D7D] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Scan QR Code</span>
              </button>
              <button
                type="button"
                onClick={() => setConnectMode('pair')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  connectMode === 'pair'
                    ? 'bg-[#1E2D7D] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Pairing Code</span>
              </button>
            </div>
          </div>

          {connectMode === 'qr' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-4 min-h-[220px]">
                {isConnected ? (
                  <div className="text-center space-y-2 py-4">
                    <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                      WhatsApp Sudah Terhubung
                    </p>
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {statusData?.device?.phone ? `+${statusData.device.phone}` : statusData?.device?.name || waDeviceKey}
                    </p>
                  </div>
                ) : qrImageUrl ? (
                  <div className="flex flex-col items-center space-y-2.5">
                    <div className="rounded-2xl bg-white p-2.5 shadow-sm border border-slate-200">
                      <img
                        src={qrImageUrl}
                        alt="QR Code WhatsApp WapiSender"
                        onError={() => {
                          setQrImageUrl('');
                          setQrErrorText(
                            'Gambar QR gagal dimuat langsung dari URL WapiSender. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code.'
                          );
                        }}
                        className="h-48 w-48 object-contain"
                      />
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-[#1E2D7D] dark:text-blue-400" />
                      {qrRemainSec > 0 ? (
                        <span>Menunggu pindai · Berlaku {qrRemainSec} detik lagi</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          QR mungkin kedaluwarsa, klik Muat Ulang QR
                        </span>
                      )}
                    </div>
                  </div>
                ) : qrErrorText ? (
                  <div className="text-center space-y-2 py-3 px-2 max-w-xs">
                    <AlertTriangle className="h-8 w-8 mx-auto text-amber-500" />
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">QR Code Belum Muncul</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{qrErrorText}</p>
                    <button
                      type="button"
                      onClick={() => setConnectMode('pair')}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-white px-3 py-1 text-[11px] font-bold text-white dark:text-slate-900 cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3" />
                      <span>Pakai Pairing Code</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-center space-y-2 py-4">
                    <QrCode className="h-10 w-10 mx-auto text-slate-400" />
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Klik tombol <strong>Tampilkan QR Code</strong> untuk memindai barcode WhatsApp.
                    </p>
                  </div>
                )}
              </div>

              <div className="md:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={qrLoading}
                    onClick={() => void handleFetchQr()}
                    className="h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] disabled:opacity-60 cursor-pointer"
                  >
                    {qrLoading ? (
                      <>
                        <TypingDots dotClassName="bg-white" />
                        <TextShimmer light>Meminta QR Code...</TextShimmer>
                      </>
                    ) : (
                      <>
                        <QrCode className="h-4 w-4" />
                        <span>{qrImageUrl ? 'Muat Ulang QR Code' : 'Tampilkan QR Code'}</span>
                      </>
                    )}
                  </button>

                  {qrImageUrl && (
                    <button
                      type="button"
                      onClick={() => void handleCheckStatus()}
                      className="h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Verifikasi Terhubung</span>
                    </button>
                  )}
                </div>

                <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4 leading-relaxed">
                  <li>
                    Buka aplikasi <strong>WhatsApp</strong> di HP Admin.
                  </li>
                  <li>
                    Ketuk menu <strong>Perangkat Tertaut</strong> &rarr; <strong>Tautkan Perangkat</strong>.
                  </li>
                  <li>
                    Arahkan kamera ke QR Code di samping. Status akan otomatis berubah menjadi{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">Terhubung</strong> dalam beberapa detik setelah berhasil dipindai.
                  </li>
                </ol>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={pairPhone}
                  onChange={(e) => setPairPhone(sanitizeWaInput(e.target.value))}
                  placeholder="Nomor WA HP yang akan ditautkan (contoh: 6281234567890)"
                  className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-xs tabular-nums"
                />
                <button
                  type="button"
                  disabled={pairLoading}
                  onClick={() => void handleFetchPairCode()}
                  className="h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {pairLoading ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>Membuat Kode...</TextShimmer>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" />
                      <span>Minta Pairing Code</span>
                    </>
                  )}
                </button>
              </div>

              {pairCode && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-4 py-3">
                  <div>
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      Kode Pairing WhatsApp Anda:
                    </p>
                    <p className="mt-0.5 font-mono text-2xl font-extrabold tracking-widest text-slate-900 dark:text-white tabular-nums">
                      {pairCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyPairCode()}
                    className="h-10 inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  >
                    {copiedPair ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedPair ? 'Tersalin' : 'Salin Kode'}</span>
                  </button>
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Di WhatsApp HP: buka <strong>Perangkat Tertaut &rarr; Tautkan Perangkat &rarr; Tautkan dengan nomor telepon</strong>, lalu masukkan 8 digit kode pairing di atas.
              </p>
            </div>
          )}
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
