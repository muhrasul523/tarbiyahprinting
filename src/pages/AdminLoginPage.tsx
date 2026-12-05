import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { AuthSession, LoginCheckResult, Role } from '../types';
import { api, DEFAULT_SEEDED_ACCOUNTS } from '../services/api';
import { BrandLogo } from '../components/common/BrandLogo';
import { PercentBar, TextShimmer, TypingDots } from '../components/common/LoadingEffects';
import { formatWaDisplay, sanitizeWaInput, validateIndonesianMobile } from '../utils/formatters';

interface AdminLoginPageProps {
  onLoginSuccess: (session: AuthSession) => void;
  onBackPublic: () => void;
}

function getRoleLabel(role: Role): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'OWNER') return 'Pemilik Usaha';
  return 'Admin';
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({ onLoginSuccess, onBackPublic }) => {
  const [step, setStep] = useState<'IDENTIFY' | 'PASSWORD'>('IDENTIFY');
  const [identifier, setIdentifier] = useState('');
  const [accountInfo, setAccountInfo] = useState<LoginCheckResult | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  const handleIdentifierChange = (raw: string) => {
    setError('');
    const sanitized = sanitizeWaInput(raw, true);
    setIdentifier(sanitized);
  };

  const handleCheckAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleaned = identifier.trim();
    if (!cleaned) {
      setError('Masukkan nomor WhatsApp terdaftar Anda.');
      return;
    }
    if (cleaned !== '.') {
      const check = validateIndonesianMobile(cleaned);
      if (!check.valid) {
        setError(check.error || 'Format nomor WhatsApp tidak sesuai.');
        return;
      }
    }

    setLoading(true);
    setPercent(30);
    const timer = window.setInterval(() => {
      setPercent((prev) => (prev < 88 ? prev + 16 : prev));
    }, 160);

    try {
      const result = await api.checkLoginAccount(cleaned);
      setPercent(100);
      setAccountInfo(result);
      setPassword('');
      setConfirmPassword('');
      window.setTimeout(() => {
        setStep('PASSWORD');
        setLoading(false);
      }, 140);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Akun tidak ditemukan. Periksa kembali nomor WhatsApp Anda.');
      setLoading(false);
    } finally {
      window.clearInterval(timer);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!accountInfo) {
      setStep('IDENTIFY');
      return;
    }

    const isSetupMode = !accountInfo.hasPassword;
    if (isSetupMode) {
      if (password.length < 6) {
        setError('Kata sandi baru minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    } else if (!password) {
      setError('Masukkan kata sandi Anda.');
      return;
    }

    setLoading(true);
    setPercent(28);
    const timer = window.setInterval(() => {
      setPercent((prev) => (prev < 90 ? prev + 15 : prev));
    }, 170);

    try {
      const session = isSetupMode
        ? await api.setInitialPasswordAndLogin(identifier.trim(), password, confirmPassword)
        : await api.login(identifier.trim(), password);
      setPercent(100);
      window.setTimeout(() => {
        onLoginSuccess(session);
      }, 150);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk. Periksa kembali kata sandi Anda.');
      setLoading(false);
    } finally {
      window.clearInterval(timer);
    }
  };

  const handleResetStep = () => {
    setStep('IDENTIFY');
    setAccountInfo(null);
    setPassword('');
    setConfirmPassword('');
    setError('');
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

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm overflow-hidden">
          <div className="flex items-center gap-3.5">
            <BrandLogo size="md" />
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Masuk Admin</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tarbiyah Printing · Percetakan &amp; Souvenir Custom
              </p>
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {step === 'IDENTIFY' ? (
              <motion.form
                key="step-identify"
                initial={{ opacity: 0, x: -18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handleCheckAccount}
                className="mt-6 space-y-4"
              >
                <div>
                  <label
                    htmlFor="admin-identifier"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Nomor WhatsApp Terdaftar
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="admin-identifier"
                      type="text"
                      inputMode="tel"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => handleIdentifierChange(e.target.value)}
                      placeholder="Contoh: 081234567890 atau 6281234567890"
                      className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-4 text-sm font-semibold tabular-nums text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Hanya menerima angka nomor WhatsApp (tanpa spasi, huruf, atau tanda baca). Setelah nomor diverifikasi, Anda akan memasukkan atau membuat kata sandi pribadi.
                  </p>
                </div>

                {error && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-4 py-3 text-xs font-semibold text-[#D91B24] dark:text-rose-300">
                    {error}
                  </div>
                )}

                {loading && <PercentBar percent={percent} label="Memeriksa nomor terdaftar..." compact />}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-5 py-3 text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-65 transition-colors cursor-pointer"
                >
                  {loading ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>Memeriksa Nomor...</TextShimmer>
                    </>
                  ) : (
                    <>
                      <span>Lanjutkan</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </motion.form>
            ) : (
              <motion.form
                key="step-password"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 18 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handlePasswordSubmit}
                className="mt-6 space-y-4"
              >
                {/* Kartu Identitas Akun */}
                {accountInfo && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E2D7D]/10 text-[#1E2D7D] dark:bg-blue-950 dark:text-blue-300">
                        <UserCheck className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {accountInfo.displayName}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {getRoleLabel(accountInfo.role)} · {accountInfo.isSuperDot ? 'Akses Utama' : formatWaDisplay(accountInfo.waNumber)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetStep}
                      className="shrink-0 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:underline cursor-pointer"
                    >
                      Ganti
                    </button>
                  </div>
                )}

                {accountInfo && !accountInfo.hasPassword ? (
                  <div className="space-y-3.5">
                    <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
                      <p className="font-bold">Buat Kata Sandi Pertama Kali</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed">
                        Akun ini belum memiliki kata sandi. Buat kata sandi pribadi Anda (minimal 6 karakter) — kata sandi ini akan tersimpan aman untuk login selanjutnya.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="new-password" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Buat Kata Sandi Baru
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          id="new-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          autoFocus
                          value={password}
                          onChange={(e) => {
                            setError('');
                            setPassword(e.target.value);
                          }}
                          placeholder="Minimal 6 karakter"
                          className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-11 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30 focus:bg-white dark:focus:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label="Tampilkan atau sembunyikan kata sandi"
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="confirm-password" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Ulangi Kata Sandi Baru
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          id="confirm-password"
                          type={showConfirm ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setError('');
                            setConfirmPassword(e.target.value);
                          }}
                          placeholder="Ketik ulang kata sandi yang sama"
                          className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-11 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30 focus:bg-white dark:focus:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm((v) => !v)}
                          aria-label="Tampilkan atau sembunyikan konfirmasi kata sandi"
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                        >
                          {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Masukkan Kata Sandi Anda
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        autoFocus
                        value={password}
                        onChange={(e) => {
                          setError('');
                          setPassword(e.target.value);
                        }}
                        placeholder="Masukkan kata sandi pribadi"
                        className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-11 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30 focus:bg-white dark:focus:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label="Tampilkan atau sembunyikan kata sandi"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Lupa kata sandi? Minta Pemilik Usaha atau Super Admin untuk mengatur ulang kata sandi akun Anda.
                    </p>
                  </div>
                )}

                {error && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-4 py-3 text-xs font-semibold text-[#D91B24] dark:text-rose-300">
                    {error}
                  </div>
                )}

                {loading && (
                  <PercentBar
                    percent={percent}
                    label={accountInfo && !accountInfo.hasPassword ? 'Menyimpan kata sandi & masuk...' : 'Memeriksa kata sandi...'}
                    compact
                  />
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-5 py-3 text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-65 transition-colors cursor-pointer"
                >
                  {loading ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>
                        {accountInfo && !accountInfo.hasPassword ? 'Menyimpan Kata Sandi...' : 'Membuka Ruang Kerja...'}
                      </TextShimmer>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>
                        {accountInfo && !accountInfo.hasPassword ? 'Simpan Sandi & Masuk' : 'Masuk ke Ruang Kerja'}
                      </span>
                    </>
                  )}
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {step === 'IDENTIFY' && (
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
                      <p>Ketuk salah satu nomor awal berikut lalu buat kata sandi pribadi saat pertama kali masuk:</p>
                      <div className="space-y-1.5 font-mono text-[11px]">
                        <p>
                          Super Admin (Khusus):{' '}
                          <button
                            type="button"
                            onClick={() => setIdentifier(DEFAULT_SEEDED_ACCOUNTS.superAdminCode)}
                            className="font-bold text-[#1E2D7D] dark:text-blue-300 underline cursor-pointer"
                          >
                            {DEFAULT_SEEDED_ACCOUNTS.superAdminCode}
                          </button>
                        </p>
                        <p>
                          Pemilik Usaha (WA):{' '}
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
          )}
        </div>
      </div>
    </div>
  );
};
