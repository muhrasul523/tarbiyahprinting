import type { Gender, OrderStatus, PaymentStatus } from '../types';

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

/**
 * Sanitizes live input for WA fields: digits only, with optional single '.' exception for Super Admin login.
 */
export function sanitizeWaInput(raw: string, allowSuperDot = false): string {
  const value = String(raw || '');
  if (allowSuperDot && value.trim() === '.') {
    return '.';
  }
  return value.replace(/[^\d]/g, '');
}

/**
 * Strict validation for Indonesian mobile numbers (`628[1-9]xxxxxxx`, total 11-15 digits).
 */
export function validateIndonesianMobile(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Nomor WhatsApp wajib diisi.' };
  }
  const normalized = normalizeWa(trimmed);
  if (!normalized.startsWith('628')) {
    return {
      valid: false,
      normalized,
      error: 'Nomor WhatsApp harus berupa nomor ponsel Indonesia aktif (format 08... atau 628...).',
    };
  }
  if (!/^628[1-9][0-9]{7,12}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Panjang nomor WhatsApp tidak sesuai (harus 10–14 digit, contoh: 081234567890 atau 6281234567890).',
    };
  }
  return { valid: true, normalized };
}

export function formatWaDisplay(wa: string): string {
  const norm = normalizeWa(wa);
  if (!norm) return '-';
  if (norm.startsWith('62') && norm.length >= 11) {
    return `+${norm.slice(0, 2)} ${norm.slice(2, 5)}-${norm.slice(5, 9)}-${norm.slice(9)}`;
  }
  return norm;
}

export function normalizeGender(raw?: string): Gender {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (!s) return '';
  if (
    s === 'l' ||
    s === 'lk' ||
    s === 'laki' ||
    s === 'laki-laki' ||
    s === 'laki laki' ||
    s === 'laki_laki' ||
    s === 'pria' ||
    s === 'bapak' ||
    s === 'ikhwan' ||
    s === 'male' ||
    s === 'm'
  ) {
    return 'LAKI_LAKI';
  }
  if (
    s === 'p' ||
    s === 'pr' ||
    s === 'perempuan' ||
    s === 'wanita' ||
    s === 'ibu' ||
    s === 'akhwat' ||
    s === 'female' ||
    s === 'f'
  ) {
    return 'PEREMPUAN';
  }
  return '';
}

export function formatGenderLabel(gender?: Gender | string): string {
  const norm = normalizeGender(gender);
  if (norm === 'LAKI_LAKI') return 'Laki-laki';
  if (norm === 'PEREMPUAN') return 'Perempuan';
  return 'Belum diisi';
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

/**
 * Normalizes legacy & new order status values cleanly
 */
export function normalizeOrderStatus(raw?: string): OrderStatus {
  const s = String(raw || '')
    .trim()
    .toUpperCase();
  switch (s) {
    case 'BARU':
    case 'MENUNGGU_KONFIRMASI':
      return 'MENUNGGU_KONFIRMASI';
    case 'DESAIN':
    case 'KONFIRMASI_DESAIN':
      return 'KONFIRMASI_DESAIN';
    case 'ANTRIAN_CETAK':
      return 'ANTRIAN_CETAK';
    case 'PRODUKSI':
    case 'SEDANG_PRODUKSI':
      return 'SEDANG_PRODUKSI';
    case 'FINISHING_QC':
      return 'FINISHING_QC';
    case 'SIAP_AMBIL':
    case 'SIAP_DIAMBIL':
      return 'SIAP_DIAMBIL';
    case 'SELESAI':
      return 'SELESAI';
    case 'DIBATALKAN':
      return 'DIBATALKAN';
    default:
      return 'MENUNGGU_KONFIRMASI';
  }
}

export const ORDER_STATUS_PIPELINE: Array<{
  status: OrderStatus;
  label: string;
  shortLabel: string;
  percent: number;
  description: string;
}> = [
  {
    status: 'MENUNGGU_KONFIRMASI',
    label: 'Menunggu Konfirmasi',
    shortLabel: 'Konfirmasi',
    percent: 14,
    description: 'Pesanan masuk dan menunggu pemeriksaan admin.',
  },
  {
    status: 'KONFIRMASI_DESAIN',
    label: 'Konfirmasi Desain (WA)',
    shortLabel: 'Desain WA',
    percent: 28,
    description: 'Pengecekan berkas desain melalui WhatsApp sebelum cetak.',
  },
  {
    status: 'ANTRIAN_CETAK',
    label: 'Antrean Cetak',
    shortLabel: 'Antrean',
    percent: 44,
    description: 'Desain disetujui dan masuk jadwal antrean mesin cetak.',
  },
  {
    status: 'SEDANG_PRODUKSI',
    label: 'Sedang Produksi',
    shortLabel: 'Produksi',
    percent: 64,
    description: 'Pesanan sedang dicetak atau diproses pengerjaannya.',
  },
  {
    status: 'FINISHING_QC',
    label: 'Finishing & Cek Mutu',
    shortLabel: 'Finishing',
    percent: 80,
    description: 'Tahap pemotongan, penjilidan, pengemasan, dan pemeriksaan mutu.',
  },
  {
    status: 'SIAP_DIAMBIL',
    label: 'Siap Diambil / Dikirim',
    shortLabel: 'Siap Ambil',
    percent: 92,
    description: 'Pesanan sudah rapi dan siap diambil di toko atau diantar kurir.',
  },
  {
    status: 'SELESAI',
    label: 'Selesai',
    shortLabel: 'Selesai',
    percent: 100,
    description: 'Pesanan telah diterima pelanggan (dihitung pada total pesanan selesai).',
  },
];

export const ALL_ORDER_STATUSES: OrderStatus[] = [
  ...ORDER_STATUS_PIPELINE.map((s) => s.status),
  'DIBATALKAN',
];

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  const norm = normalizeOrderStatus(current);
  const idx = ORDER_STATUS_PIPELINE.findIndex((s) => s.status === norm);
  if (idx === -1 || idx >= ORDER_STATUS_PIPELINE.length - 1) return null;
  return ORDER_STATUS_PIPELINE[idx + 1].status;
}

export function getOrderProgressPercent(status: OrderStatus): number {
  const norm = normalizeOrderStatus(status);
  if (norm === 'DIBATALKAN') return 0;
  const found = ORDER_STATUS_PIPELINE.find((s) => s.status === norm);
  return found ? found.percent : 14;
}

export function getOrderStatusMeta(status: OrderStatus | string) {
  const norm = normalizeOrderStatus(status);
  switch (norm) {
    case 'MENUNGGU_KONFIRMASI':
      return {
        label: 'Menunggu Konfirmasi',
        shortLabel: 'Menunggu',
        textClass: 'text-[#1E2D7D] dark:text-blue-300',
        bgClass: 'bg-blue-50 dark:bg-blue-950/50',
      };
    case 'KONFIRMASI_DESAIN':
      return {
        label: 'Konfirmasi Desain (WA)',
        shortLabel: 'Desain WA',
        textClass: 'text-indigo-700 dark:text-indigo-300',
        bgClass: 'bg-indigo-50 dark:bg-indigo-950/50',
      };
    case 'ANTRIAN_CETAK':
      return {
        label: 'Antrean Cetak',
        shortLabel: 'Antrean',
        textClass: 'text-sky-700 dark:text-sky-300',
        bgClass: 'bg-sky-50 dark:bg-sky-950/50',
      };
    case 'SEDANG_PRODUKSI':
      return {
        label: 'Sedang Produksi',
        shortLabel: 'Produksi',
        textClass: 'text-amber-700 dark:text-amber-300',
        bgClass: 'bg-amber-50 dark:bg-amber-950/50',
      };
    case 'FINISHING_QC':
      return {
        label: 'Finishing & Cek Mutu',
        shortLabel: 'Finishing',
        textClass: 'text-purple-700 dark:text-purple-300',
        bgClass: 'bg-purple-50 dark:bg-purple-950/50',
      };
    case 'SIAP_DIAMBIL':
      return {
        label: 'Siap Diambil / Dikirim',
        shortLabel: 'Siap Ambil',
        textClass: 'text-teal-700 dark:text-teal-300',
        bgClass: 'bg-teal-50 dark:bg-teal-950/50',
      };
    case 'SELESAI':
      return {
        label: 'Selesai',
        shortLabel: 'Selesai',
        textClass: 'text-emerald-700 dark:text-emerald-300',
        bgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
      };
    case 'DIBATALKAN':
      return {
        label: 'Dibatalkan',
        shortLabel: 'Dibatalkan',
        textClass: 'text-slate-500 dark:text-slate-400',
        bgClass: 'bg-slate-100 dark:bg-slate-800',
      };
  }
}
