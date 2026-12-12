import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminBootstrapData,
  AuthSession,
  CatalogCategoryItem,
  CatalogUnitItem,
  Product,
  ProductAddon,
  ProductVariant,
} from '../../types';
import { formatNumber, formatRupiah, getProductImage } from '../../utils/formatters';
import { api, DEFAULT_CATEGORIES, DEFAULT_UNITS } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';
import { SquareImageCropModal } from '../common/SquareImageCropModal';

interface ProductsTabProps {
  products: Product[];
  categories?: CatalogCategoryItem[];
  units?: CatalogUnitItem[];
  session: AuthSession;
  onRefresh: () => void;
  onOptimisticPatch?: (updater: (prev: AdminBootstrapData) => AdminBootstrapData) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

const IMAGE_KEYS = [
  { value: 'spanduk', label: 'Spanduk & Banner' },
  { value: 'souvenir', label: 'Souvenir Custom' },
  { value: 'buku', label: 'Buku, Brosur & Undangan' },
  { value: 'stiker', label: 'Stiker & Kemasan' },
];

function inferFallbackImageKey(categoryName: string): string {
  const s = categoryName.toLowerCase();
  if (s.includes('spanduk') || s.includes('banner')) return 'spanduk';
  if (s.includes('buku') || s.includes('brosur') || s.includes('cetak')) return 'buku';
  if (s.includes('stiker') || s.includes('kemasan') || s.includes('label')) return 'stiker';
  return 'souvenir';
}

export const ProductsTab: React.FC<ProductsTabProps> = ({
  products,
  categories,
  units,
  session,
  onRefresh,
  onOptimisticPatch,
  onNotify,
  onRunBackground,
}) => {
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [categoryFilter, setCategoryFilter] = useState('Semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const [editing, setEditing] = useState<(Partial<Product> & { imageDataUrl?: string; clearImage?: boolean }) | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [addons, setAddons] = useState<ProductAddon[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const managedCategories = useMemo(
    () =>
      (categories && categories.length > 0 ? categories : DEFAULT_CATEGORIES)
        .slice()
        .sort((a, b) => a.order - b.order),
    [categories]
  );

  const managedUnits = useMemo(
    () =>
      (units && units.length > 0 ? units : DEFAULT_UNITS)
        .slice()
        .sort((a, b) => a.order - b.order),
    [units]
  );

  const filterCategoryTabs = useMemo(() => {
    const s = new Set<string>(['Semua']);
    managedCategories.forEach((c) => s.add(c.name));
    products.forEach((p) => p.category && s.add(p.category));
    return Array.from(s);
  }, [managedCategories, products]);

  const nextAutoCodePreview = useMemo(() => {
    const maxNum = products.reduce((mx, p) => {
      const m = String(p.code || '').match(/BRG-(\d+)/i);
      return m && m[1] ? Math.max(mx, Number(m[1])) : mx;
    }, 0);
    return `BRG-${String(Math.max(maxNum + 1, products.length + 1)).padStart(3, '0')}`;
  }, [products]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'Semua' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, deferredSearch]);

  const paginated = useMemo(() => {
    if (pageSize === 'ALL') return filtered;
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const openModal = (prod?: Product) => {
    setShowAdvanced(false);
    setCropFile(null);
    if (prod) {
      setEditing({ ...prod });
      setVariants(prod.variants.length ? prod.variants.map((v) => ({ ...v })) : []);
      setAddons(prod.addons?.length ? prod.addons.map((a) => ({ ...a })) : []);
    } else {
      const defaultCat = managedCategories[0]?.name || 'Souvenir Custom';
      const defaultUnit = managedUnits[0]?.name || 'pcs';
      setEditing({
        code: '',
        name: '',
        category: defaultCat,
        unit: defaultUnit,
        basePrice: 15000,
        minOrder: 1,
        leadTime: '1-2 Hari Kerja',
        description: '',
        imageKey: inferFallbackImageKey(defaultCat),
        imageUrl: '',
        isActive: true,
        sortOrder: products.length + 1,
      });
      setVariants([]);
      setAddons([]);
    }
  };

  const handlePhotoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Silakan pilih berkas gambar (JPG, PNG, WEBP).', 'error');
      return;
    }
    setCropFile(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) {
      onNotify('Nama barang wajib diisi.', 'error');
      return;
    }
    const cleanVariants = variants.filter((v) => v.label.trim());
    const cleanAddons: ProductAddon[] = addons
      .filter((a) => a.name.trim())
      .map((a, idx) => ({
        id: a.id || `ADD-${Date.now().toString(36)}-${idx + 1}`,
        name: a.name.trim(),
        unit: a.unit.trim() || 'pcs',
        price: Math.max(0, Math.round(Number(a.price || 0))),
      }));
    const payload = {
      ...editing,
      imageKey: editing.imageKey || inferFallbackImageKey(editing.category || ''),
      variants: cleanVariants,
      addons: cleanAddons,
    };
    const prodName = editing.name.trim();
    const tempId = editing.id || `TEMP-PRD-${Date.now()}`;
    const optimisticProd: Product = {
      id: tempId,
      code: editing.code || nextAutoCodePreview,
      name: prodName,
      category: editing.category || managedCategories[0]?.name || 'Souvenir Custom',
      unit: editing.unit || managedUnits[0]?.name || 'pcs',
      basePrice: Number(editing.basePrice || 0),
      minOrder: Math.max(1, Number(editing.minOrder || 1)),
      leadTime: editing.leadTime || '1-2 Hari Kerja',
      description: editing.description || '',
      variants: cleanVariants,
      addons: cleanAddons,
      imageKey: payload.imageKey,
      imageUrl: editing.clearImage ? '' : editing.imageDataUrl || editing.imageUrl || '',
      isActive: editing.isActive !== false,
      sortOrder: Number(editing.sortOrder || products.length + 1),
      updatedAt: new Date().toISOString(),
    };

    setEditing(null);
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => {
        const exists = prev.products.some((p) => p.id === tempId);
        return {
          ...prev,
          products: exists
            ? prev.products.map((p) => (p.id === tempId ? optimisticProd : p))
            : [...prev.products, optimisticProd],
        };
      });
    }

    void onRunBackground({
      label: `Menyimpan "${prodName}"${payload.imageDataUrl ? ' & mengunggah foto 1:1 ke Drive' : ''}...`,
      doneLabel: `Barang "${prodName}" berhasil disimpan`,
      task: () => api.saveProduct(session, payload),
      onSuccess: (res) => {
        const saved = res?.product;
        if (onOptimisticPatch && saved) {
          onOptimisticPatch((prev) => ({
            ...prev,
            products: prev.products.some((p) => p.id === tempId || p.id === saved.id)
              ? prev.products.map((p) => (p.id === tempId || p.id === saved.id ? saved : p))
              : [...prev.products, saved],
          }));
        }
        onRefresh();
      },
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  const handleToggleActive = (prod: Product) => {
    const nextActive = !prod.isActive;
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === prod.id ? { ...p, isActive: nextActive } : p)),
      }));
    }
    void onRunBackground({
      label: `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} "${prod.name}"...`,
      doneLabel: `"${prod.name}" berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}`,
      task: () => api.saveProduct(session, { ...prod, isActive: nextActive }),
      onSuccess: () => onRefresh(),
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  const handleDelete = (prod: Product) => {
    if (onOptimisticPatch) {
      onOptimisticPatch((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== prod.id),
      }));
    }
    void onRunBackground({
      label: `Menghapus "${prod.name}"...`,
      doneLabel: `"${prod.name}" telah dihapus`,
      task: () => api.deleteProduct(session, prod.id),
      onSuccess: () => onRefresh(),
      onError: (err) => {
        onRefresh();
        onNotify(err.message, 'error');
      },
    });
  };

  const modalPreviewSrc = editing
    ? getProductImage(editing.imageKey, editing.clearImage ? '' : editing.imageDataUrl || editing.imageUrl)
    : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Barang Jualan &amp; Patokan Harga</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'ID barang terisi otomatis, kategori & satuan pilihan ganda, dan foto produk rasio 1:1 tersimpan di Google Drive.'
              : 'ID barang terisi otomatis, kategori & satuan pilihan ganda, serta foto produk rapi rasio 1:1.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Barang</span>
        </button>
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari kode atau nama barang..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {filterCategoryTabs.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  setPage(1);
                }}
                className={`h-11 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#1E2D7D] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {paginated.map((prod) => (
            <div
              key={prod.id}
              className="py-4 first:pt-1 last:pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <img
                  src={getProductImage(prod.imageKey, prod.imageUrl)}
                  alt={prod.name}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 sm:h-20 sm:w-20 aspect-square rounded-2xl object-cover bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300">{prod.code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{prod.category}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        prod.isActive ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-semibold text-slate-400'
                      }
                    >
                      {prod.isActive ? 'Tampil di Katalog' : 'Disembunyikan'}
                    </span>
                  </div>
                  <h3 className="mt-0.5 text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                    {prod.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
                    Harga satuan:{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">{formatRupiah(prod.basePrice)}</strong> /{' '}
                    {prod.unit}
                    {prod.variants.length > 0 ? ` · ${formatNumber(prod.variants.length)} pilihan ukuran/bahan` : ''}
                    {prod.addons && prod.addons.length > 0 ? ` · ${formatNumber(prod.addons.length)} add-on` : ''}
                  </p>
                  {prod.addons && prod.addons.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {prod.addons.map((addon) => (
                        <span
                          key={addon.id}
                          className="inline-flex items-center rounded-lg bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 text-[11px] font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums"
                        >
                          + {addon.name} ({formatRupiah(addon.price)}/{addon.unit})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleActive(prod)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{prod.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openModal(prod)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3.5 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Ubah</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(prod)}
                  aria-label={`Hapus ${prod.name}`}
                  className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <PaginationBar
          totalItems={filtered.length}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Modal Tambah / Ubah Barang */}
      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl my-4 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {editing.id ? 'Ubah Barang Jualan' : 'Tambah Barang Jualan Baru'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Cukup isi data inti barang dan unggah foto 1:1 — mudah &amp; siap tampil di katalog.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSave} className="p-6 space-y-4">
                {/* Baris 1: ID Otomatis & Kategori */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ID Barang (Otomatis)
                    </label>
                    <input
                      type="text"
                      readOnly={!editing.id}
                      value={editing.code || nextAutoCodePreview}
                      onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                      className={`w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 px-3 font-mono text-sm font-bold uppercase ${
                        editing.id
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-[#1E2D7D] dark:text-blue-300'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Kategori Barang *
                    </label>
                    <select
                      value={editing.category || managedCategories[0]?.name || ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          category: e.target.value,
                          imageKey: inferFallbackImageKey(e.target.value),
                        })
                      }
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold"
                    >
                      {managedCategories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                      {editing.category &&
                        !managedCategories.some((c) => c.name === editing.category) && (
                          <option value={editing.category}>{editing.category}</option>
                        )}
                    </select>
                  </div>
                </div>

                {/* Baris 2: Nama Barang */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Barang *
                  </label>
                  <input
                    type="text"
                    required
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Contoh: Mug Keramik Custom / Spanduk Flexi Outdoor"
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                  />
                </div>

                {/* Baris 3: Satuan & Harga Satuan */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Satuan *
                    </label>
                    <select
                      value={editing.unit || managedUnits[0]?.name || ''}
                      onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold"
                    >
                      {managedUnits.map((u) => (
                        <option key={u.id} value={u.name}>
                          {u.name}
                        </option>
                      ))}
                      {editing.unit && !managedUnits.some((u) => u.name === editing.unit) && (
                        <option value={editing.unit}>{editing.unit}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Harga Satuan (Rp) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={editing.basePrice ?? 0}
                      onChange={(e) => setEditing({ ...editing, basePrice: Number(e.target.value || 0) })}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm font-bold tabular-nums"
                    />
                  </div>
                </div>

                {/* Add-On / Tambahan Opsional Produk */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Add-On / Tambahan Opsional ({addons.length})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        Contoh untuk Spanduk: Cincin / Mata Ayam Rp 1.000 per pcs, Selongsong Bambu Rp 5.000 per sisi.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAddons((prev) => [
                          ...prev,
                          {
                            id: `ADD-${Date.now().toString(36)}-${prev.length + 1}`,
                            name: '',
                            unit: 'pcs',
                            price: 1000,
                          },
                        ])
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tambah Add-On</span>
                    </button>
                  </div>

                  {addons.length === 0 ? (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Belum ada add-on. Klik Tambah Add-On jika produk ini memiliki pilihan tambahan berbayar.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {addons.map((addon, idx) => (
                        <div
                          key={addon.id || idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5"
                        >
                          <div className="sm:col-span-5">
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 sm:hidden">
                              Nama Add-On
                            </label>
                            <input
                              type="text"
                              value={addon.name}
                              onChange={(e) =>
                                setAddons((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                                )
                              }
                              placeholder="Mis. Cincin / Mata Ayam"
                              className="w-full h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs sm:text-sm"
                            />
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-6 sm:col-span-6 gap-2">
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 sm:hidden">
                                Satuan
                              </label>
                              <input
                                type="text"
                                value={addon.unit}
                                onChange={(e) =>
                                  setAddons((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                                  )
                                }
                                placeholder="pcs"
                                className="w-full h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs sm:text-sm"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 sm:hidden">
                                Harga (Rp)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={addon.price}
                                onChange={(e) =>
                                  setAddons((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, price: Math.max(0, Number(e.target.value || 0)) } : row
                                    )
                                  )
                                }
                                placeholder="Harga (Rp)"
                                className="w-full h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-xs sm:text-sm tabular-nums"
                              />
                            </div>
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label="Hapus add-on"
                              className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Baris 4: Foto Produk 1:1 (Google Drive) */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2.5">
                    {isSuperAdmin
                      ? 'Foto Produk (Wajib Rasio 1:1 · Tersimpan di Google Drive)'
                      : 'Foto Produk (Wajib Rasio 1:1)'}
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="h-24 w-24 aspect-square rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0">
                      <img
                        src={modalPreviewSrc}
                        alt="Pratinjau 1:1"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-2 flex-1">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoFileSelected}
                        className="hidden"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer"
                        >
                          <Camera className="h-4 w-4" />
                          <span>{editing.imageDataUrl || editing.imageUrl ? 'Ganti & Potong 1:1' : 'Unggah Foto 1:1'}</span>
                        </button>
                        {(editing.imageDataUrl || (editing.imageUrl && !editing.clearImage)) && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                imageDataUrl: undefined,
                                clearImage: true,
                              })
                            }
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus Foto</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isSuperAdmin ? (
                          <>
                            Saat memilih gambar, bingkai crop otomatis diatur <strong>1:1</strong>. Foto diunggah ke Google Drive ketika Anda menekan Simpan.
                          </>
                        ) : (
                          <>
                            Saat memilih gambar, bingkai potongan otomatis diatur <strong>1:1</strong>. Foto otomatis tersimpan ketika Anda menekan Simpan.
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Status Tampil di Katalog */}
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.isActive !== false}
                    onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#1E2D7D]"
                  />
                  <span>Tampilkan barang ini di katalog halaman utama</span>
                </label>

                {/* Pengaturan Lanjutan Opsional (Collapsible) */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="w-full flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/60 px-4 py-3 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <span>Pengaturan Lanjutan (Opsional: Pilihan Bahan/Ukuran, Min. Pesan, Keterangan)</span>
                    {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>

                  {showAdvanced && (
                    <div className="p-4 space-y-4 border-t border-slate-200 dark:border-slate-800">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Min. Pesan
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={editing.minOrder ?? 1}
                            onChange={(e) =>
                              setEditing({ ...editing, minOrder: Math.max(1, Number(e.target.value || 1)) })
                            }
                            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Perkiraan Kerja
                          </label>
                          <input
                            type="text"
                            value={editing.leadTime || ''}
                            onChange={(e) => setEditing({ ...editing, leadTime: e.target.value })}
                            placeholder="1-2 Hari Kerja"
                            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Gambar Cadangan
                          </label>
                          <select
                            value={editing.imageKey || 'souvenir'}
                            onChange={(e) => setEditing({ ...editing, imageKey: e.target.value })}
                            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                          >
                            {IMAGE_KEYS.map((k) => (
                              <option key={k.value} value={k.value}>
                                {k.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Keterangan Produk
                        </label>
                        <textarea
                          rows={2}
                          value={editing.description || ''}
                          onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                          placeholder="Deskripsi singkat bahan, finishing, atau ukuran..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                        />
                      </div>

                      <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            Pilihan Bahan / Ukuran Khusus ({variants.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setVariants((prev) => [...prev, { label: '', price: editing.basePrice || 0 }])
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-[#1E2D7D] dark:text-blue-300 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Tambah Pilihan
                          </button>
                        </div>

                        {variants.map((v, idx) => (
                          <div key={idx} className="flex gap-2">
                            <input
                              type="text"
                              value={v.label}
                              onChange={(e) =>
                                setVariants((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row))
                                )
                              }
                              placeholder="Mis. Flexi Korea 340gr / 60x160 cm"
                              className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                            />
                            <input
                              type="number"
                              min={0}
                              value={v.price}
                              onChange={(e) =>
                                setVariants((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, price: Number(e.target.value || 0) } : row
                                  )
                                )
                              }
                              placeholder="Harga"
                              className="w-32 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                              className="h-10 w-10 inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 px-5 text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-11 inline-flex items-center gap-2 rounded-xl bg-[#1E2D7D] px-6 text-sm font-bold text-white hover:bg-[#15205B] cursor-pointer"
                  >
                    <span>Simpan Barang</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Cropper 1:1 */}
      <AnimatePresence>
        {cropFile && (
          <SquareImageCropModal
            file={cropFile}
            onCancel={() => setCropFile(null)}
            onConfirm={(croppedDataUrl) => {
              setEditing((prev) =>
                prev
                  ? {
                      ...prev,
                      imageDataUrl: croppedDataUrl,
                      clearImage: false,
                    }
                  : prev
              );
              setCropFile(null);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
