import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false, className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15205B] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${className}`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>{compact ? 'Pasang Aplikasi' : 'Pasang Aplikasi di Ponsel'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${className}`}
      >
        <Smartphone className="h-3.5 w-3.5 text-[#D91B24]" />
        <span>{compact ? 'Pasang Aplikasi' : 'Pasang di Layar Utama'}</span>
      </button>

      <AnimatePresence>
        {showGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            onClick={() => setShowGuide(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Pasang Aplikasi Tarbiyah Printing
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Akses lebih cepat layaknya aplikasi ponsel langsung dari layar utama perangkat Anda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-2 -mr-2 -mt-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Tutup panduan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                {isIOS ? (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5">
                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <Share className="h-4 w-4 text-[#1E2D7D] dark:text-blue-400" />
                      Panduan Safari (iPhone / iPad)
                    </p>
                    <ol className="mt-2 list-decimal pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <li>Ketuk ikon <strong>Bagikan</strong> di bilah bawah Safari.</li>
                      <li>Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama</strong>.</li>
                      <li>Ketuk <strong>Tambah</strong> di pojok kanan atas.</li>
                    </ol>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Panduan Chrome / Edge (Android & Komputer)
                    </p>
                    <ol className="mt-2 list-decimal pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <li>Ketuk menu titik tiga <strong>(⋮)</strong> di pojok kanan atas peramban.</li>
                      <li>Pilih <strong>Pasang Aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
                      <li>Konfirmasi <strong>Pasang</strong> untuk membuka dalam tampilan layar penuh.</li>
                    </ol>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#1E2D7D] py-2.5 text-sm font-semibold text-white hover:bg-[#15205B] transition-colors cursor-pointer"
              >
                Mengerti
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.25 }}
          className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-2xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg no-print"
        >
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>Koneksi terputus — Menampilkan data tersimpan</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
