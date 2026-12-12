import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  PhoneCall,
  QrCode,
  RefreshCw,
  Settings,
  Smartphone,
  Unlink,
  WifiOff,
} from 'lucide-react';
import type { AppSettings, AuthSession, WapiDeviceStatusResponse } from '../../types';
import { api } from '../../services/api';
import { sanitizeWaInput } from '../../utils/formatters';
import {
  isAlreadyConnectedMessage,
  isWapiDeviceConnected,
  normalizeQrDurationMs,
  resolveQrImageDataUrl,
} from '../../utils/qrHelper';
import { TextShimmer, TypingDots } from '../common/LoadingEffects';

interface WhatsAppConnectTabProps {
  session: AuthSession;
  settings: AppSettings;
  statusData: WapiDeviceStatusResponse | null;
  onStatusUpdate: (res: WapiDeviceStatusResponse | null) => void;
  onOpenSettings?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const WhatsAppConnectTab: React.FC<WhatsAppConnectTabProps> = ({
  session,
  settings,
  statusData,
  onStatusUpdate,
  onOpenSettings,
  onNotify,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const isConfigured =
    settings.waGatewayProvider === 'wapisender' &&
    Boolean(settings.waGatewayConfigured || (settings.waGatewayToken && settings.waDeviceKey));

  const [checking, setChecking] = useState(false);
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

  const isConnected = isWapiDeviceConnected(statusData?.device as Record<string, unknown> | null | undefined);

  const markConnectedLocally = () => {
    setQrImageUrl('');
    setQrErrorText('');
    setQrExpiresAt(0);
    setPairCode('');
    onStatusUpdate({
      ok: true,
      profile: statusData?.profile || null,
      device: {
        ...(statusData?.device || {}),
        name: statusData?.device?.name || 'WhatsApp Bisnis',
        status: 'connected',
      },
    });
  };

  const handleCheckStatus = async (silent = false) => {
    setChecking(true);
    try {
      const res = await api.wapiDeviceStatus(session);
      onStatusUpdate(res);
      if (isWapiDeviceConnected(res.device as Record<string, unknown> | null | undefined)) {
        setQrImageUrl('');
        setQrErrorText('');
        setQrExpiresAt(0);
        setPairCode('');
        if (!silent) {
          onNotify(
            `WhatsApp terhubung (${res.device?.phone ? `+${res.device.phone}` : res.device?.name || 'Aktif'}).`
          );
        }
      } else if (!silent) {
        onNotify('Status WhatsApp: Belum tersambung. Silakan pindai QR Code atau gunakan Pairing Code.', 'error');
      }
    } catch (err) {
      if (!silent) {
        onNotify(err instanceof Error ? err.message : 'Gagal memeriksa status WhatsApp.', 'error');
      }
    } finally {
      setChecking(false);
    }
  };

  // Cek status otomatis saat halaman dibuka
  useEffect(() => {
    if (isConfigured && !statusData) {
      void handleCheckStatus(true);
    }
  }, [isConfigured]);

  // Countdown masa berlaku QR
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

  // Auto-poll setiap 4 detik saat QR atau Pairing Code sedang aktif
  useEffect(() => {
    if ((!qrImageUrl && !pairCode) || isConnected) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.wapiDeviceStatus(session);
        if (cancelled) return;
        onStatusUpdate(res);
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
        // Biarkan polling berikutnya mencoba lagi
      }
    };
    const interval = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [qrImageUrl, pairCode, isConnected, session]);

  const handleFetchQr = async () => {
    setQrLoading(true);
    setQrErrorText('');
    setPairCode('');
    try {
      const res = await api.wapiConnectQr(session);
      if (res.alreadyConnected || isAlreadyConnectedMessage(res.message)) {
        markConnectedLocally();
        onNotify('Perangkat WhatsApp Anda sudah terhubung dan aktif!');
        return;
      }
      const resolved = await resolveQrImageDataUrl(res.code, res.qrType, {
        isSuperAdmin,
        qrDebug: res.qrDebug,
      });
      if (!resolved.dataUrl) {
        setQrImageUrl('');
        setQrErrorText(
          resolved.error || res.message || 'QR Code tidak dapat ditampilkan. Coba lagi atau gunakan Pairing Code.'
        );
        onNotify(resolved.error || 'Gagal memuat gambar QR Code.', 'error');
        return;
      }
      setQrImageUrl(resolved.dataUrl);
      setQrExpiresAt(Date.now() + normalizeQrDurationMs(res.duration));
      onNotify('QR Code siap dipindai menggunakan WhatsApp di HP Admin.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isSuperAdmin
            ? 'Gagal meminta QR Code WapiSender.'
            : 'Gagal memuat QR Code WhatsApp. Silakan coba lagi atau gunakan Pairing Code.';
      if (isAlreadyConnectedMessage(msg)) {
        markConnectedLocally();
        onNotify('Perangkat WhatsApp Anda sudah terhubung dan aktif!');
        return;
      }
      setQrErrorText(msg);
      onNotify(msg, 'error');
    } finally {
      setQrLoading(false);
    }
  };

  const handleFetchPairCode = async () => {
    const cleanPhone = sanitizeWaInput(pairPhone);
    if (!cleanPhone || cleanPhone.length < 10) {
      onNotify('Masukkan nomor WhatsApp HP yang ingin ditautkan (contoh: 6281234567890).', 'error');
      return;
    }
    setPairLoading(true);
    setPairCode('');
    setQrImageUrl('');
    try {
      const res = await api.wapiPairCode(session, cleanPhone);
      if (res.code) {
        setPairCode(res.code);
        onNotify('Kode Pairing berhasil dibuat. Masukkan di menu Tautkan dengan Nomor Telepon di WhatsApp HP.');
      } else {
        onNotify(
          res.message || (isSuperAdmin ? 'Kode Pairing belum diterima dari WapiSender.' : 'Kode Pairing belum diterima. Silakan coba lagi.'),
          'error'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isSuperAdmin
            ? 'Gagal meminta Pairing Code WapiSender.'
            : 'Gagal membuat Pairing Code WhatsApp. Silakan coba lagi.';
      if (isAlreadyConnectedMessage(msg)) {
        markConnectedLocally();
        onNotify('Perangkat WhatsApp Anda sudah terhubung dan aktif!');
        return;
      }
      onNotify(msg, 'error');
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
    setDisconnecting(true);
    setConfirmDisconnect(false);
    try {
      await api.wapiDisconnect(session);
      setQrImageUrl('');
      setQrExpiresAt(0);
      setPairCode('');
      onNotify('Koneksi WhatsApp berhasil diputuskan. Anda bisa menautkan ulang lewat QR Code atau Pairing Code.');
      await handleCheckStatus(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memutuskan koneksi perangkat.', 'error');
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Koneksi WhatsApp</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin ? (
              <>
                Hubungkan nomor WhatsApp toko ke WapiSender melalui <strong>Scan QR Code</strong> atau <strong>Pairing Code</strong> agar Broadcast, Nota otomatis, dan Live Chat dapat digunakan.
              </>
            ) : (
              <>
                Hubungkan nomor WhatsApp toko melalui <strong>Scan QR Code</strong> atau <strong>Pairing Code</strong> agar kirim pesan massal, nota otomatis, dan chat pelanggan berjalan lancar.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={checking || !isConfigured}
            onClick={() => void handleCheckStatus(false)}
            className="h-10 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {checking ? (
              <>
                <TypingDots className="text-[#1E2D7D]" />
                <TextShimmer>Memeriksa...</TextShimmer>
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Cek Status Koneksi</span>
              </>
            )}
          </button>

          {isSuperAdmin && isConnected && (
            confirmDisconnect ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2.5 h-10">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Putuskan WA?</span>
                <button
                  type="button"
                  disabled={disconnecting}
                  onClick={() => void handleDisconnect()}
                  className="rounded-lg bg-[#D91B24] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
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
                <span>{disconnecting ? 'Memutus...' : 'Putuskan WA'}</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Kartu Status Koneksi Saat Ini */}
      <div
        className={`rounded-3xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isConnected
            ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25'
            : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              isConnected
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-500 text-white'
            }`}
          >
            {isConnected ? <Smartphone className="h-5 w-5" /> : <WifiOff className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {isConnected
                  ? 'WhatsApp Tersambung & Aktif'
                  : !isConfigured
                    ? isSuperAdmin
                      ? 'Gateway WapiSender Belum Diatur'
                      : 'Layanan WhatsApp Belum Aktif'
                    : 'WhatsApp Belum Tersambung'}
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isConnected
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-200 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-white' : 'bg-amber-600'}`} />
                {isConnected ? 'Online' : isSuperAdmin ? statusData?.device?.status || 'Offline' : 'Belum Tersambung'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isConnected ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                    <PhoneCall className="h-3.5 w-3.5" />
                    {statusData?.device?.phone ? `+${statusData.device.phone}` : 'Nomor Aktif'}
                  </span>
                  {statusData?.device?.name && (
                    <span className="text-slate-500 dark:text-slate-400">· {statusData.device.name}</span>
                  )}
                </span>
              ) : !isConfigured ? (
                isSuperAdmin
                  ? 'Super Admin perlu mengisi API Key dan Device Key WapiSender di menu Pengaturan terlebih dahulu.'
                  : 'Koneksi WhatsApp belum diaktifkan oleh Super Admin. Hubungi Super Admin terlebih dahulu.'
              ) : (
                'Pilih metode Scan QR Code atau Pairing Code di bawah untuk menghubungkan WhatsApp toko sekarang.'
              )}
            </p>
          </div>
        </div>

        {!isConfigured && isSuperAdmin && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="h-10 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer shrink-0"
          >
            <Settings className="h-4 w-4" />
            <span>Buka Pengaturan WapiSender</span>
          </button>
        )}
      </div>

      {/* Panel Tautkan WhatsApp (Scan QR / Pairing Code) */}
      {isConfigured && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                <span>Tautkan Perangkat WhatsApp</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Gunakan kamera WhatsApp untuk memindai QR Code, atau gunakan 8 digit Pairing Code jika kamera sedang tidak tersedia.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start shrink-0">
              <button
                type="button"
                onClick={() => setConnectMode('qr')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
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
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-5 min-h-[260px]">
                {isConnected ? (
                  <div className="text-center space-y-2 py-4">
                    <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-7 w-7" />
                    </div>
                    <p className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                      WhatsApp Sudah Terhubung
                    </p>
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {statusData?.device?.phone ? `+${statusData.device.phone}` : statusData?.device?.name || 'Aktif'}
                    </p>
                  </div>
                ) : qrImageUrl ? (
                  <div className="flex flex-col items-center space-y-3">
                    <div className="rounded-2xl bg-white p-3 shadow-sm border border-slate-200">
                      <img
                        src={qrImageUrl}
                        alt="QR Code WhatsApp"
                        onError={() => {
                          setQrImageUrl('');
                          setQrErrorText(
                            isSuperAdmin
                              ? 'Gambar QR gagal dimuat langsung. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code.'
                              : 'QR Code sedang tidak dapat ditampilkan. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code.'
                          );
                        }}
                        className="h-52 w-52 object-contain"
                      />
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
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
                  <div className="text-center space-y-2.5 py-3 px-2 max-w-xs">
                    <AlertTriangle className="h-9 w-9 mx-auto text-amber-500" />
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">QR Code Belum Dapat Ditampilkan</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{qrErrorText}</p>
                    <button
                      type="button"
                      onClick={() => setConnectMode('pair')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3 py-1.5 text-[11px] font-bold text-white dark:text-slate-900 cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Coba via Pairing Code</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-center space-y-2.5 py-4 max-w-xs">
                    <QrCode className="h-12 w-12 mx-auto text-slate-400" />
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 leading-relaxed">
                      Klik tombol <strong>Tampilkan QR Code</strong> di samping untuk memunculkan kode QR WhatsApp.
                    </p>
                  </div>
                )}
              </div>

              <div className="md:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={qrLoading || isConnected}
                    onClick={() => void handleFetchQr()}
                    className="h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-50 cursor-pointer"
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

                  {qrImageUrl && !isConnected && (
                    <button
                      type="button"
                      onClick={() => void handleCheckStatus(false)}
                      className="h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Verifikasi Terhubung</span>
                    </button>
                  )}
                </div>

                <ol className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5 leading-relaxed">
                  <li>
                    Buka aplikasi <strong>WhatsApp</strong> di HP Admin.
                  </li>
                  <li>
                    Ketuk menu <strong>Perangkat Tertaut</strong> &rarr; <strong>Tautkan Perangkat</strong>.
                  </li>
                  <li>
                    Arahkan kamera ke QR Code di samping. Status akan otomatis berubah menjadi{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">Online / Tersambung</strong> beberapa detik setelah berhasil dipindai.
                  </li>
                </ol>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={pairPhone}
                  onChange={(e) => setPairPhone(sanitizeWaInput(e.target.value))}
                  placeholder="Nomor WA HP yang akan ditautkan (contoh: 6281234567890)"
                  className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 font-mono text-xs sm:text-sm tabular-nums"
                />
                <button
                  type="button"
                  disabled={pairLoading || isConnected}
                  onClick={() => void handleFetchPairCode()}
                  className="h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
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
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-5 py-4">
                  <div>
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      Kode Pairing WhatsApp Anda:
                    </p>
                    <p className="mt-1 font-mono text-2xl sm:text-3xl font-extrabold tracking-widest text-slate-900 dark:text-white tabular-nums">
                      {pairCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyPairCode()}
                    className="h-10 inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 px-4 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  >
                    {copiedPair ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedPair ? 'Tersalin' : 'Salin Kode'}</span>
                  </button>
                </div>
              )}

              <ol className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5 leading-relaxed">
                <li>
                  Buka aplikasi <strong>WhatsApp</strong> di HP Admin.
                </li>
                <li>
                  Ketuk <strong>Perangkat Tertaut</strong> &rarr; <strong>Tautkan Perangkat</strong> &rarr; pilih{' '}
                  <strong>Tautkan dengan nomor telepon</strong>.
                </li>
                <li>Masukkan 8 digit Pairing Code yang muncul di atas.</li>
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
