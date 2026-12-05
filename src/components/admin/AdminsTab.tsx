import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Crown, KeyRound, Plus, Power, RotateCcw, Shield, Trash2, UserCheck, X } from 'lucide-react';
import type { AdminUser, AuthSession, Role } from '../../types';
import {
  formatDateTimeId,
  formatWaDisplay,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../../utils/formatters';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';

interface AdminsTabProps {
  admins: AdminUser[];
  session: AuthSession;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

export const AdminsTab: React.FC<AdminsTabProps> = ({
  admins,
  session,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const [editing, setEditing] = useState<Partial<AdminUser> | null>(null);
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const isOwner = session.user.role === 'OWNER';

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) {
      onNotify('Nama lengkap wajib diisi.', 'error');
      return;
    }
    const waCheck = validateIndonesianMobile(editing.waNumber || '');
    if (!waCheck.valid) {
      onNotify(waCheck.error || 'Nomor WhatsApp admin tidak valid.', 'error');
      return;
    }

    const payload: Partial<AdminUser> = {
      ...editing,
      waNumber: waCheck.normalized,
      role: isSuperAdmin ? editing.role || 'ADMIN' : 'ADMIN',
    };
    const targetName = payload.name || 'Admin';
    setEditing(null);

    void onRunBackground({
      label: `Menyimpan akun ${targetName}...`,
      doneLabel: `Akun ${targetName} berhasil disimpan`,
      task: () => api.saveAdmin(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleToggle = (adm: AdminUser) => {
    if (adm.id === session.user.id) {
      onNotify('Tidak dapat menonaktifkan akun yang sedang dipakai.', 'error');
      return;
    }
    const nextActive = !adm.isActive;
    void onRunBackground({
      label: `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} akun ${adm.name}...`,
      doneLabel: `Akun ${adm.name} berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}`,
      task: () => api.saveAdmin(session, { ...adm, isActive: nextActive }),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleResetPassword = (adm: AdminUser) => {
    void onRunBackground({
      label: `Mengatur ulang kata sandi ${adm.name}...`,
      doneLabel: `Kata sandi ${adm.name} diatur ulang — pemilik akun akan membuat sandi baru saat masuk berikutnya`,
      task: () => api.resetAdminPassword(session, adm.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleDelete = (adm: AdminUser) => {
    void onRunBackground({
      label: `Menghapus akun ${adm.name}...`,
      doneLabel: `Akun ${adm.name} telah dihapus`,
      task: () => api.deleteAdmin(session, adm.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const getRoleBadge = (role: Role) => {
    if (role === 'SUPER_ADMIN') return 'Super Admin';
    if (role === 'OWNER') return 'Pemilik';
    return 'Admin';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Kelola Tim Admin</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isOwner
              ? 'Tambah atau ubah nama, nomor WhatsApp, status aktif, serta atur ulang kata sandi anggota tim admin Anda.'
              : 'Atur akun Admin, Pemilik, dan Super Admin. Setiap akun memiliki kata sandi pribadi masing-masing.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ name: '', waNumber: '', role: 'ADMIN', isActive: true })}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#15205B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Admin</span>
        </button>
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 divide-y divide-slate-100 dark:divide-slate-800">
        {admins.map((adm) => {
          const isSelf = adm.id === session.user.id;
          const canModifyRow = isSuperAdmin || (isOwner && adm.role === 'ADMIN');

          return (
            <div
              key={adm.id}
              className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl shrink-0 ${
                    adm.role === 'SUPER_ADMIN'
                      ? 'bg-[#1E2D7D]/10 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300'
                      : adm.role === 'OWNER'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                        : 'bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-400'
                  }`}
                >
                  {adm.role === 'SUPER_ADMIN' ? (
                    <Shield className="h-5 w-5" />
                  ) : adm.role === 'OWNER' ? (
                    <Crown className="h-5 w-5" />
                  ) : (
                    <UserCheck className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-bold text-[#1E2D7D] dark:text-blue-300">{getRoleBadge(adm.role)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={adm.isActive ? 'font-semibold text-emerald-600' : 'font-semibold text-slate-400'}>
                      {adm.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                        adm.hasPassword
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      <KeyRound className="h-3 w-3" />
                      {adm.hasPassword ? 'Sandi Aktif' : 'Belum Atur Sandi'}
                    </span>
                    {isSelf && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#D91B24]">Akun Anda</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{adm.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatWaDisplay(adm.waNumber)}
                    {adm.lastLogin ? ` · Terakhir masuk ${formatDateTimeId(adm.lastLogin)}` : ''}
                  </p>
                </div>
              </div>

              {canModifyRow && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {adm.hasPassword && (
                    <button
                      type="button"
                      onClick={() => handleResetPassword(adm)}
                      title="Atur ulang kata sandi agar pengguna membuat sandi baru"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset Sandi</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSelf}
                    onClick={() => handleToggle(adm)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{adm.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing({ ...adm })}
                    className="inline-flex h-10 items-center rounded-xl bg-slate-100 dark:bg-slate-800 px-3 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    Ubah
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => handleDelete(adm)}
                      aria-label={`Hapus ${adm.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {editing.id ? 'Ubah Data Admin' : 'Tambah Admin Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSave} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Nomor WhatsApp Terdaftar (Angka Saja) *</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    value={editing.waNumber || ''}
                    onChange={(e) => setEditing({ ...editing, waNumber: sanitizeWaInput(e.target.value, false) })}
                    placeholder="081234567890 atau 6281234567890"
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm tabular-nums"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Saat pertama kali masuk, pengguna ini akan diminta membuat kata sandi pribadi sendiri.
                  </p>
                </div>
                {isSuperAdmin && (
                  <div>
                    <label className="block text-xs font-bold mb-1">Peran / Hak Akses</label>
                    <select
                      value={editing.role || 'ADMIN'}
                      onChange={(e) => setEditing({ ...editing, role: e.target.value as Role })}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold"
                    >
                      <option value="ADMIN">Admin (Pesanan, Pelanggan, Barang Jualan, Nota, Live Chat, Pesan Massal)</option>
                      <option value="OWNER">Pemilik / Owner (Semua Akses Admin + Kelola Tim Admin)</option>
                      <option value="SUPER_ADMIN">Super Admin (Akses Penuh + Pengaturan + Code.gs)</option>
                    </select>
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    <span>Simpan</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
