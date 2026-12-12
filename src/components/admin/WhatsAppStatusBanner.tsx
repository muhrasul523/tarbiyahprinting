import React from 'react';
import { AlertTriangle, QrCode, RefreshCw } from 'lucide-react';

export type WaConnectionState = 'checking' | 'connected' | 'disconnected' | 'unconfigured';

interface WhatsAppStatusBannerProps {
  status: WaConnectionState;
  deviceLabel?: string;
  isSuperAdmin?: boolean;
  onOpenConnect: () => void;
  onRecheck?: () => void;
}

export const WhatsAppStatusBanner: React.FC<WhatsAppStatusBannerProps> = ({
  status,
  deviceLabel,
  isSuperAdmin = false,
  onOpenConnect,
  onRecheck,
}) => {
  if (status === 'connected' || status === 'checking') return null;

  const isUnconfigured = status === 'unconfigured';

  return (
    <div className="rounded-2xl border border-amber-300/90 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-200">
            {isUnconfigured
              ? isSuperAdmin
                ? 'WhatsApp Gateway Belum Dikonfigurasi'
                : 'Layanan WhatsApp Belum Aktif'
              : 'WhatsApp Belum Tersambung'}
          </p>
          <p className="mt-0.5 text-[11px] sm:text-xs text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
            {isUnconfigured
              ? isSuperAdmin
                ? 'Super Admin belum mengisi API Key & Device Key WapiSender. Broadcast otomatis & Live Chat memerlukan koneksi WhatsApp aktif.'
                : 'Koneksi WhatsApp belum diaktifkan oleh Super Admin. Hubungi Super Admin agar fitur pesan otomatis dapat digunakan.'
              : `Perangkat WhatsApp${deviceLabel ? ` (${deviceLabel})` : ''} saat ini belum tersambung. Hubungkan terlebih dahulu via Scan QR Code atau Pairing Code agar fitur WhatsApp berjalan lancar.`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {onRecheck && !isUnconfigured && (
          <button
            type="button"
            onClick={onRecheck}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Cek Ulang</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenConnect}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] transition-colors cursor-pointer whitespace-nowrap"
        >
          <QrCode className="h-3.5 w-3.5" />
          <span>Hubungkan WhatsApp</span>
        </button>
      </div>
    </div>
  );
};
