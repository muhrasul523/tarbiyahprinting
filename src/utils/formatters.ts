import type { OrderStatus, PaymentStatus } from '../types';

export const BRAND_IMAGES = {
  hero: '/src/assets/images/hero_tarbiyah_printing_1796376756046.jpg',
  spanduk: '/src/assets/images/cat_spanduk_banner_1796376756450.jpg',
  souvenir: '/src/assets/images/cat_souvenir_custom_1796376757650.jpg',
  buku: '/src/assets/images/cat_buku_cetak_1796376757174.jpg',
  stiker: '/src/assets/images/cat_stiker_kemasan_1796376758428.jpg',
  og: '/src/assets/images/og_tarbiyah_preview_1796376759258.jpg',
} as const;

export function getProductImage(imageKey?: string): string {
  switch (imageKey) {
    case 'spanduk':
      return BRAND_IMAGES.spanduk;
    case 'souvenir':
      return BRAND_IMAGES.souvenir;
    case 'buku':
      return BRAND_IMAGES.buku;
    case 'stiker':
      return BRAND_IMAGES.stiker;
    default:
      return BRAND_IMAGES.souvenir;
  }
}

/**
 * Normalizes any Indonesian phone number to clean string `628xxxxxxxxxx`
 */
export function normalizeWa(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function formatWaDisplay(wa: string): string {
  const norm = normalizeWa(wa);
  if (!norm) return '-';
  if (norm.startsWith('62') && norm.length >= 11) {
    return `+${norm.slice(0, 2)} ${norm.slice(2, 5)}-${norm.slice(5, 9)}-${norm.slice(9)}`;
  }
  return norm;
}

export function formatRupiah(amount: number): string {
  const num = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatNumber(amount: number): string {
  const num = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  return new Intl.NumberFormat('id-ID').format(num);
}

export function formatDateId(isoString?: string): string {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeId(isoString?: string): string {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatRelativeTime(isoString?: string): string {
  if (!isoString) return '';
  const diffMs = Date.now() - new Date(isoString).getTime();
  if (Number.isNaN(diffMs)) return '';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} jam lalu`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} hari lalu`;
  return formatDateId(isoString);
}

export function extractDriveFolderId(input: string): string {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch && folderMatch[1]) return folderMatch[1];
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1]) return idMatch[1];
  return trimmed;
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildWaMeUrl(waNumber: string, message: string): string {
  const norm = normalizeWa(waNumber);
  return `https://wa.me/${norm}?text=${encodeURIComponent(message)}`;
}

export function getPaymentStatusMeta(status: PaymentStatus) {
  switch (status) {
    case 'LUNAS':
      return {
        label: 'Lunas',
        shortLabel: 'LUNAS',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        bgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
        borderClass: 'border-emerald-200 dark:border-emerald-800/60',
        stampColor: '#059669',
      };
    case 'DP':
      return {
        label: 'DP (Uang Muka)',
        shortLabel: 'DP',
        textClass: 'text-amber-700 dark:text-amber-400',
        bgClass: 'bg-amber-50 dark:bg-amber-950/50',
        borderClass: 'border-amber-200 dark:border-amber-800/60',
        stampColor: '#D97706',
      };
    default:
      return {
        label: 'Belum Bayar',
        shortLabel: 'BELUM BAYAR',
        textClass: 'text-[#D91B24] dark:text-rose-400',
        bgClass: 'bg-rose-50 dark:bg-rose-950/50',
        borderClass: 'border-rose-200 dark:border-rose-800/60',
        stampColor: '#D91B24',
      };
  }
}

export function getOrderStatusMeta(status: OrderStatus) {
  switch (status) {
    case 'BARU':
      return { label: 'Pesanan Baru', textClass: 'text-[#1E2D7D] dark:text-blue-300', bgClass: 'bg-blue-50 dark:bg-blue-950/50' };
    case 'DESAIN':
      return { label: 'Proses Desain', textClass: 'text-indigo-700 dark:text-indigo-300', bgClass: 'bg-indigo-50 dark:bg-indigo-950/50' };
    case 'PRODUKSI':
      return { label: 'Sedang Cetak', textClass: 'text-amber-700 dark:text-amber-300', bgClass: 'bg-amber-50 dark:bg-amber-950/50' };
    case 'SIAP_AMBIL':
      return { label: 'Siap Ambil / Kirim', textClass: 'text-teal-700 dark:text-teal-300', bgClass: 'bg-teal-50 dark:bg-teal-950/50' };
    case 'SELESAI':
      return { label: 'Selesai', textClass: 'text-emerald-700 dark:text-emerald-300', bgClass: 'bg-emerald-50 dark:bg-emerald-950/50' };
    case 'DIBATALKAN':
      return { label: 'Dibatalkan', textClass: 'text-slate-500 dark:text-slate-400', bgClass: 'bg-slate-100 dark:bg-slate-800' };
    default:
      return { label: status, textClass: 'text-slate-600 dark:text-slate-300', bgClass: 'bg-slate-100 dark:bg-slate-800' };
  }
}
