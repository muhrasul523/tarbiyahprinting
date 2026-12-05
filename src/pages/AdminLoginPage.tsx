import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Info, KeyRound, ShieldCheck } from 'lucide-react';
import type { AuthSession } from '../types';
import { api, DEFAULT_SEEDED_ACCOUNTS } from '../services/api';
import { BrandLogo } from '../components/common/BrandLogo';
import { PercentBar, TextShimmer, TypingDots } from '../components/common/LoadingEffects';

interface AdminLoginPageProps {
  onLoginSuccess: (session: AuthSession) => void;
  onBackPublic: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({ onLoginSuccess, onBackPublic }) => {
  const [identifier, setIdentifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim()) {
      setError('Masukkan nomor WhatsApp terdaftar atau kode akses Anda.');
      return;
    }

    setLoading(true);
    setPercent(28);
    const timer = window.setInterval(() => {
      setPercent((prev) => (prev < 88 ? prev + 15 : prev));
    }, 180);

    try {
      const session = await api.login(identifier.trim());
      setPercent(100);
      window.setTimeout(() => {
        onLoginSuccess(session);
      }, 150);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk. Periksa kembali nomor atau kode akses Anda.');
      setLoading(false);
    } finally {
      window.clearInterval(timer);
    }
  };

  const toLocalWaDisplay = (wa: string) => (wa.startsWith('62') ? `0${wa.slice(2)}` : wa);

  return (
    <div className="min-h-screen flex flex-col justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <button
          type="button"
          onClick={onBackPublic}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-[#1E2D7D] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Halaman Utama</span>
        </button>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3.5">
            <BrandLogo size="md" />
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Masuk Admin</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tarbiyah Printing · Percetakan &amp; Souvenir Custom
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-identifier"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Nomor WhatsApp Terdaftar atau Kode Akses
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="admin-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Contoh: 0812xxxxxxxx atau Kode Akses"
                  className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-4 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Akses masuk tersimpan aman di perangkat ini sehingga Anda tidak perlu masuk ulang setiap hari.
              </p>
            </div>

            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-4 py-3 text-xs font-semibold text-[#D91B24] dark:text-rose-300">
                {error}
              </div>
            )}

            {loading && <PercentBar percent={percent} label="Memeriksa akses masuk..." compact />}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-5 py-3 text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-65 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <TypingDots dotClassName="bg-white" />
                  <TextShimmer light>Memeriksa Akses...</TextShimmer>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Masuk ke Ruang Kerja</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#1E2D7D] dark:hover:text-blue-300 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5" />
                Panduan Akses Awal (Masa Penyiapan)
              </span>
              <span>{showGuide ? 'Tutup' : 'Lihat'}</span>
            </button>

            <AnimatePresence>
              {showGuide && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs space-y-2 text-slate-600 dark:text-slate-300">
                    <p>Ketuk salah satu akses awal di bawah untuk mengisi kolom masuk secara cepat:</p>
                    <div className="space-y-1.5 font-mono text-[11px]">
                      <p>
                        Super Admin (Kode):{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(DEFAULT_SEEDED_ACCOUNTS.superAdminCode)}
                          className="font-bold text-[#1E2D7D] dark:text-blue-300 underline cursor-pointer"
                        >
                          {DEFAULT_SEEDED_ACCOUNTS.superAdminCode}
                        </button>
                      </p>
                      <p>
                        Pemilik / Owner (WA):{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(toLocalWaDisplay(DEFAULT_SEEDED_ACCOUNTS.ownerWa))}
                          className="font-bold text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
                        >
                          {toLocalWaDisplay(DEFAULT_SEEDED_ACCOUNTS.ownerWa)}
                        </button>
                      </p>
                      <p>
                        Admin 1 (WA):{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(toLocalWaDisplay(DEFAULT_SEEDED_ACCOUNTS.adminWaList[0]))}
                          className="font-bold text-[#D91B24] dark:text-rose-400 underline cursor-pointer"
                        >
                          {toLocalWaDisplay(DEFAULT_SEEDED_ACCOUNTS.adminWaList[0])}
                        </button>
                      </p>
                      <p>
                        Admin 2 (WA):{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(toLocalWaDisplay(DEFAULT_SEEDED_ACCOUNTS.adminWaList[1]))}
                          className="font-bold text-[#D91B24] dark:text-rose-400 underline cursor-pointer"
                        >
                          {toLocalWaDisplay(DEFAULT_SEEDED_ACCOUNTS.adminWaList[1])}
                        </button>
                      </p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
};
