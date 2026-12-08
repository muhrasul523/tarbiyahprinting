import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Edit3, Plus, Scale, Tags, Trash2, X } from 'lucide-react';
import type { AuthSession, CatalogCategoryItem, CatalogUnitItem, Product } from '../../types';
import { api, DEFAULT_CATEGORIES, DEFAULT_UNITS } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';

interface CatalogTaxonomyTabProps {
  categories?: CatalogCategoryItem[];
  units?: CatalogUnitItem[];
  products: Product[];
  session: AuthSession;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

export const CatalogTaxonomyTab: React.FC<CatalogTaxonomyTabProps> = ({
  categories,
  units,
  products,
  session,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const initialCategories = useMemo(
    () =>
      (categories && categories.length > 0 ? categories : DEFAULT_CATEGORIES)
        .slice()
        .sort((a, b) => a.order - b.order),
    [categories]
  );

  const initialUnits = useMemo(
    () =>
      (units && units.length > 0 ? units : DEFAULT_UNITS)
        .slice()
        .sort((a, b) => a.order - b.order),
    [units]
  );

  const [catList, setCatList] = useState<CatalogCategoryItem[]>(initialCategories);
  const [unitList, setUnitList] = useState<CatalogUnitItem[]>(initialUnits);

  useEffect(() => {
    setCatList(initialCategories);
  }, [initialCategories]);

  useEffect(() => {
    setUnitList(initialUnits);
  }, [initialUnits]);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newUnitName, setNewUnitName] = useState('');

  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');

  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingUnitValue, setEditingUnitValue] = useState('');

  const categoryUsage = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    });
    return map;
  }, [products]);

  const unitUsage = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      map.set(p.unit, (map.get(p.unit) || 0) + 1);
    });
    return map;
  }, [products]);

  const persistTaxonomy = (
    nextCats: CatalogCategoryItem[],
    nextUnits: CatalogUnitItem[],
    label: string,
    doneLabel: string,
    renameCategoryMap?: Record<string, string>,
    renameUnitMap?: Record<string, string>
  ) => {
    const normalizedCats = nextCats.map((c, idx) => ({ ...c, order: idx + 1 }));
    const normalizedUnits = nextUnits.map((u, idx) => ({ ...u, order: idx + 1 }));
    setCatList(normalizedCats);
    setUnitList(normalizedUnits);

    void onRunBackground({
      label,
      doneLabel,
      task: () =>
        api.saveCatalogTaxonomy(session, {
          categories: normalizedCats,
          units: normalizedUnits,
          renameCategoryMap,
          renameUnitMap,
        }),
      onSuccess: () => onRefresh(),
      onError: (err) => {
        onNotify(err.message, 'error');
        setCatList(initialCategories);
        setUnitList(initialUnits);
      },
    });
  };

  /* ---------- KATEGORI ---------- */

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCategoryName.trim();
    if (!cleaned) return;
    if (catList.some((c) => c.name.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Kategori "${cleaned}" sudah ada.`, 'error');
      return;
    }
    const next: CatalogCategoryItem[] = [
      ...catList,
      { id: `cat-${Date.now().toString(36)}`, name: cleaned, order: catList.length + 1 },
    ];
    setNewCategoryName('');
    persistTaxonomy(next, unitList, `Menambah kategori "${cleaned}"...`, `Kategori "${cleaned}" ditambahkan`);
  };

  const handleSaveCategoryEdit = (item: CatalogCategoryItem) => {
    const cleaned = editingCatValue.trim();
    if (!cleaned) {
      onNotify('Nama kategori tidak boleh kosong.', 'error');
      return;
    }
    if (cleaned.toLowerCase() !== item.name.toLowerCase() && catList.some((c) => c.name.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Kategori "${cleaned}" sudah digunakan.`, 'error');
      return;
    }
    setEditingCatId(null);
    if (cleaned === item.name) return;

    const next = catList.map((c) => (c.id === item.id ? { ...c, name: cleaned } : c));
    persistTaxonomy(
      next,
      unitList,
      `Mengubah kategori "${item.name}" → "${cleaned}"...`,
      `Kategori "${cleaned}" diperbarui & disinkronkan ke produk`,
      { [item.name]: cleaned }
    );
  };

  const handleMoveCategory = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= catList.length) return;
    const next = [...catList];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    persistTaxonomy(next, unitList, 'Menyimpan urutan kategori...', 'Urutan kategori diperbarui');
  };

  const handleDeleteCategory = (item: CatalogCategoryItem) => {
    if (catList.length <= 1) {
      onNotify('Minimal satu kategori wajib tersedia.', 'error');
      return;
    }
    const count = categoryUsage.get(item.name) || 0;
    if (count > 0) {
      onNotify(`Kategori "${item.name}" sedang dipakai oleh ${count} produk. Ubah kategori produk tersebut terlebih dahulu.`, 'error');
      return;
    }
    const next = catList.filter((c) => c.id !== item.id);
    persistTaxonomy(next, unitList, `Menghapus kategori "${item.name}"...`, `Kategori "${item.name}" dihapus`);
  };

  /* ---------- SATUAN ---------- */

  const handleAddUnit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newUnitName.trim();
    if (!cleaned) return;
    if (unitList.some((u) => u.name.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Satuan "${cleaned}" sudah ada.`, 'error');
      return;
    }
    const next: CatalogUnitItem[] = [
      ...unitList,
      { id: `unit-${Date.now().toString(36)}`, name: cleaned, order: unitList.length + 1 },
    ];
    setNewUnitName('');
    persistTaxonomy(catList, next, `Menambah satuan "${cleaned}"...`, `Satuan "${cleaned}" ditambahkan`);
  };

  const handleSaveUnitEdit = (item: CatalogUnitItem) => {
    const cleaned = editingUnitValue.trim();
    if (!cleaned) {
      onNotify('Nama satuan tidak boleh kosong.', 'error');
      return;
    }
    if (cleaned.toLowerCase() !== item.name.toLowerCase() && unitList.some((u) => u.name.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Satuan "${cleaned}" sudah digunakan.`, 'error');
      return;
    }
    setEditingUnitId(null);
    if (cleaned === item.name) return;

    const next = unitList.map((u) => (u.id === item.id ? { ...u, name: cleaned } : u));
    persistTaxonomy(
      catList,
      next,
      `Mengubah satuan "${item.name}" → "${cleaned}"...`,
      `Satuan "${cleaned}" diperbarui & disinkronkan ke produk`,
      undefined,
      { [item.name]: cleaned }
    );
  };

  const handleMoveUnit = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= unitList.length) return;
    const next = [...unitList];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    persistTaxonomy(catList, next, 'Menyimpan urutan satuan...', 'Urutan satuan diperbarui');
  };

  const handleDeleteUnit = (item: CatalogUnitItem) => {
    if (unitList.length <= 1) {
      onNotify('Minimal satu satuan wajib tersedia.', 'error');
      return;
    }
    const count = unitUsage.get(item.name) || 0;
    if (count > 0) {
      onNotify(`Satuan "${item.name}" sedang dipakai oleh ${count} produk. Ubah satuan produk tersebut terlebih dahulu.`, 'error');
      return;
    }
    const next = unitList.filter((u) => u.id !== item.id);
    persistTaxonomy(catList, next, `Menghapus satuan "${item.name}"...`, `Satuan "${item.name}" dihapus`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Kategori &amp; Satuan Barang</h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Tambah, ubah nama, hapus, dan atur urutan kategori maupun satuan yang muncul sebagai pilihan ganda di formulir barang jualan serta halaman utama.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* KELOLA KATEGORI */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1E2D7D] dark:text-blue-300">
                <Tags className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Kategori Barang</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{catList.length} kategori tersimpan</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Tambah kategori baru (mis. Undangan & Kartu)..."
              className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
            />
            <button
              type="submit"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {catList.map((item, idx) => {
              const count = categoryUsage.get(item.name) || 0;
              const isEditing = editingCatId === item.id;
              return (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold text-slate-500 shrink-0 tabular-nums">
                      {idx + 1}
                    </span>

                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <input
                          type="text"
                          value={editingCatValue}
                          onChange={(e) => setEditingCatValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCategoryEdit(item);
                            }
                            if (e.key === 'Escape') setEditingCatId(null);
                          }}
                          autoFocus
                          className="flex-1 h-9 rounded-lg border border-[#1E2D7D] bg-white dark:bg-slate-950 px-2.5 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryEdit(item)}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-emerald-600 text-white cursor-pointer"
                          title="Simpan"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 cursor-pointer"
                          title="Batal"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {count} produk menggunakan kategori ini
                        </p>
                      </div>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveCategory(idx, -1)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                        title="Naikkan urutan"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === catList.length - 1}
                        onClick={() => handleMoveCategory(idx, 1)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                        title="Turunkan urutan"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(item.id);
                          setEditingCatValue(item.name);
                        }}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        title="Ubah nama kategori"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(item)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                        title="Hapus kategori"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* KELOLA SATUAN */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-[#D91B24] dark:text-rose-400">
                <Scale className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Satuan Barang</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{unitList.length} satuan tersimpan</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleAddUnit} className="flex gap-2">
            <input
              type="text"
              value={newUnitName}
              onChange={(e) => setNewUnitName(e.target.value)}
              placeholder="Tambah satuan baru (mis. rim, box, lusin)..."
              className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 text-sm"
            />
            <button
              type="submit"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#D91B24] px-4 text-xs font-bold text-white hover:bg-[#B5151D] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {unitList.map((item, idx) => {
              const count = unitUsage.get(item.name) || 0;
              const isEditing = editingUnitId === item.id;
              return (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold text-slate-500 shrink-0 tabular-nums">
                      {idx + 1}
                    </span>

                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <input
                          type="text"
                          value={editingUnitValue}
                          onChange={(e) => setEditingUnitValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveUnitEdit(item);
                            }
                            if (e.key === 'Escape') setEditingUnitId(null);
                          }}
                          autoFocus
                          className="flex-1 h-9 rounded-lg border border-[#1E2D7D] bg-white dark:bg-slate-950 px-2.5 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveUnitEdit(item)}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-emerald-600 text-white cursor-pointer"
                          title="Simpan"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingUnitId(null)}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 cursor-pointer"
                          title="Batal"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {count} produk menggunakan satuan ini
                        </p>
                      </div>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveUnit(idx, -1)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                        title="Naikkan urutan"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === unitList.length - 1}
                        onClick={() => handleMoveUnit(idx, 1)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                        title="Turunkan urutan"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUnitId(item.id);
                          setEditingUnitValue(item.name);
                        }}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        title="Ubah nama satuan"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUnit(item)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#D91B24] cursor-pointer"
                        title="Hapus satuan"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
