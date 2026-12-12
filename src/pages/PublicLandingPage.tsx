import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Monitor,
  Moon,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CatalogCategoryItem,
  Gender,
  Order,
  OrderItem,
  OrderItemAddon,
  Product,
  PublicOrderRecord,
  PublicProfile,
  ThemeMode,
} from '../types';
import { api, getCachedPublicBootstrap, type WaDispatchStatus } from '../services/api';
import {
  BRAND_IMAGES,
  buildWaMeUrl,
  computeOrderItemPricing,
  formatDateId,
  formatDateTimeId,
  formatGenderLabel,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  getOrderProgressPercent,
  getOrderStatusMeta,
  getProductImage,
  ORDER_STATUS_PIPELINE,
  sanitizeWaInput,
  validateIndonesianMobile,
} from '../utils/formatters';
import { BrandLogo } from '../components/common/BrandLogo';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { PercentBar, SkeletonCatalogGrid, TextShimmer, TypingDots } from '../components/common/LoadingEffects';
import { applyBrandToDocument, getCachedBrand } from '../utils/branding';

interface PublicLandingPageProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  containerClass: string;
  onNavigateAdmin: () => void;
}

interface CartRow {
  rowId: string;
  productId: string;
  variantLabel: string;
  sizeSpec: string;
  qty: number;
  unit: string;
  unitPrice: number;
  addons: OrderItemAddon[];
}

const RECENT_LOOKUP_KEY = 'tp_public_recent_lookups_v1';

const DEFAULT_PROFILE: PublicProfile = {
  businessName: 'Tarbiyah Printing',
  tagline: 'Percetakan & Souvenir Custom',
  city: 'Makassar',
  address: 'Jl. Perintis Kemerdekaan No. 88, Tamalanrea, Makassar, Sulawesi Selatan',
  whatsappAdmin: '6281234567890',
  email: 'order@tarbiyahprinting.web.id',
  operationalHours: 'Senin - Sabtu, 08.30 - 17.30 WITA',
  logoDataUrl: '',
};



function readRecentLookups(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_LOOKUP_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecentLookup(value: string): string[] {
  const cleaned = value.trim();
  if (!cleaned) return readRecentLookups();
  const next = [cleaned, ...readRecentLookups().filter((v) => v.toLowerCase() !== cleaned.toLowerCase())].slice(0, 5);
  localStorage.setItem(RECENT_LOOKUP_KEY, JSON.stringify(next));
  return next;
}

export const PublicLandingPage: React.FC<PublicLandingPageProps> = ({
  theme,
  onThemeChange,
  containerClass,
  onNavigateAdmin,
}) => {
  const cached = useMemo(() => getCachedPublicBootstrap(), []);
  const cachedBrand = useMemo(() => getCachedBrand(), []);
  const [products, setProducts] = useState<Product[]>(cached?.products || []);
  const [taxonomyCategories, setTaxonomyCategories] = useState<CatalogCategoryItem[]>(cached?.categories || []);
  const [profile, setProfile] = useState<PublicProfile>(() => {
    const base = cached?.profile || DEFAULT_PROFILE;
    return {
      ...base,
      businessName: base.businessName || cachedBrand.businessName,
      tagline: base.tagline || cachedBrand.tagline,
      city: base.city || cachedBrand.city,
      logoDataUrl: base.logoDataUrl || cachedBrand.logoDataUrl,
    };
  });
  const [loadingCatalog, setLoadingCatalog] = useState(!cached);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [publicToast, setPublicToast] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Katalog filter & pencarian tertunda
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);

  // Cek & Riwayat Pesanan Publik
  const [lookupInput, setLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupPercent, setLookupPercent] = useState(0);
  const [lookupSearched, setLookupSearched] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupResults, setLookupResults] = useState<PublicOrderRecord[]>([]);
  const [recentLookups, setRecentLookups] = useState<string[]>(() => readRecentLookups());

  // Formulir Pemesanan Mandiri
  const [cartRows, setCartRows] = useState<CartRow[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerGender, setCustomerGender] = useState<Gender>('');
  const [customerWa, setCustomerWa] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitPercent, setSubmitPercent] = useState(0);
  const [formError, setFormError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<Order | null>(null);
  const [submittedWaDispatch, setSubmittedWaDispatch] = useState<WaDispatchStatus | null>(null);

  const showToast = (msg: string) => {
    setPublicToast(msg);
    window.setTimeout(() => {
      setPublicToast((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  useEffect(() => {
    let active = true;
    api
      .getPublicBootstrap()
      .then((res) => {
        if (!active) return;
        setProducts(res.products);
        if (res.categories) setTaxonomyCategories(res.categories);
        setProfile(res.profile);
        applyBrandToDocument({
          businessName: res.profile.businessName,
          tagline: res.profile.tagline,
          city: res.profile.city,
          logoDataUrl: res.profile.logoDataUrl,
          previewTitle: res.profile.previewTitle,
          previewDescription: res.profile.previewDescription,
          previewBadgeEnabled: res.profile.previewBadgeEnabled,
          previewBadgeText: res.profile.previewBadgeText,
          previewAspectRatio: res.profile.previewAspectRatio,
          ogPreviewUrl: res.profile.ogPreviewUrl,
        });
        setLoadingCatalog(false);
      })
      .catch(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    if (products.length > 0 && cartRows.length === 0) {
      const first = products[0];
      const firstVar = first.variants[0];
      setCartRows([
        {
          rowId: 'row-initial',
          productId: first.id,
          variantLabel: firstVar?.label || '',
          sizeSpec: firstVar?.label || 'Standar',
          qty: Math.max(1, first.minOrder || 1),
          unit: first.unit,
          unitPrice: firstVar?.price ?? first.basePrice,
          addons: [],
        },
      ]);
    }
  }, [products, cartRows.length]);

  const categories = useMemo(() => {
    const set = new Set<string>(['Semua']);
    const productCatSet = new Set(products.map((p) => p.category).filter(Boolean));
    [...taxonomyCategories]
      .sort((a, b) => a.order - b.order)
      .forEach((c) => {
        if (productCatSet.has(c.name)) {
          set.add(c.name);
        }
      });
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products, taxonomyCategories]);

  const filteredProducts = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'Semua' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.variants.some((v) => v.label.toLowerCase().includes(q))
      );
    });
  }, [products, selectedCategory, deferredQuery]);

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${p.category} · Min. ${p.minOrder} ${p.unit}`,
        meta: formatRupiah(p.basePrice),
      })),
    [products]
  );

  const runOrderLookup = async (rawQuery: string) => {
    const cleaned = rawQuery.trim();
    setLookupError('');
    if (!cleaned) {
      setLookupError('Masukkan nomor WhatsApp atau kode pesanan Anda terlebih dahulu.');
      return;
    }

    setLookupInput(cleaned);
    setLookupLoading(true);
    setLookupPercent(22);
    const timer = window.setInterval(() => {
      setLookupPercent((prev) => (prev < 88 ? prev + 14 : prev));
    }, 180);

    try {
      const found = await api.lookupPublicOrders(cleaned);
      setLookupPercent(100);
      setLookupResults(found);
      setLookupSearched(true);
      if (found.length > 0) {
        setRecentLookups(saveRecentLookup(cleaned));
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Gagal memeriksa riwayat pesanan.');
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => setLookupLoading(false), 180);
    }
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runOrderLookup(lookupInput);
  };

  const handleSelectCatalogProduct = (product: Product, variantIdx = 0) => {
    const chosenVar = product.variants[variantIdx];
    const newRow: CartRow = {
      rowId: `row-${Date.now().toString(36)}`,
      productId: product.id,
      variantLabel: chosenVar?.label || '',
      sizeSpec: chosenVar?.label || 'Standar',
      qty: Math.max(1, product.minOrder || 1),
      unit: product.unit,
      unitPrice: chosenVar?.price ?? product.basePrice,
      addons: [],
    };
    setCartRows((prev) => {
      if (prev.length === 1 && prev[0].rowId === 'row-initial') {
        return [newRow];
      }
      return [...prev, newRow];
    });
    setSubmittedOrder(null);
    showToast(`${product.name} ditambahkan ke formulir pesanan`);
    const el = document.getElementById('pesan-mandiri');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleAddEmptyRow = () => {
    const fallback = products[0];
    if (!fallback) return;
    const firstVar = fallback.variants[0];
    setCartRows((prev) => [
      ...prev,
      {
        rowId: `row-${Date.now().toString(36)}`,
        productId: fallback.id,
        variantLabel: firstVar?.label || '',
        sizeSpec: firstVar?.label || 'Standar',
        qty: Math.max(1, fallback.minOrder || 1),
        unit: fallback.unit,
        unitPrice: firstVar?.price ?? fallback.basePrice,
        addons: [],
      },
    ]);
  };

  const handleRowProductChange = (rowId: string, productId: string) => {
    const prod = productMap.get(productId);
    if (!prod) return;
    const firstVar = prod.variants[0];
    setCartRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              productId: prod.id,
              variantLabel: firstVar?.label || '',
              sizeSpec: firstVar?.label || 'Standar',
              qty: Math.max(1, prod.minOrder || 1),
              unit: prod.unit,
              unitPrice: firstVar?.price ?? prod.basePrice,
              addons: [],
            }
          : row
      )
    );
  };

  const handleRowVariantChange = (rowId: string, variantLabel: string) => {
    setCartRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const prod = productMap.get(row.productId);
        const found = prod?.variants.find((v) => v.label === variantLabel);
        return {
          ...row,
          variantLabel,
          sizeSpec: variantLabel || row.sizeSpec,
          unitPrice: found ? found.price : row.unitPrice,
        };
      })
    );
  };

  const handleToggleRowAddon = (
    rowId: string,
    addon: { id: string; name: string; unit: string; price: number },
    checked: boolean
  ) => {
    setCartRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const nextAddons: OrderItemAddon[] = checked
          ? [
              ...row.addons.filter((a) => a.id !== addon.id),
              {
                id: addon.id,
                name: addon.name,
                unit: addon.unit,
                qty: 1,
                unitPrice: addon.price,
                subtotal: addon.price,
              },
            ]
          : row.addons.filter((a) => a.id !== addon.id);
        return { ...row, addons: nextAddons };
      })
    );
  };

  const handleUpdateRowAddonQty = (rowId: string, addonId: string, rawQty: number) => {
    const qty = Math.max(1, Math.round(rawQty || 1));
    setCartRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        return {
          ...row,
          addons: row.addons.map((a) => (a.id === addonId ? { ...a, qty, subtotal: qty * a.unitPrice } : a)),
        };
      })
    );
  };

  const handleRemoveRow = (rowId: string) => {
    setCartRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  };

  const orderTotals = useMemo(() => {
    const totalQty = cartRows.reduce((sum, r) => sum + Math.max(1, Number(r.qty || 1)), 0);
    const grandTotal = cartRows.reduce((sum, r) => {
      const base = Math.max(1, Number(r.qty || 1)) * Math.max(0, Number(r.unitPrice || 0));
      const addonsTotal = (r.addons || []).reduce((aSum, a) => aSum + Math.max(0, Number(a.subtotal || 0)), 0);
      return sum + base + addonsTotal;
    }, 0);
    return { totalQty, grandTotal };
  }, [cartRows]);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = customerName.trim();
    if (!cleanName) {
      setFormError('Mohon isi nama lengkap atau nama instansi Anda.');
      return;
    }
    if (!customerGender) {
      setFormError('Mohon pilih jenis kelamin pemesan (Laki-laki atau Perempuan).');
      return;
    }
    const waCheck = validateIndonesianMobile(customerWa);
    if (!waCheck.valid) {
      setFormError(waCheck.error || 'Mohon masukkan nomor WhatsApp Indonesia yang aktif (contoh: 081234567890).');
      return;
    }

    const items: OrderItem[] = cartRows.map((row) => {
      const prod = productMap.get(row.productId);
      const qty = Math.max(1, Number(row.qty || 1));
      const unitPrice = Math.max(0, Number(row.unitPrice || 0));
      return computeOrderItemPricing({
        productId: row.productId,
        productName: prod?.name || 'Produk Percetakan Custom',
        sizeSpec: row.sizeSpec.trim() || row.variantLabel || 'Standar',
        qty,
        unit: row.unit || prod?.unit || 'pcs',
        unitPrice,
        addons: row.addons || [],
      });
    });

    setSubmitting(true);
    setSubmitPercent(25);
    const progressTimer = window.setInterval(() => {
      setSubmitPercent((prev) => (prev < 90 ? prev + 13 : prev));
    }, 200);

    try {
      const res = await api.createPublicOrder({
        customerName: cleanName,
        customerGender,
        customerWa: waCheck.normalized,
        customerAddress: customerAddress.trim(),
        items,
        notes: notes.trim(),
      });
      setSubmitPercent(100);
      setSubmittedOrder(res.order);
      setSubmittedWaDispatch(res.waDispatch || null);
      setRecentLookups(saveRecentLookup(res.order.orderCode));
      setCustomerName('');
      setCustomerGender('');
      setCustomerWa('');
      setCustomerAddress('');
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengirim pesanan. Silakan coba kembali.');
    } finally {
      window.clearInterval(progressTimer);
      window.setTimeout(() => setSubmitting(false), 200);
    }
  };

  const cycleTheme = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
    onThemeChange(next);
  };

  const confirmWaMessage = submittedOrder
    ? [
        `Assalamu'alaikum Admin ${profile.businessName},`,
        `Saya baru saja mengirim pesanan mandiri:`,
        `Kode Pesanan: *${submittedOrder.orderCode}*`,
        `Nama: ${submittedOrder.customerName} (${formatGenderLabel(submittedOrder.customerGender)})`,
        `Nomor WA: ${submittedOrder.customerWa}`,
        ``,
        `Rincian Produk:`,
        ...submittedOrder.items.map((it, idx) => {
          const addonText =
            it.addons && it.addons.length > 0
              ? ` [+ ${it.addons.map((a) => `${a.name} ${a.qty} ${a.unit}`).join(', ')}]`
              : '';
          return `${idx + 1}. ${it.productName} (${it.sizeSpec}) — ${it.qty} ${it.unit}${addonText}`;
        }),
        `Perkiraan Total: *${formatRupiah(submittedOrder.grandTotal)}*`,
        submittedOrder.notes ? `Catatan: ${submittedOrder.notes}` : '',
        ``,
        `Berikut saya kirimkan berkas desain langsung melalui chat ini. Mohon konfirmasi pengerjaannya. Terima kasih.`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return (
    <div id="top" className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar 3 Zona: Logo — 4 Tautan Navigasi — 1 Tombol Utama */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className={`mx-auto ${containerClass} flex h-16 items-center justify-between gap-4 sm:gap-8 px-3.5 sm:px-6`}>
          {/* Zona 1: Logo & Nama Usaha */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2.5 text-base sm:text-lg font-extrabold tracking-tight text-[#1E2D7D] dark:text-white whitespace-nowrap shrink-0 cursor-pointer transition-transform active:scale-95"
          >
            <BrandLogo logoDataUrl={profile.logoDataUrl} businessName={profile.businessName} size="sm" />
            <span>{profile.businessName}</span>
          </a>

          {/* Zona 2: 4 Tautan Navigasi Ringkas */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#katalog" className="hover:text-[#1E2D7D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Katalog Harga
            </a>
            <a href="#cek-pesanan" className="hover:text-[#1E2D7D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Cek Pesanan
            </a>
            <a href="#pesan-mandiri" className="hover:text-[#1E2D7D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Pesan Mandiri
            </a>
            <a href="#kontak" className="hover:text-[#1E2D7D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Kontak
            </a>
          </nav>

          {/* Zona 3: 1 Tombol Utama + Menu Ponsel */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="#pesan-mandiri"
              className="hidden sm:inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D91B24] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Pesan Sekarang</span>
              {cartRows.length > 0 && cartRows[0].rowId !== 'row-initial' && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-white/20 px-1 font-mono text-[11px] tabular-nums">
                  {cartRows.length}
                </span>
              )}
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Buka menu navigasi"
              className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Laci Navigasi Ponsel Bergulir Mulus */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            >
              <div className="px-4 py-3.5 space-y-1.5">
                {[
                  { href: '#katalog', label: 'Katalog Patokan Harga' },
                  { href: '#cek-pesanan', label: 'Cek & Riwayat Pesanan' },
                  { href: '#alur-pesan', label: 'Alur Pemesanan' },
                  { href: '#pesan-mandiri', label: 'Formulir Pesan Mandiri' },
                  { href: '#kontak', label: 'Kontak & Alamat' },
                ].map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* BAGIAN UTAMA (HERO) */}
      <section className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900">
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6 py-9 sm:py-14 lg:py-18`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs sm:text-sm font-semibold text-[#D91B24] tracking-wide">
                {profile.tagline} · {profile.city}
              </p>
              <h1 className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.14] [text-wrap:balance]">
                Cetak Cepat &amp; Souvenir Custom untuk Acara, Sekolah, dan Usaha Anda.
              </h1>
              <p className="mt-5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Pilih langsung dari katalog patokan harga transparan kami—mulai dari spanduk, buku agenda, stiker kemasan, hingga mug dan tumbler grafir. Pesan mandiri dan pantau status pengerjaan langsung dari ponsel.
              </p>

              <div className="mt-7 grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-3">
                <a
                  href="#pesan-mandiri"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-6 py-3 text-sm font-bold text-white hover:bg-[#B5151D] transition-colors whitespace-nowrap"
                >
                  <span>Mulai Pesan Mandiri</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#cek-pesanan"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  <ClipboardList className="h-4 w-4 text-[#1E2D7D] dark:text-blue-300" />
                  <span>Cek Pesanan</span>
                </a>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>Estimasi harga otomatis</span>
                <span aria-hidden="true">·</span>
                <span>Nota resmi terbit saat selesai</span>
                <span aria-hidden="true">·</span>
                <span>Pantau status pesanan kapan saja</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-64 sm:h-80 lg:h-full min-h-[300px] w-full overflow-hidden rounded-3xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800">
                <img
                  src={BRAND_IMAGES.hero}
                  alt="Hasil cetak dan souvenir custom Tarbiyah Printing"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-5 sm:p-6">
                  <p className="text-xs font-semibold text-white/95">
                    Hasil Cetak Presisi &amp; Cendera Mata Berkualitas
                  </p>
                  <p className="mt-0.5 text-xs text-white/80">
                    Melayani kebutuhan instansi, yayasan, sekolah, panitia kegiatan, dan UMKM di {profile.city} dan sekitarnya.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Keunggulan Utama */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-8 border-t border-slate-200/80 dark:border-slate-800">
            {[
              { value: '1–5 Hari', label: 'Perkiraan Pengerjaan', detail: 'Menyesuaikan jenis & jumlah cetak' },
              { value: '100% Jelas', label: 'Patokan Harga Awal', detail: 'Terbuka per satuan dan bahan' },
              { value: 'Nota Resmi', label: 'Otomatis Saat Selesai', detail: 'Rincian transaksi & diskon tercatat rapi' },
              { value: profile.city, label: 'Ambil atau Antar', detail: 'Ambil langsung di toko atau kurir' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3.5 sm:p-5 flex flex-col justify-between">
                <p className="text-base sm:text-xl font-extrabold text-[#1E2D7D] dark:text-blue-300 tabular-nums leading-snug">
                  {stat.value}
                </p>
                <div className="mt-1.5">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">{stat.label}</p>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug">{stat.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* KATALOG PATOKAN HARGA */}
      <section id="katalog" className="py-12 sm:py-16">
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6`}>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div>
              <p className="text-xs font-bold text-[#D91B24]">KATALOG &amp; PATOKAN HARGA</p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Produk Percetakan &amp; Souvenir Custom
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                Ketuk salah satu bahan atau tombol <strong>Pilih &amp; Pesan</strong> untuk langsung memasukkannya ke formulir pesanan mandiri.
              </p>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari spanduk, mug, buku..."
                className="w-full h-11 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
              />
            </div>
          </div>

          {/* Filter Kategori */}
          <div className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-2">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#1E2D7D] text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Daftar Produk */}
          {loadingCatalog ? (
            <div className="mt-6">
              <SkeletonCatalogGrid count={4} />
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="mt-8 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Produk tidak ditemukan untuk pencarian &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('Semua');
                }}
                className="mt-3 text-xs font-bold text-[#D91B24] hover:underline cursor-pointer"
              >
                Tampilkan semua produk
              </button>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredProducts.map((product) => (
                <article
                  key={product.id}
                  className="flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors hover:border-[#1E2D7D]/40 dark:hover:border-blue-500/40"
                >
                  <div className="aspect-square w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img
                      src={getProductImage(product.imageKey, product.imageUrl)}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#1E2D7D] dark:text-blue-300">{product.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Min. {formatNumber(product.minOrder)} {product.unit}</span>
                      <span aria-hidden="true">·</span>
                      <span>{product.leadTime}</span>
                    </div>

                    <h3 className="mt-2 text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {product.name}
                    </h3>
                    <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {product.description}
                    </p>

                    <div className="mt-4 space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3.5">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        Patokan Harga ({product.unit})
                      </p>
                      {product.variants.length > 0 ? (
                        product.variants.map((v, idx) => (
                          <button
                            key={v.label}
                            type="button"
                            onClick={() => handleSelectCatalogProduct(product, idx)}
                            className="flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                          >
                            <span className="text-slate-700 dark:text-slate-300 leading-snug">{v.label}</span>
                            <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums shrink-0">
                              {formatRupiah(v.price)}
                            </span>
                          </button>
                        ))
                      ) : (
                        <div className="flex items-center justify-between px-2.5 py-1.5 text-xs">
                          <span className="text-slate-600 dark:text-slate-300">Harga Dasar</span>
                          <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                            {formatRupiah(product.basePrice)} / {product.unit}
                          </span>
                        </div>
                      )}

                      {product.addons && product.addons.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            Tambahan / Add-On Tersedia:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {product.addons.map((addon) => (
                              <span
                                key={addon.id}
                                className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums"
                              >
                                + {addon.name}: {formatRupiah(addon.price)}/{addon.unit}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Mulai dari</p>
                        <p className="font-mono text-base font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
                          {formatRupiah(product.basePrice)}
                          <span className="text-xs font-normal text-slate-500">/{product.unit}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectCatalogProduct(product, 0)}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1E2D7D] px-4 py-2 text-xs font-bold text-white hover:bg-[#15205B] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        <span>Pilih &amp; Pesan</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* CEK & RIWAYAT PESANAN PUBLIK */}
      <section
        id="cek-pesanan"
        className="border-y border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 sm:py-16"
      >
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-bold text-[#D91B24]">CEK &amp; RIWAYAT PESANAN</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Pantau Perkembangan Pesanan Anda di Sini
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Masukkan <strong>Nomor WhatsApp</strong> yang Anda gunakan saat memesan atau ketik <strong>Kode Pesanan</strong> (format <span className="font-mono text-xs">TP-...</span>) untuk melihat riwayat pesanan, tahap pengerjaan, serta rincian pembayaran.
              </p>

              <form onSubmit={handleLookupSubmit} className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={lookupInput}
                      onChange={(e) => setLookupInput(e.target.value)}
                      placeholder="Nomor WhatsApp atau Kode Pesanan..."
                      className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={lookupLoading}
                    className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1E2D7D] px-6 py-3 text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-65 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {lookupLoading ? (
                      <>
                        <TypingDots dotClassName="bg-white" />
                        <TextShimmer light>Mencari</TextShimmer>
                      </>
                    ) : (
                      <span>Periksa Pesanan</span>
                    )}
                  </button>
                </div>

                {lookupLoading && (
                  <PercentBar percent={lookupPercent} label="Mencari catatan pesanan Anda..." compact />
                )}

                {lookupError && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-4 py-2.5 text-xs font-semibold text-[#D91B24] dark:text-rose-300">
                    {lookupError}
                  </div>
                )}
              </form>

              {recentLookups.length > 0 && (
                <div className="pt-1 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Pencarian &amp; pesanan terakhir di perangkat ini:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {recentLookups.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => void runOrderLookup(item)}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 font-mono text-xs font-semibold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              <AnimatePresence mode="wait">
                {lookupLoading ? (
                  <motion.div
                    key="lookup-loading"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.22 }}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <TypingDots className="text-[#1E2D7D] dark:text-blue-400" />
                      <TextShimmer>Mengambil rincian riwayat pesanan...</TextShimmer>
                    </div>
                    <PercentBar percent={lookupPercent} />
                  </motion.div>
                ) : lookupSearched && lookupResults.length === 0 ? (
                  <motion.div
                    key="lookup-empty"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.22 }}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-8 text-center space-y-2"
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Pesanan belum ditemukan untuk &ldquo;{lookupInput}&rdquo;
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Pastikan nomor WhatsApp atau kode pesanan sudah sesuai. Jika masih terkendala, silakan hubungi admin melalui WhatsApp.
                    </p>
                  </motion.div>
                ) : lookupResults.length > 0 ? (
                  <motion.div
                    key="lookup-results"
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -14 }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      Ditemukan {lookupResults.length} riwayat pesanan
                    </p>
                    {lookupResults.map((ord) => {
                      const stMeta = getOrderStatusMeta(ord.orderStatus);
                      const pct = getOrderProgressPercent(ord.orderStatus);
                      return (
                        <div
                          key={ord.orderCode}
                          className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-5 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-mono text-xs font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                {ord.orderCode}
                              </p>
                              <h3 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
                                {ord.customerName}
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Dipesan pada {formatDateId(ord.createdAt)}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`rounded-xl px-3 py-1 text-xs font-bold ${stMeta.bgClass} ${stMeta.textClass}`}>
                                {stMeta.label}
                              </span>
                            </div>
                          </div>

                          {/* Tahap Pengerjaan 2 Tahap */}
                          {ord.orderStatus !== 'DIBATALKAN' && (
                            <div className="space-y-2.5 rounded-2xl bg-white dark:bg-slate-900 p-3.5 border border-slate-200/70 dark:border-slate-800">
                              <PercentBar
                                percent={pct}
                                label={`Status Pesanan: ${stMeta.label}`}
                                tone={ord.orderStatus === 'SELESAI' ? 'emerald' : 'brand'}
                                compact
                              />
                              <div className="grid grid-cols-2 gap-2 pt-1 text-center text-[11px] font-semibold">
                                {ORDER_STATUS_PIPELINE.map((step) => {
                                  const reached = pct >= step.percent;
                                  return (
                                    <span
                                      key={step.status}
                                      className={`truncate ${
                                        reached
                                          ? 'text-[#1E2D7D] dark:text-blue-300 font-bold'
                                          : 'text-slate-400 dark:text-slate-600'
                                      }`}
                                      title={step.label}
                                    >
                                      {step.shortLabel}
                                    </span>
                                  );
                                })}
                              </div>
                              {ord.statusNote && (
                                <p className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                                  <strong>Catatan Terkini:</strong> {ord.statusNote}
                                </p>
                              )}
                              {ord.statusHistory && ord.statusHistory.length > 0 && (
                                <details className="text-[11px] text-slate-500 dark:text-slate-400">
                                  <summary className="cursor-pointer font-semibold text-[#1E2D7D] dark:text-blue-300 hover:underline">
                                    Lihat riwayat status ({ord.statusHistory.length})
                                  </summary>
                                  <ol className="mt-2 space-y-1.5 border-l-2 border-slate-200 dark:border-slate-700 pl-3">
                                    {[...ord.statusHistory].reverse().map((entry, hIdx) => (
                                      <li key={hIdx} className="leading-snug">
                                        <span className="font-bold text-slate-800 dark:text-slate-200">
                                          {getOrderStatusMeta(entry.status).label}
                                        </span>{' '}
                                        <span className="text-slate-400">· {formatDateTimeId(entry.at)}</span>
                                        {entry.note && <p className="text-slate-500 dark:text-slate-400">{entry.note}</p>}
                                      </li>
                                    ))}
                                  </ol>
                                </details>
                              )}
                            </div>
                          )}

                          {/* Daftar Produk */}
                          <div className="space-y-1.5 border-t border-slate-200/80 dark:border-slate-800 pt-3">
                            {ord.items.map((it, idx) => (
                              <div key={idx} className="flex items-start justify-between gap-3 text-xs">
                                <div className="min-w-0 space-y-0.5">
                                  <p className="font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                                    {it.productName}
                                  </p>
                                  <p className="text-slate-500 dark:text-slate-400 leading-snug">
                                    {it.sizeSpec} · {formatNumber(it.qty)} {it.unit}
                                  </p>
                                  {it.addons && it.addons.length > 0 && (
                                    <div className="space-y-0.5 text-[11px] font-semibold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                      {it.addons.map((addon) => (
                                        <p key={addon.id}>
                                          + {addon.name} ({formatNumber(addon.qty)} {addon.unit} × {formatRupiah(addon.unitPrice)})
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                                  {formatRupiah(it.subtotal)}
                                </span>
                              </div>
                            ))}
                          </div>

                          {/* Ringkasan Biaya */}
                          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white dark:bg-slate-900 p-3.5 border border-slate-200/70 dark:border-slate-800 text-xs">
                            <div>
                              <p className="text-slate-500 dark:text-slate-400">Total Jumlah</p>
                              <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                {formatNumber(ord.totalQty)} item
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-slate-500 dark:text-slate-400">
                                {ord.orderStatus === 'SELESAI' ? 'Total Pembayaran (Selesai)' : 'Estimasi Total'}
                              </p>
                              <p className="mt-0.5 font-mono font-extrabold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                                {formatRupiah(ord.grandTotal)}
                              </p>
                            </div>
                          </div>

                          {/* Riwayat Nota */}
                          {ord.invoices.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                <ReceiptText className="h-3.5 w-3.5" />
                                Nota Resmi ({ord.invoices.length})
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {ord.invoices.map((inv) => (
                                  <div
                                    key={inv.invoiceNumber}
                                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px]"
                                  >
                                    <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300">
                                      {inv.invoiceNumber}
                                    </span>
                                    <span className="mx-1.5 text-slate-300 dark:text-slate-700">|</span>
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                      Nota Resmi · V{inv.version}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/70 dark:border-slate-800 pt-3">
                            <a
                              href={buildWaMeUrl(
                                profile.whatsappAdmin,
                                `Assalamu'alaikum Admin ${profile.businessName}, saya ingin menanyakan perkembangan pesanan dengan kode *${ord.orderCode}* atas nama ${ord.customerName}. Terima kasih.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>Tanya Admin via WhatsApp</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </motion.div>
                ) : (
                  <motion.div
                    key="lookup-idle"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 p-7 sm:p-8 space-y-3"
                  >
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      Riwayat Pesanan &amp; Status Cetak Langsung Muncul di Sini
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Anda dapat mengecek pesanan kapan saja tanpa perlu masuk akun—cukup ketik nomor WhatsApp pemesan atau kode pesanan yang tertera pada nota Anda.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* ALUR PEMESANAN */}
      <section id="alur-pesan" className="py-12 sm:py-16">
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6`}>
          <p className="text-xs font-bold text-[#D91B24]">CARA PEMESANAN MUDAH</p>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Alur Pemesanan di {profile.businessName}
          </h2>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01',
                title: 'Pilih Produk & Bahan',
                desc: 'Tentukan jenis cetak atau cendera mata beserta ukuran, bahan, dan jumlah pesanan sesuai patokan harga.',
              },
              {
                num: '02',
                title: 'Isi Formulir & Kirim Desain via WA',
                desc: 'Masukkan nama, jenis kelamin, dan nomor WhatsApp aktif Anda, lalu kirim berkas desain langsung lewat chat WhatsApp admin.',
              },
              {
                num: '03',
                title: 'Proses Pengerjaan',
                desc: 'Pesanan Anda masuk status Progres dan langsung dikerjakan oleh tim sesuai spesifikasi serta tenggat waktu.',
              },
              {
                num: '04',
                title: 'Selesai & Terbit Nota',
                desc: 'Setelah pengerjaan selesai, nota resmi diterbitkan untuk diunduh dan pesanan siap diambil di toko atau diantar kurir.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
              >
                <span className="font-mono text-sm font-extrabold text-[#D91B24] tabular-nums">{step.num}.</span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{step.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FORMULIR PEMESANAN MANDIRI */}
      <section
        id="pesan-mandiri"
        className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 sm:py-16"
      >
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-bold text-[#D91B24]">PESAN MANDIRI</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Kirim Pesanan Langsung ke Antrean Cetak
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Pesanan Anda otomatis tercatat pada daftar pesanan {profile.businessName} lengkap dengan perkiraan biaya dan kode pesanan resmi yang bisa langsung dipantau.
              </p>

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-5 space-y-3">
                <p className="text-xs font-bold text-[#1E2D7D] dark:text-blue-300">Ringkasan Perkiraan Pesanan</p>
                <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
                  <span>Jumlah Jenis Produk</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {cartRows.length} jenis
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
                  <span>Total Jumlah</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {formatNumber(orderTotals.totalQty)} buah
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200/80 dark:border-slate-800 pt-3">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">Perkiraan Total</span>
                  <span className="font-mono text-xl font-extrabold text-[#D91B24] dark:text-rose-400 tabular-nums">
                    {formatRupiah(orderTotals.grandTotal)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  * Harga akhir akan dikonfirmasi admin bila ada penyesuaian ukuran khusus atau biaya antar.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7">
              <AnimatePresence mode="wait">
                {submittedOrder ? (
                  <motion.div
                    key="order-success"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -18 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="rounded-3xl border border-emerald-200 dark:border-emerald-800/60 bg-slate-50 dark:bg-slate-950/60 p-6 sm:p-8 space-y-5"
                  >
                    <div className="flex items-start gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <div>
                        <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                          Pesanan Mandiri Berhasil Diterima
                        </h3>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                          Pesanan Anda sudah masuk ke antrean admin {profile.businessName}. Simpan kode pesanan di bawah ini untuk memantau statusnya.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Kode Pesanan</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                            {submittedOrder.orderCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(submittedOrder.orderCode).catch(() => {});
                              setCopiedCode(true);
                              showToast(`Kode ${submittedOrder.orderCode} disalin`);
                              window.setTimeout(() => setCopiedCode(false), 2000);
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            {copiedCode ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            <span>{copiedCode ? 'Disalin' : 'Salin'}</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Pemesan</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {submittedOrder.customerName} ({formatGenderLabel(submittedOrder.customerGender)})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Nomor WhatsApp</span>
                        <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {formatWaDisplay(submittedOrder.customerWa)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Perkiraan Total</span>
                        <span className="font-mono font-bold text-[#D91B24] dark:text-rose-400 tabular-nums">
                          {formatRupiah(submittedOrder.grandTotal)}
                        </span>
                      </div>
                    </div>

                    {submittedWaDispatch && (submittedWaDispatch.customerSent || submittedWaDispatch.adminSent) ? (
                      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
                        Pemberitahuan pesanan telah dikirim otomatis melalui WhatsApp. Silakan tekan tombol hijau di bawah untuk mengirimkan berkas desain Anda ke admin.
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 text-xs text-[#1E2D7D] dark:text-blue-200">
                        Langkah berikutnya: ketuk tombol <strong>Kirim Rincian &amp; Berkas Desain via WhatsApp</strong> di bawah agar pesanan cepat dikonfirmasi admin beserta berkas desain Anda.
                      </div>
                    )}

                    <div className="flex flex-wrap gap-3">
                      <a
                        href={buildWaMeUrl(profile.whatsappAdmin, confirmWaMessage)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 transition-colors"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>Kirim Rincian &amp; Berkas Desain via WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          const code = submittedOrder.orderCode;
                          setSubmittedOrder(null);
                          void runOrderLookup(code);
                          document.getElementById('cek-pesanan')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#1E2D7D] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#15205B] transition-colors cursor-pointer"
                      >
                        Lihat di Riwayat Pesanan
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubmittedOrder(null)}
                        className="inline-flex min-h-[46px] items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        Buat Pesanan Lain
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="order-form"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.24 }}
                    onSubmit={handleSubmitOrder}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 sm:p-7 space-y-6"
                  >
                    {/* Daftar Item Pesanan */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          1. Rincian Produk yang Dipesan
                        </h3>
                        <button
                          type="button"
                          onClick={handleAddEmptyRow}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-[#1E2D7D] dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Tambah Produk
                        </button>
                      </div>

                      <div className="space-y-4">
                        {cartRows.map((row, idx) => {
                          const selectedProd = productMap.get(row.productId);
                          return (
                            <div
                              key={row.rowId}
                              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                  Barang #{idx + 1}
                                </span>
                                {cartRows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveRow(row.rowId)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Hapus
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                    Pilih Produk
                                  </label>
                                  <SearchableSelect
                                    options={productOptions}
                                    value={row.productId}
                                    onChange={(val) => handleRowProductChange(row.rowId, val)}
                                    placeholder="Cari produk cetak / souvenir..."
                                  />
                                </div>

                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                    Ukuran / Varian (Jika Ada)
                                  </label>
                                  {selectedProd && selectedProd.variants.length > 0 ? (
                                    <select
                                      value={row.variantLabel}
                                      onChange={(e) => handleRowVariantChange(row.rowId, e.target.value)}
                                      className="w-full h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                                    >
                                      {selectedProd.variants.map((v) => (
                                        <option key={v.label} value={v.label}>
                                          {v.label} — {formatRupiah(v.price)}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      value={row.sizeSpec}
                                      onChange={(e) =>
                                        setCartRows((prev) =>
                                          prev.map((r) => (r.rowId === row.rowId ? { ...r, sizeSpec: e.target.value } : r))
                                        )
                                      }
                                      placeholder="Ukuran / spesifikasi (opsional)"
                                      className="w-full h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                                    />
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                                <div className="sm:col-span-6">
                                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                    Ukuran / Keterangan Tambahan (Jika Ada)
                                  </label>
                                  <input
                                    type="text"
                                    value={row.sizeSpec}
                                    onChange={(e) =>
                                      setCartRows((prev) =>
                                        prev.map((r) => (r.rowId === row.rowId ? { ...r, sizeSpec: e.target.value } : r))
                                      )
                                    }
                                    placeholder="Mis. 3x1 meter / Warna Biru Tua"
                                    className="w-full h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                                  />
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-6 sm:col-span-6 gap-3 items-end">
                                  <div className="sm:col-span-3">
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                      Jumlah ({row.unit})
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={row.qty}
                                      onChange={(e) =>
                                        setCartRows((prev) =>
                                          prev.map((r) =>
                                            r.rowId === row.rowId ? { ...r, qty: Math.max(1, Number(e.target.value || 1)) } : r
                                          )
                                        )
                                      }
                                      className="w-full h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                                    />
                                  </div>

                                  <div className="sm:col-span-3 text-right">
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Estimasi Harga</p>
                                    <p className="font-mono text-sm font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums py-2.5">
                                      {formatRupiah(
                                        row.qty * row.unitPrice +
                                          (row.addons || []).reduce((s, a) => s + a.subtotal, 0)
                                      )}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              {selectedProd && selectedProd.addons && selectedProd.addons.length > 0 && (
                                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                    Tambahan / Add-On Opsional (Sesuai Kebutuhan)
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {selectedProd.addons.map((addon) => {
                                      const activeAddon = (row.addons || []).find((a) => a.id === addon.id);
                                      return (
                                        <div
                                          key={addon.id}
                                          className={`rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                                            activeAddon
                                              ? 'border-[#1E2D7D] bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-500/60'
                                              : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40'
                                          }`}
                                        >
                                          <label className="flex items-start justify-between gap-2 cursor-pointer">
                                            <span className="flex items-start gap-2 min-w-0">
                                              <input
                                                type="checkbox"
                                                checked={Boolean(activeAddon)}
                                                onChange={(e) =>
                                                  handleToggleRowAddon(row.rowId, addon, e.target.checked)
                                                }
                                                className="mt-0.5 h-4 w-4 rounded accent-[#1E2D7D] shrink-0"
                                              />
                                              <span className="font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                                                {addon.name}
                                              </span>
                                            </span>
                                            <span className="font-mono font-bold text-[#1E2D7D] dark:text-blue-300 tabular-nums shrink-0">
                                              {formatRupiah(addon.price)}/{addon.unit}
                                            </span>
                                          </label>

                                          {activeAddon && (
                                            <div className="mt-2 flex items-center justify-between gap-2 pl-6">
                                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                Jumlah ({addon.unit})
                                              </span>
                                              <input
                                                type="number"
                                                min={1}
                                                value={activeAddon.qty}
                                                onChange={(e) =>
                                                  handleUpdateRowAddonQty(
                                                    row.rowId,
                                                    addon.id,
                                                    Number(e.target.value || 1)
                                                  )
                                                }
                                                className="w-20 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-right font-mono text-xs font-bold tabular-nums"
                                              />
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Identitas Pemesan */}
                    <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-6">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        2. Identitas &amp; Kontak Pemesan
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Nama Lengkap / Instansi <span className="text-[#D91B24]">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder="Contoh: Ahmad / SDIT Al-Bina"
                            className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Jenis Kelamin <span className="text-[#D91B24]">*</span>
                          </label>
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
                                onClick={() => setCustomerGender(opt.value)}
                                className={`h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                                  customerGender === opt.value
                                    ? 'border-[#1E2D7D] bg-[#1E2D7D] text-white'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Nomor WhatsApp Aktif <span className="text-[#D91B24]">*</span>
                          </label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            required
                            value={customerWa}
                            onChange={(e) => setCustomerWa(sanitizeWaInput(e.target.value, false))}
                            placeholder="081234567890 atau 6281234567890"
                            className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                          />
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Hanya angka nomor ponsel Indonesia (otomatis disimpan berformat 628...).
                          </p>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Alamat / Lokasi Pengiriman
                          </label>
                          <input
                            type="text"
                            value={customerAddress}
                            onChange={(e) => setCustomerAddress(e.target.value)}
                            placeholder="Kecamatan / alamat di Makassar atau luar kota"
                            className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                          />
                        </div>
                      </div>

                      <div className="flex items-start gap-3 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/25 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
                        <MessageCircle className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                        <p className="leading-relaxed">
                          <strong>Pengiriman Berkas Desain:</strong> Tidak perlu mengunggah berkas di sini. Setelah menekan <em>Kirim Pesanan</em>, Anda dapat langsung mengirimkan berkas desain (PDF, CDR, AI, JPG, PNG) lewat chat WhatsApp admin.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Catatan Tambahan &amp; Tanggal Dibutuhkan
                        </label>
                        <textarea
                          rows={3}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Tuliskan warna, penyelesaian akhir, tenggat acara, atau permintaan bantu desain..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E2D7D]/30"
                        />
                      </div>
                    </div>

                    {formError && (
                      <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-4 py-3 text-xs font-semibold text-[#D91B24] dark:text-rose-300">
                        {formError}
                      </div>
                    )}

                    {submitting && (
                      <PercentBar percent={submitPercent} label="Mengirim pesanan Anda ke antrean..." compact />
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-6 py-3 text-sm font-bold text-white hover:bg-[#B5151D] disabled:opacity-65 transition-colors cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <TypingDots dotClassName="bg-white" />
                          <TextShimmer light>Mengirim Pesanan...</TextShimmer>
                        </>
                      ) : (
                        <>
                          <span>Kirim Pesanan Sekarang</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* KONTAK & ALAMAT */}
      <section id="kontak" className="border-t border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 py-12 sm:py-16">
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs font-bold text-[#D91B24]">KONTAK &amp; ALAMAT</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Konsultasi Cepat Lewat WhatsApp atau Kunjungi Toko Kami
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="h-5 w-5 text-[#D91B24] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">Alamat Percetakan</p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">{profile.address}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-[#1E2D7D] dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">Jam Layanan</p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">{profile.operationalHours}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MessageCircle className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">WhatsApp Admin</p>
                    <p className="mt-0.5 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {formatWaDisplay(profile.whatsappAdmin)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="h-5 w-5 text-[#1E2D7D] dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">Surel Pemesanan</p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">{profile.email}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-3 rounded-3xl bg-[#1E2D7D] p-6 sm:p-8 text-white">
              <h3 className="text-xl font-extrabold">Butuh Penawaran Paket Jumlah Besar?</h3>
              <p className="text-sm text-blue-100 leading-relaxed">
                Khusus pengadaan seminar, sekolah, pesantren, instansi, atau cendera mata perusahaan, hubungi admin kami untuk penawaran harga grosir terbaik.
              </p>
              <a
                href={buildWaMeUrl(
                  profile.whatsappAdmin,
                  `Assalamu'alaikum Admin ${profile.businessName}, saya ingin konsultasi pesanan percetakan dan cendera mata.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#D91B24] px-5 py-3 text-sm font-bold text-white hover:bg-[#B5151D] transition-colors"
              >
                <span>Hubungi WhatsApp Sekarang</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* BAGIAN BAWAH (FOOTER) */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-7">
        <div className={`mx-auto ${containerClass} px-3.5 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4`}>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 hover:text-[#1E2D7D] dark:hover:text-white transition-colors"
          >
            <BrandLogo logoDataUrl={profile.logoDataUrl} businessName={profile.businessName} size="sm" />
            <span>© {new Date().getFullYear()} {profile.businessName} · {profile.tagline}</span>
          </a>

          <div className="flex flex-wrap items-center gap-2.5">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={cycleTheme}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Moon className="h-3.5 w-3.5" />
              ) : theme === 'light' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Monitor className="h-3.5 w-3.5" />
              )}
              <span>{theme === 'dark' ? 'Gelap' : theme === 'light' ? 'Terang' : 'Otomatis'}</span>
            </button>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#1E2D7D] dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Portal Admin</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Notifikasi Singkat Halaman Publik */}
      <AnimatePresence>
        {publicToast && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.2 }}
            role="status"
            className="fixed bottom-5 right-4 sm:right-6 z-50 max-w-xs rounded-2xl bg-[#1E2D7D] px-4 py-3 text-xs font-bold text-white shadow-xl"
          >
            {publicToast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
