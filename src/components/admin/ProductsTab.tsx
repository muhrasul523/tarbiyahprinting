import React, { useDeferredValue, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Edit3, Plus, Power, Search, Trash2, X } from 'lucide-react';
import type { AuthSession, Product, ProductVariant } from '../../types';
import { formatNumber, formatRupiah, getProductImage } from '../../utils/formatters';
import { api } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { PaginationBar, type PageSizeOption } from '../common/PaginationBar';

interface ProductsTabProps {
  products: Product[];
  session: AuthSession;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

const IMAGE_KEYS = [
  { value: 'spanduk', label: 'Spanduk & Banner' },
  { value: 'souvenir', label: 'Souvenir Custom (Mug/Tumbler/Tas)' },
  { value: 'buku', label: 'Buku, Brosur & Undangan' },
  { value: 'stiker', label: 'Stiker & Kemasan Kotak' },
];

export const ProductsTab: React.FC<ProductsTabProps> = ({
  products,
  session,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [category, setCategory] = useState('Semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);

  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);

  const categories = useMemo(() => {
    const s = new Set<string>(['Semua']);
    products.forEach((p) => p.category && s.add(p.category));
    return Array.from(s);
  }, [products]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'Semua' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, category, deferredSearch]);

  const paginated = useMemo(() => {
    if (pageSize === 'ALL') return filtered;
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const openModal = (prod?: Product) => {
    if (prod) {
      setEditing({ ...prod });
      setVariants(prod.variants.length ? prod.variants.map((v) => ({ ...v })) : []);
    } else {
      setEditing({
        code: '',
        name: '',
        category: 'Souvenir Custom',
        unit: 'pcs',
        basePrice: 15000,
        minOrder: 1,
        leadTime: '2-3 Hari Kerja',
        description: '',
        imageKey: 'souvenir',
        isActive: true,
        sortOrder: products.length + 1,
      });
      setVariants([{ label: 'Standar', price: 15000 }]);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) {
      onNotify('Nama produk wajib diisi.', 'error');
      return;
    }
    const cleanVariants = variants.filter((v) => v.label.trim());
    const payload = { ...editing, variants: cleanVariants };
    const prodName = editing.name.trim();
    setEditing(null);

    void onRunBackground({
      label: `Menyimpan produk "${prodName}"...`,
      doneLabel: `Produk "${prodName}" berhasil disimpan`,
      task: () => api.saveProduct(session, payload),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleToggleActive = (prod: Product) => {
    const nextActive = !prod.isActive;
    void onRunBackground({
      label: `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} "${prod.name}"...`,
      doneLabel: `Produk "${prod.name}" berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}`,
      task: () => api.saveProduct(session, { ...prod, isActive: nextActive }),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  const handleDelete = (prod: Product) => {
    void onRunBackground({
      label: `Menghapus "${prod.name}"...`,
      doneLabel: `Produk "${prod.name}" telah dihapus`,
      task: () => api.deleteProduct(session, prod.id),
      onSuccess: () => onRefresh(),
      onError: (err) => onNotify(err.message, 'error'),
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Barang Jualan &amp; Patokan Harga</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Kelola katalog percetakan, satuan, harga dasar, dan pilihan ukuran yang tampil di halaman utama.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Produk</span>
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
              placeholder="Cari kode atau nama barang jualan..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-3.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setPage(1);
                }}
                className={`h-11 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat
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
                  src={getProductImage(prod.imageKey)}
                  alt={prod.name}
                  referrerPolicy="no-referrer"
                  className="h-16 w-20 rounded-2xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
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
                      {prod.isActive ? 'Aktif di Katalog' : 'Nonaktif'}
                    </span>
                  </div>
                  <h3 className="mt-0.5 text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                    {prod.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Mulai <strong className="font-mono text-slate-900 dark:text-slate-100">{formatRupiah(prod.basePrice)}</strong>/
                    {prod.unit} · Min. {formatNumber(prod.minOrder)} {prod.unit} · {prod.variants.length} pilihan
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleActive(prod)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{prod.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openModal(prod)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-3 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Ubah</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(prod)}
                  aria-label={`Hapus ${prod.name}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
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

      {/* Modal Tambah / Ubah Produk */}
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
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {editing.id ? 'Ubah Barang Jualan' : 'Tambah Barang Jualan Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSave} className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Kode</label>
                    <input
                      type="text"
                      value={editing.code || ''}
                      onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                      placeholder="SPK-FLX"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm uppercase"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Produk *
                    </label>
                    <input
                      type="text"
                      required
                      value={editing.name || ''}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      placeholder="Contoh: Mug Keramik Custom"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Kategori</label>
                    <input
                      type="text"
                      value={editing.category || ''}
                      onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                      placeholder="Souvenir Custom"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Satuan</label>
                    <input
                      type="text"
                      value={editing.unit || ''}
                      onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                      placeholder="pcs / m² / set"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Harga Dasar (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editing.basePrice ?? 0}
                      onChange={(e) => setEditing({ ...editing, basePrice: Number(e.target.value || 0) })}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Min. Pesan</label>
                    <input
                      type="number"
                      min={1}
                      value={editing.minOrder ?? 1}
                      onChange={(e) => setEditing({ ...editing, minOrder: Math.max(1, Number(e.target.value || 1)) })}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm tabular-nums"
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
                      placeholder="2-3 Hari Kerja"
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Gambar Kategori
                    </label>
                    <select
                      value={editing.imageKey || 'souvenir'}
                      onChange={(e) => setEditing({ ...editing, imageKey: e.target.value })}
                      className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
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
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Keterangan</label>
                  <textarea
                    rows={2}
                    value={editing.description || ''}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Daftar Pilihan Bahan / Ukuran &amp; Patokan Harga
                    </span>
                    <button
                      type="button"
                      onClick={() => setVariants((prev) => [...prev, { label: '', price: editing.basePrice || 0 }])}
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
                          setVariants((prev) => prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)))
                        }
                        placeholder="Contoh: Flexi Korea 340gr"
                        className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                      />
                      <input
                        type="number"
                        min={0}
                        value={v.price}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, price: Number(e.target.value || 0) } : row))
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
                    <span>Simpan Produk</span>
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
