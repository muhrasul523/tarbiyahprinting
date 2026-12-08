import React, { useDeferredValue, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Megaphone,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AuthSession, Customer, Gender, Lead } from '../../types';
import {
  buildWaMeUrl,
  formatDateTimeId,
  formatGenderLabel,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  normalizeWa,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../../utils/formatters';
import {
  downloadLeadsExcelTemplate,
  parseExcelLeadsFile,
  parsePastedLeadsText,
  type ParsedLeadRow,
} from '../../utils/excelLeads';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';

interface CustomersLeadsTabProps {
  customers: Customer[];
  leads: Lead[];
  session: AuthSession;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

export const CustomersLeadsTab: React.FC<CustomersLeadsTabProps> = ({
  customers,
  leads,
  session,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [subTab, setSubTab] = useState<'CUSTOMERS' | 'LEADS'>('CUSTOMERS');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'LAKI_LAKI' | 'PEREMPUAN'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  // Modal Ubah Pelanggan
  const [editingCustomer, setEditingCustomer] = useState<Partial<Customer> | null>(null);

  // Modal Tambah / Ubah Calon Pelanggan (Manual, Tempel Massal, Impor Excel)
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [leadMode, setLeadMode] = useState<'MANUAL' | 'PASTE' | 'EXCEL'>('MANUAL');
  const [editingLeadId, setEditingLeadId] = useState<string>('');
  const [leadName, setLeadName] = useState('');
  const [leadGender, setLeadGender] = useState<Gender>('');
  const [leadWa, setLeadWa] = useState('');
  const [leadCategory, setLeadCategory] = useState('Umum');
  const [leadNotes, setLeadNotes] = useState('');

  // State Tempel Massal & Impor Excel
  const [pasteText, setPasteText] = useState('');
  const [bulkCategory, setBulkCategory] = useState('Calon Pelanggan');
  const [excelFileName, setExcelFileName] = useState('');
  const [excelRows, setExcelRows] = useState<ParsedLeadRow[]>([]);
  const [parsingExcel, setParsingExcel] = useState(false);

  const existingLeadWaSet = useMemo(() => new Set(leads.map((l) => normalizeWa(l.waNumber))), [leads]);
  const existingCustomerWaSet = useMemo(() => new Set(customers.map((c) => normalizeWa(c.waNumber))), [customers]);

  const pastedPreview = useMemo(() => {
    if (!pasteText.trim()) return [];
    return parsePastedLeadsText(pasteText, bulkCategory, existingLeadWaSet, existingCustomerWaSet);
  }, [pasteText, bulkCategory, existingLeadWaSet, existingCustomerWaSet]);

  const filteredCustomers = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (genderFilter !== 'ALL' && c.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.waNumber.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });
  }, [customers, deferredSearch, genderFilter]);

  const filteredLeads = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return leads.filter((l) => {
      if (genderFilter !== 'ALL' && l.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.waNumber.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        l.notes.toLowerCase().includes(q)
      );
    });
  }, [leads, deferredSearch, genderFilter]);

  const activeListLength = subTab === 'CUSTOMERS' ? filteredCustomers.length : filteredLeads.length;

  const paginatedCustomers = useMemo(() => {
    if (pageSize === 'ALL') return filteredCustomers;
    const start = (page - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, page, pageSize]);

  const paginatedLeads = useMemo(() => {
    if (pageSize === 'ALL') return filteredLeads;
    const start = (page - 1) * pageSize;
    return filteredLeads.slice(start, start + pageSize);
  }, [filteredLeads, page, pageSize]);

  const totalCompletedOrders = useMemo(
    () => customers.reduce((sum, c) => sum + Number(c.completedOrderCount || 0), 0),
    [customers]
  );

  const totalBroadcastsSent = useMemo(
    () =>
      customers.reduce((s, c) => s + Number(c.broadcastCount || 0), 0) +
      leads.reduce((s, l) => s + Number(l.broadcastCount || 0), 0),
    [customers, leads]
  );

  const openAddLeadModal = (mode: 'MANUAL' | 'PASTE' | 'EXCEL' = 'MANUAL') => {
    setEditingLeadId('');
    setLeadName('');
    setLeadGender('');
    setLeadWa('');
    setLeadCategory('Calon Pelanggan');
    setLeadNotes('');
    setPasteText('');
    setExcelFileName('');
    setExcelRows([]);
    setLeadMode(mode);
    setShowLeadModal(true);
  };

  const openEditLeadModal = (lead: Lead) => {
    setEditingLeadId(lead.id);
    setLeadName(lead.name);
    setLeadGender(lead.gender);
    setLeadWa(lead.waNumber);
    setLeadCategory(lead.category);
    setLeadNotes(lead.notes);
    setLeadMode('MANUAL');
    setShowLeadModal(true);
  };

  const handleSaveCustomerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    if (!editingCustomer.name?.trim()) {
      onNotify('Nama pelanggan wajib diisi.', 'error');
      return;
    }
    if (!editingCustomer.gender) {
      onNotify('Jenis kelamin pelanggan wajib dipilih.', 'error');
      return;
    }
    const waCheck = validateIndonesianMobile(editingCustomer.waNumber || '');
    if (!waCheck.valid) {
      onNotify(waCheck.error || 'Nomor WhatsApp tidak valid.', 'error');
      return;
    }

    const payload = { ...editingCustomer, waNumber: waCheck.normalized };
    const nameLabel = payload.name || 'Pelanggan';
    setEditingCustomer(null);

    void onRunBackground({
      label: `Menyimpan data pelanggan ${nameLabel}...`,
      doneLabel: `Data pelanggan ${nameLabel} berhasil diperbarui`,
      task: () => api.saveCustomer(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleDeleteCustomer = (c: Customer) => {
    void onRunBackground({
      label: `Menghapus pelanggan ${c.name}...`,
      doneLabel: `Pelanggan ${c.name} telah dihapus (tersimpan di Riwayat Aktivitas)`,
      task: () => api.deleteCustomer(session, c.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleSaveManualLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim()) {
      onNotify('Nama calon pelanggan wajib diisi.', 'error');
      return;
    }
    if (!leadGender) {
      onNotify('Jenis kelamin calon pelanggan wajib dipilih.', 'error');
      return;
    }
    const waCheck = validateIndonesianMobile(leadWa);
    if (!waCheck.valid) {
      onNotify(waCheck.error || 'Format nomor WhatsApp tidak sesuai.', 'error');
      return;
    }

    const payload: Partial<Lead> = {
      id: editingLeadId || undefined,
      name: leadName.trim(),
      gender: leadGender,
      waNumber: waCheck.normalized,
      category: leadCategory.trim() || 'Calon Pelanggan',
      source: editingLeadId ? undefined : 'Input Manual',
      notes: leadNotes.trim(),
    };
    const nameLabel = payload.name || 'Calon Pelanggan';
    setShowLeadModal(false);

    void onRunBackground({
      label: `Menyimpan calon pelanggan ${nameLabel}...`,
      doneLabel: `Calon pelanggan ${nameLabel} berhasil disimpan`,
      task: () => api.saveLead(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleSaveBulkParsedRows = (rows: ParsedLeadRow[], sourceLabel: string) => {
    const validRows = rows.filter((r) => r.status === 'VALID');
    if (validRows.length === 0) {
      onNotify('Tidak ada kontak valid baru yang bisa ditambahkan (semua nomor tidak valid atau sudah terdaftar).', 'error');
      return;
    }
    const payload = validRows.map((r) => ({
      name: r.name,
      gender: r.gender,
      waNumber: r.normalizedWa,
      category: r.category,
      notes: r.notes,
    }));
    const cat = bulkCategory;
    setShowLeadModal(false);
    setPasteText('');
    setExcelRows([]);
    setExcelFileName('');

    void onRunBackground({
      label: `Menyimpan ${payload.length} calon pelanggan (${sourceLabel})...`,
      doneLabel: `${payload.length} calon pelanggan berhasil disimpan`,
      task: () => api.bulkSaveLeads(session, payload, cat, sourceLabel),
      onSuccess: (res) => {
        onRefresh();
        onNotify(
          `${res.added.length} calon pelanggan ditambahkan${
            res.skipped > 0
              ? ` (${res.skippedExistingCustomer} sudah pelanggan, ${res.skippedDuplicate} duplikat, ${res.skippedInvalid} nomor tidak valid dilewati)`
              : ''
          }.`
        );
      },
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingExcel(true);
    setExcelFileName(file.name);
    try {
      const parsed = await parseExcelLeadsFile(file, bulkCategory, existingLeadWaSet, existingCustomerWaSet);
      setExcelRows(parsed);
      if (parsed.length === 0) {
        onNotify('Berkas Excel tidak memiliki baris data yang bisa dibaca. Gunakan contoh Excel agar kolomnya sesuai.', 'error');
      }
    } catch {
      onNotify('Gagal membaca berkas Excel. Pastikan format berkas .xlsx, .xls, atau .csv valid.', 'error');
    } finally {
      setParsingExcel(false);
      e.target.value = '';
    }
  };

  const handleDeleteLead = (lead: Lead) => {
    void onRunBackground({
      label: `Menghapus calon pelanggan ${lead.name}...`,
      doneLabel: `Calon pelanggan ${lead.name} telah dihapus (tersimpan di Riwayat Aktivitas)`,
      task: () => api.deleteLead(session, lead.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const renderPreviewTable = (rows: ParsedLeadRow[]) => {
    const validCount = rows.filter((r) => r.status === 'VALID').length;
    const customerDupCount = rows.filter((r) => r.status === 'ALREADY_CUSTOMER').length;
    const leadDupCount = rows.filter((r) => r.status === 'ALREADY_LEAD' || r.status === 'DUPLICATE_IN_FILE').length;
    const invalidCount = rows.filter((r) => r.status === 'INVALID_WA').length;

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2">
            <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">Siap Disimpan</p>
            <p className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-300">{validCount}</p>
          </div>
          <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 px-3 py-2">
            <p className="text-[10px] font-semibold text-[#1E2D7D] dark:text-blue-300">Sudah Pelanggan</p>
            <p className="font-mono text-base font-extrabold text-[#1E2D7D] dark:text-blue-300">{customerDupCount}</p>
          </div>
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 px-3 py-2">
            <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">Nomor Ganda</p>
            <p className="font-mono text-base font-extrabold text-amber-700 dark:text-amber-300">{leadDupCount}</p>
          </div>
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 px-3 py-2">
            <p className="text-[10px] font-semibold text-[#D91B24] dark:text-rose-300">Nomor Tidak Valid</p>
            <p className="font-mono text-base font-extrabold text-[#D91B24] dark:text-rose-300">{invalidCount}</p>
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {rows.slice(0, 60).map((r) => (
            <div key={`${r.rowNumber}-${r.rawWa}`} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-white truncate">
                  {r.name}{' '}
                  <span className="font-normal text-slate-500">({formatGenderLabel(r.gender)})</span>
                </p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums truncate">
                  {r.normalizedWa || r.rawWa} · {r.category}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                  r.status === 'VALID'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : r.status === 'ALREADY_CUSTOMER'
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-[#1E2D7D] dark:text-blue-300'
                      : r.status === 'INVALID_WA'
                        ? 'bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-300'
                        : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                }`}
                title={r.reason}
              >
                {r.status === 'VALID'
                  ? 'Valid'
                  : r.status === 'ALREADY_CUSTOMER'
                    ? 'Sudah Pelanggan'
                    : r.status === 'INVALID_WA'
                      ? 'Nomor Salah'
                      : 'Ganda'}
              </span>
            </div>
          ))}
          {rows.length > 60 && (
            <p className="px-3 py-2 text-center text-[11px] text-slate-500">
              Menampilkan 60 baris pertama dari {rows.length} baris.
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Kepala Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {isSuperAdmin ? 'Database Pelanggan & Calon Pelanggan' : 'Daftar Pelanggan & Calon Pelanggan'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Satu nomor WhatsApp (format 628...) hanya berstatus Pelanggan atau Calon Pelanggan — bebas data ganda. Calon yang memesan otomatis pindah menjadi Pelanggan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={downloadLeadsExcelTemplate}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Unduh Format Excel</span>
          </button>
          <button
            type="button"
            onClick={() => openAddLeadModal('EXCEL')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Impor Excel</span>
          </button>
          <button
            type="button"
            onClick={() => openAddLeadModal('MANUAL')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#1E2D7D] px-4 py-2 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Calon Pelanggan</span>
          </button>
        </div>
      </div>

      {/* Ringkasan 4 Angka */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Total Pelanggan',
            value: formatNumber(customers.length),
            sub: 'Sudah pernah memesan',
            icon: UserCheck,
            tone: 'bg-blue-50 dark:bg-blue-950/50 text-[#1E2D7D] dark:text-blue-300',
          },
          {
            label: 'Total Calon Pelanggan',
            value: formatNumber(leads.length),
            sub: 'Belum pernah memesan',
            icon: UserPlus,
            tone: 'bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-400',
          },
          {
            label: 'Pesanan Selesai',
            value: `${formatNumber(totalCompletedOrders)}×`,
            sub: 'Khusus pesanan berstatus Selesai',
            icon: ShoppingBag,
            tone: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Total Pesan Massal Terkirim',
            value: `${formatNumber(totalBroadcastsSent)}×`,
            sub: 'Pelanggan + Calon Pelanggan',
            icon: Megaphone,
            tone: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex items-start gap-3"
            >
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${item.tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                  {item.label}
                </p>
                <p className="mt-0.5 font-mono text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {item.value}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400 leading-snug line-clamp-2">{item.sub}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tab Pelanggan vs Calon Pelanggan + Pencarian */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 self-start">
            <button
              type="button"
              onClick={() => {
                setSubTab('CUSTOMERS');
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                subTab === 'CUSTOMERS' ? 'bg-[#1E2D7D] text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Pelanggan ({customers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('LEADS');
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                subTab === 'LEADS' ? 'bg-[#D91B24] text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Calon Pelanggan ({leads.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 md:justify-end">
            <div className="relative flex-1 md:max-w-xs min-w-[200px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama, nomor 628..., alamat..."
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3 text-sm"
              />
            </div>

            <select
              value={genderFilter}
              onChange={(e) => {
                setGenderFilter(e.target.value as 'ALL' | 'LAKI_LAKI' | 'PEREMPUAN');
                setPage(1);
              }}
              className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold"
            >
              <option value="ALL">Semua Jenis Kelamin</option>
              <option value="LAKI_LAKI">Laki-laki</option>
              <option value="PEREMPUAN">Perempuan</option>
            </select>
          </div>
        </div>

        {/* Daftar Pelanggan */}
        {subTab === 'CUSTOMERS' ? (
          paginatedCustomers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-1">
              <p className="font-bold text-slate-700 dark:text-slate-300">Belum ada data pelanggan yang sesuai.</p>
              <p>Setiap pemesan baru otomatis tercatat rapi di daftar Pelanggan ini.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedCustomers.map((c) => (
                <div
                  key={c.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{c.name}</p>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                          c.gender === 'LAKI_LAKI'
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-[#1E2D7D] dark:text-blue-300'
                            : c.gender === 'PEREMPUAN'
                              ? 'bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {formatGenderLabel(c.gender)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <a
                        href={buildWaMeUrl(c.waNumber, `Assalamu'alaikum ${c.name}, dari Tarbiyah Printing:`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline tabular-nums"
                      >
                        <span>{formatWaDisplay(c.waNumber)}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        Pesanan Selesai: {c.completedOrderCount}×
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Total Pesanan: {c.totalOrderCount}×</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatRupiah(c.totalSpent)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                        Pesan Massal Diterima: {c.broadcastCount}×
                      </span>
                      {c.lastBroadcastAt && <span>· Terakhir dikirim {formatDateTimeId(c.lastBroadcastAt)}</span>}
                      {c.address && <span>· {c.address}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingCustomer({ ...c })}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomer(c)}
                      aria-label={`Hapus pelanggan ${c.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : paginatedLeads.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 space-y-2">
            <p className="font-bold text-slate-700 dark:text-slate-300">Belum ada data calon pelanggan.</p>
            <p>Tambahkan calon pelanggan lewat input manual, salin tempel massal, atau impor berkas Excel.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedLeads.map((l) => (
              <div
                key={l.id}
                className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{l.name}</p>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                        l.gender === 'LAKI_LAKI'
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-[#1E2D7D] dark:text-blue-300'
                          : l.gender === 'PEREMPUAN'
                            ? 'bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {formatGenderLabel(l.gender)}
                    </span>
                    <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {l.category}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <a
                      href={buildWaMeUrl(l.waNumber, `Assalamu'alaikum ${l.name}, dari Tarbiyah Printing:`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline tabular-nums"
                    >
                      <span>{formatWaDisplay(l.waNumber)}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span aria-hidden="true">·</span>
                    <span>Sumber: {l.source || 'Input Manual'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                      Pesan Massal Diterima: {l.broadcastCount}×
                    </span>
                    {l.lastBroadcastAt && <span>· Terakhir {formatDateTimeId(l.lastBroadcastAt)}</span>}
                  </div>
                  {l.notes && <p className="text-[11px] text-slate-500 dark:text-slate-400">Catatan: {l.notes}</p>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditLeadModal(l)}
                    className="inline-flex h-9 items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Ubah</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLead(l)}
                    aria-label={`Hapus calon pelanggan ${l.name}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <PaginationBar
          totalItems={activeListLength}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* MODAL UBAH PELANGGAN */}
      <AnimatePresence>
        {editingCustomer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Ubah Data Pelanggan</h3>
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSaveCustomerSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1">Nama Pelanggan / Instansi *</label>
                  <input
                    type="text"
                    required
                    value={editingCustomer.name || ''}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, name: e.target.value })}
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Jenis Kelamin *</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { value: 'LAKI_LAKI', label: 'Laki-laki' },
                        { value: 'PEREMPUAN', label: 'Perempuan' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEditingCustomer({ ...editingCustomer, gender: opt.value })}
                        className={`h-10 rounded-xl border text-xs font-bold cursor-pointer ${
                          editingCustomer.gender === opt.value
                            ? 'bg-[#1E2D7D] border-[#1E2D7D] text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Nomor WhatsApp (Format 628...) *</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    value={editingCustomer.waNumber || ''}
                    onChange={(e) =>
                      setEditingCustomer({ ...editingCustomer, waNumber: sanitizeWaInput(e.target.value, false) })
                    }
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Alamat</label>
                  <input
                    type="text"
                    value={editingCustomer.address || ''}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, address: e.target.value })}
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Catatan</label>
                  <input
                    type="text"
                    value={editingCustomer.notes || ''}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, notes: e.target.value })}
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingCustomer(null)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-11 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL TAMBAH / UBAH CALON PELANGGAN (MANUAL / TEMPEL / EXCEL) */}
      <AnimatePresence>
        {showLeadModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl my-4 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {editingLeadId ? 'Ubah Data Calon Pelanggan' : 'Tambah Calon Pelanggan'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nomor yang sudah menjadi Pelanggan atau ganda otomatis ditolak/dilewati agar daftar tetap bersih.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLeadModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                {!editingLeadId && (
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                    {(
                      [
                        { id: 'MANUAL', label: 'Input Manual' },
                        { id: 'PASTE', label: 'Salin / Tempel' },
                        { id: 'EXCEL', label: 'Impor Excel (.xlsx)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setLeadMode(m.id)}
                        className={`py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          leadMode === m.id
                            ? 'bg-white dark:bg-slate-900 text-[#1E2D7D] dark:text-white shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}

                {leadMode === 'MANUAL' && (
                  <form onSubmit={handleSaveManualLead} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold mb-1">Nama / Instansi *</label>
                        <input
                          type="text"
                          required
                          value={leadName}
                          onChange={(e) => setLeadName(e.target.value)}
                          placeholder="Contoh: Ibu Rahma (UMKM Kue)"
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Jenis Kelamin *</label>
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              { value: 'LAKI_LAKI', label: 'Laki-laki' },
                              { value: 'PEREMPUAN', label: 'Perempuan' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setLeadGender(opt.value)}
                              className={`h-11 rounded-xl border text-xs font-bold cursor-pointer ${
                                leadGender === opt.value
                                  ? 'bg-[#1E2D7D] border-[#1E2D7D] text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold mb-1">Nomor WhatsApp (628...) *</label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          value={leadWa}
                          onChange={(e) => setLeadWa(sanitizeWaInput(e.target.value, false))}
                          placeholder="081234567890 atau 6281234567890"
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Kelompok / Kategori</label>
                        <input
                          type="text"
                          value={leadCategory}
                          onChange={(e) => setLeadCategory(e.target.value)}
                          placeholder="Sekolah / UMKM / Masjid"
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1">Catatan</label>
                      <input
                        type="text"
                        value={leadNotes}
                        onChange={(e) => setLeadNotes(e.target.value)}
                        placeholder="Kebutuhan cetak yang diminati..."
                        className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{editingLeadId ? 'Simpan Perubahan' : 'Simpan Calon Pelanggan'}</span>
                    </button>
                  </form>
                )}

                {leadMode === 'PASTE' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold mb-1">Kelompok Bawaan</label>
                      <input
                        type="text"
                        value={bulkCategory}
                        onChange={(e) => setBulkCategory(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        Tempel Daftar Kontak (1 baris: Nama, L/P, Nomor WA)
                      </label>
                      <textarea
                        rows={5}
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        placeholder={
                          'Ahmad Fauzi, L, 081234567891, Sekolah\nIbu Syamsiah, P, 6285211223344, UMKM\nHumas Masjid, Laki-laki, 082199887766'
                        }
                        className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs"
                      />
                    </div>

                    {pastedPreview.length > 0 && renderPreviewTable(pastedPreview)}

                    <button
                      type="button"
                      disabled={pastedPreview.filter((r) => r.status === 'VALID').length === 0}
                      onClick={() => handleSaveBulkParsedRows(pastedPreview, 'Salin & Tempel Massal')}
                      className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Simpan {pastedPreview.filter((r) => r.status === 'VALID').length} Calon Pelanggan Valid
                      </span>
                    </button>
                  </div>
                )}

                {leadMode === 'EXCEL' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/25 p-4">
                      <div className="text-xs text-emerald-900 dark:text-emerald-200">
                        <p className="font-bold">Gunakan Kolom Standar: Nama, Jenis Kelamin, Nomor WA, Kelompok, Catatan</p>
                        <p className="mt-0.5 text-[11px] opacity-90">
                          Mendukung berkas Excel <strong>.xlsx</strong>, <strong>.xls</strong>, maupun <strong>.csv</strong>.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={downloadLeadsExcelTemplate}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh Format Excel (.xlsx)</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Kelompok Bawaan (jika kolom kosong)</label>
                        <input
                          type="text"
                          value={bulkCategory}
                          onChange={(e) => setBulkCategory(e.target.value)}
                          className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Pilih Berkas Excel</label>
                        <label className="flex h-10 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#1E2D7D]/40 bg-blue-50/40 dark:bg-blue-950/20 px-4 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                          <Upload className="h-4 w-4" />
                          <span className="truncate">
                            {parsingExcel ? 'Membaca berkas...' : excelFileName || 'Pilih File .xlsx / .xls / .csv'}
                          </span>
                          <input
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            onChange={(e) => void handleExcelFileSelected(e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {excelRows.length > 0 && renderPreviewTable(excelRows)}

                    <button
                      type="button"
                      disabled={excelRows.filter((r) => r.status === 'VALID').length === 0}
                      onClick={() => handleSaveBulkParsedRows(excelRows, `Impor Excel (${excelFileName || 'Berkas'})`)}
                      className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-50 cursor-pointer"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      <span>
                        Impor {excelRows.filter((r) => r.status === 'VALID').length} Calon Pelanggan Valid
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
