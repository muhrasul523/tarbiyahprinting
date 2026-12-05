import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Link2,
  MessageSquare,
  PhoneCall,
  QrCode,
  RefreshCw,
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
import { TextShimmer, TypingDots } from '../common/LoadingEffects';

interface WapiSenderControlPanelProps {
  session: AuthSession;
  gasUrl: string;
  waGatewayUrl: string;
  waGatewayToken: string;
  waDeviceKey: string;
  waWebhookAutoReply: boolean;
  onChangeWebhookAutoReply: (val: boolean) => void;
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
  onNotify,
}) => {
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusData, setStatusData] = useState<WapiDeviceStatusResponse | null>(null);

  const [connectTab, setConnectTab] = useState<'qr' | 'pair'>('qr');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(0);

  const [pairPhone, setPairPhone] = useState('');
  const [pairLoading, setPairLoading] = useState(false);
  const [pairCode, setPairCode] = useState('');

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [validatingNumber, setValidatingNumber] = useState(false);
  const [validationResult, setValidationResult] = useState<WapiValidationItem | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [testDeliveryInfo, setTestDeliveryInfo] = useState<string>('');

  const [copiedKey, setCopiedKey] = useState<'webhook' | 'pair' | null>(null);

  useEffect(() => {
    if (qrSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setQrSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [qrSecondsLeft]);

  const buildOverrides = () => ({
    waGatewayUrl: waGatewayUrl.trim() || 'https://wapisender.id/api',
    waGatewayToken: waGatewayToken.trim(),
    waDeviceKey: waDeviceKey.trim(),
  });

  const handleCopyText = async (text: string, key: 'webhook' | 'pair') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
      onNotify(key === 'webhook' ? 'URL Webhook berhasil disalin.' : 'Pairing Code berhasil disalin.');
    } catch {
      onNotify('Gagal menyalin teks ke clipboard.', 'error');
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
        setQrImageUrl('');
        setQrSecondsLeft(0);
        setPairCode('');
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

  const handleLoadQr = async () => {
    if (!waGatewayToken.trim() || !waDeviceKey.trim()) {
      onNotify('Isi API Key dan Device Key WapiSender terlebih dahulu.', 'error');
      return;
    }
    setQrLoading(true);
    setQrImageUrl('');
    try {
      const res = await api.wapiConnectQr(session, buildOverrides());
      if (!res.code) {
        throw new Error(res.message || 'Kode QR tidak tersedia. Perangkat mungkin sudah terhubung.');
      }
      // Render QR sepenuhnya lokal di browser tanpa mengirim string QR ke server pihak ketiga
      const localQrDataUrl = await QRCode.toDataURL(res.code, {
        width: 260,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setQrImageUrl(localQrDataUrl);
      const seconds = Math.max(15, Math.round((res.duration || 20000) / 1000));
      setQrSecondsLeft(seconds);
      onNotify('QR Code berhasil dibuat. Pindai melalui menu Perangkat Tertaut di WhatsApp.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat QR Code WapiSender.', 'error');
    } finally {
      setQrLoading(false);
    }
  };

  const handleRequestPairCode = async () => {
    if (!waGatewayToken.trim() || !waDeviceKey.trim()) {
      onNotify('Isi API Key dan Device Key WapiSender terlebih dahulu.', 'error');
      return;
    }
    if (!pairPhone.trim()) {
      onNotify('Masukkan nomor WhatsApp yang akan ditautkan.', 'error');
      return;
    }
    setPairLoading(true);
    setPairCode('');
    try {
      const res = await api.wapiPairCode(session, pairPhone, buildOverrides());
      if (!res.code) throw new Error(res.message || 'Pairing Code tidak dikembalikan oleh WapiSender.');
      setPairCode(res.code);
      onNotify('Pairing Code 8 digit siap dimasukkan di aplikasi WhatsApp.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal meminta Pairing Code.', 'error');
    } finally {
      setPairLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      const res = await api.wapiDisconnect(session, buildOverrides());
      setConfirmDisconnect(false);
      setQrImageUrl('');
      setQrSecondsLeft(0);
      setPairCode('');
      setStatusData((prev) =>
        prev?.device ? { ...prev, device: { ...prev.device, status: 'disconnected' } } : prev
      );
      onNotify(res.message || 'Koneksi perangkat WhatsApp berhasil diputuskan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memutuskan perangkat.', 'error');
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
            Kelola koneksi WhatsApp langsung dari panel ini. Semua permintaan dikirim aman melalui server Google Apps Script.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={statusLoading}
            onClick={() => void handleCheckStatus()}
            className="h-10 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
          >
            {statusLoading ? (
              <>
                <TypingDots dotClassName="bg-white" />
                <TextShimmer light>Memeriksa...</TextShimmer>
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Cek Status &amp; Saldo</span>
              </>
            )}
          </button>

          {!confirmDisconnect ? (
            <button
              type="button"
              onClick={() => setConfirmDisconnect(true)}
              className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
            >
              <Unlink className="h-3.5 w-3.5" />
              <span>Putuskan</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Yakin putus?</span>
              <button
                type="button"
                disabled={disconnecting}
                onClick={() => void handleDisconnect()}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                {disconnecting ? '...' : 'Ya'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDisconnect(false)}
                className="rounded-lg bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}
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

      {/* Grid 2 Kolom: Tautkan Perangkat (QR / Pairing) & Uji Kirim / Validasi */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Tautkan Perangkat */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Link2 className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
              <span>Tautkan WhatsApp</span>
            </p>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setConnectTab('qr')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  connectTab === 'qr'
                    ? 'bg-white dark:bg-slate-900 text-[#1E2D7D] dark:text-blue-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Scan QR</span>
              </button>
              <button
                type="button"
                onClick={() => setConnectTab('pair')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  connectTab === 'pair'
                    ? 'bg-white dark:bg-slate-900 text-[#1E2D7D] dark:text-blue-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Pairing Code</span>
              </button>
            </div>
          </div>

          {connectTab === 'qr' ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="h-44 w-44 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden p-2 shrink-0">
                  {qrLoading ? (
                    <div className="flex flex-col items-center gap-2 text-center">
                      <TypingDots className="text-[#1E2D7D]" />
                      <span className="text-[11px] font-semibold text-slate-500">Memuat QR...</span>
                    </div>
                  ) : qrImageUrl ? (
                    <img src={qrImageUrl} alt="QR Code WhatsApp WapiSender" className="h-full w-full object-contain rounded-lg" />
                  ) : (
                    <div className="text-center px-3 space-y-1.5">
                      <QrCode className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" />
                      <p className="text-[11px] text-slate-400">Klik tombol untuk menampilkan QR</p>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 text-center sm:text-left">
                  <button
                    type="button"
                    disabled={qrLoading}
                    onClick={() => void handleLoadQr()}
                    className="h-10 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] disabled:opacity-60 cursor-pointer"
                  >
                    <QrCode className="h-4 w-4" />
                    <span>{qrImageUrl ? 'Segarkan QR Code' : 'Tampilkan QR Code'}</span>
                  </button>
                  {qrImageUrl && (
                    <p className="text-[11px] font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      {qrSecondsLeft > 0
                        ? `Berlaku ± ${qrSecondsLeft} detik lagi`
                        : 'QR kedaluwarsa — klik Segarkan QR Code'}
                    </p>
                  )}
                  <ol className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1 list-decimal list-inside text-left">
                    <li>Buka WhatsApp di HP Admin.</li>
                    <li>Pilih <strong>Perangkat Tertaut → Tautkan Perangkat</strong>.</li>
                    <li>Pindai QR di samping, lalu klik <strong>Cek Status &amp; Saldo</strong>.</li>
                  </ol>
                </div>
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
                  placeholder="628xxxxxxxxxx (Nomor WA perangkat)"
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 font-mono text-xs tabular-nums"
                />
                <button
                  type="button"
                  disabled={pairLoading}
                  onClick={() => void handleRequestPairCode()}
                  className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {pairLoading ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>Meminta...</TextShimmer>
                    </>
                  ) : (
                    <span>Minta Pairing Code</span>
                  )}
                </button>
              </div>

              {pairCode ? (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Kode Pairing 8 Digit Anda:
                    </p>
                    <p className="mt-0.5 text-xl font-black tracking-[0.2em] font-mono text-slate-900 dark:text-white tabular-nums">
                      {pairCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(pairCode, 'pair')}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  >
                    {copiedKey === 'pair' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedKey === 'pair' ? 'Disalin' : 'Salin'}</span>
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Cocok jika menautkan WhatsApp dari HP yang sama: buka <strong>WhatsApp → Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan Nomor Telepon</strong>, lalu masukkan kode 8 digit yang muncul.
                </p>
              )}
            </div>
          )}
        </div>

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
      </div>

      {/* Webhook Masuk & Auto-Reply CEK */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Webhook className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
              <span>Webhook Pesan Masuk &amp; Auto-Balas Cek Pesanan</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Tempel URL di bawah ke kolom <strong>Webhook URL</strong> perangkat Anda di dashboard WapiSender agar pesan masuk dicatat ke sheet <code className="font-mono">WaInbox</code>.
            </p>
          </div>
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
            onClick={() => void handleCopyText(gasUrl, 'webhook')}
            className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {copiedKey === 'webhook' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedKey === 'webhook' ? 'Tersalin' : 'Salin URL Webhook'}</span>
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
            <strong>Aktifkan Auto-Balas Perintah &ldquo;CEK&rdquo;</strong> — Saat pelanggan mengirim pesan{' '}
            <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]">CEK</code> atau{' '}
            <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]">CEK TP-2026...</code>,
            sistem otomatis membalas status terbaru pesanan (pesan grup diabaikan). Jangan lupa klik <em>Simpan Semua Pengaturan</em>.
          </span>
        </label>
      </div>
    </div>
  );
};
