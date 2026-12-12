import type {
  ActivityHistoryRecord,
  AdminBootstrapData,
  AdminUser,
  AppNotification,
  AppSettings,
  AuthSession,
  BackupStatusResponse,
  BroadcastJob,
  BroadcastLog,
  BroadcastQueueItem,
  CatalogCategoryItem,
  CatalogUnitItem,
  Customer,
  DiscountType,
  ExpenseCategoryItem,
  ExpenseRecord,
  Gender,
  Invoice,
  Lead,
  LiveChatMessage,
  LiveChatMeta,
  LiveChatStatus,
  LoginCheckResult,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
  PublicBootstrapData,
  PublicOrderRecord,
  WapiDeviceStatusResponse,
  WapiValidationItem,
} from '../types';
import {
  computeOrderPricing,
  extractDriveFolderId,
  formatGenderLabel,
  getOrderStatusMeta,
  normalizeGender,
  normalizeOrderStatus,
  normalizeWa,
  validateIndonesianMobile,
} from '../utils/formatters';

const STORAGE_KEYS = {
  GAS_URL: 'tp_gas_webapp_url',
  SESSION: 'tp_auth_session_v1',
  PUBLIC_CACHE: 'tp_cache_public_v2',
  ADMIN_CACHE: 'tp_cache_admin_v2',
  LOCAL_DB: 'tp_local_db_v3',
  LOCAL_SUPER_CODE: 'tp_local_super_code_v2',
} as const;

export const DEFAULT_CATEGORIES: CatalogCategoryItem[] = [
  { id: 'cat-spanduk', name: 'Spanduk & Banner', order: 1 },
  { id: 'cat-souvenir', name: 'Souvenir Custom', order: 2 },
  { id: 'cat-buku', name: 'Buku & Percetakan', order: 3 },
  { id: 'cat-stiker', name: 'Stiker & Kemasan', order: 4 },
];

export const DEFAULT_UNITS: CatalogUnitItem[] = [
  { id: 'unit-pcs', name: 'pcs', order: 1 },
  { id: 'unit-m2', name: 'm²', order: 2 },
  { id: 'unit-set', name: 'set', order: 3 },
  { id: 'unit-lembar', name: 'lembar', order: 4 },
  { id: 'unit-a3', name: 'lembar A3+', order: 5 },
  { id: 'unit-eks', name: 'eks', order: 6 },
  { id: 'unit-paket', name: 'paket', order: 7 },
];

export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategoryItem[] = [
  { id: 'expcat-bahan', name: 'Bahan Baku & Kertas', order: 1 },
  { id: 'expcat-tinta', name: 'Tinta & Toner', order: 2 },
  { id: 'expcat-operasional', name: 'Operasional & Listrik', order: 3 },
  { id: 'expcat-gaji', name: 'Gaji & Komisi', order: 4 },
  { id: 'expcat-mesin', name: 'Perawatan Mesin', order: 5 },
  { id: 'expcat-transport', name: 'Transportasi & Ongkir', order: 6 },
  { id: 'expcat-lain', name: 'Lain-lain', order: 7 },
];

export const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbw0_TJTboQaRvEwR4hkYYZ0C9Azh95Ry5c3Yphmmz2H4ChFBQjJ-k4ubYaQAPPpKGiEkw/exec';

export const DEFAULT_LOCAL_SUPER_CODE = '.';

export const DEFAULT_SEEDED_ACCOUNTS = {
  superAdminCode: '.',
  ownerWa: '6281355442211',
  adminWaList: ['6285244118899', '6282199337744'],
} as const;

interface StoredPasswordCredential {
  hash: string;
  salt: string;
}

interface LocalDatabase {
  products: Product[];
  categories: CatalogCategoryItem[];
  units: CatalogUnitItem[];
  orders: Order[];
  invoices: Invoice[];
  admins: AdminUser[];
  adminPasswords: Record<string, StoredPasswordCredential>;
  customers: Customer[];
  leads: Lead[];
  broadcastLogs: BroadcastLog[];
  broadcastJobs: BroadcastJob[];
  broadcastQueue: BroadcastQueueItem[];
  expenses: ExpenseRecord[];
  expenseCategories: ExpenseCategoryItem[];
  activityHistory: ActivityHistoryRecord[];
  notifications: AppNotification[];
  liveChats: LiveChatMessage[];
  liveChatMeta: LiveChatMeta[];
  settings: AppSettings;
}

export interface WaDispatchStatus {
  customerSent: boolean;
  adminSent: boolean;
  reason?: string;
}

export interface BulkSaveLeadsResult {
  added: Lead[];
  skipped: number;
  skippedDuplicate: number;
  skippedExistingCustomer: number;
  skippedInvalid: number;
}

export function getGasUrl(): string {
  const fromStorage = localStorage.getItem(STORAGE_KEYS.GAS_URL);
  if (fromStorage !== null) {
    const trimmed = fromStorage.trim();
    if (trimmed === '__LOCAL__') return '';
    if (trimmed) return trimmed;
  }
  const fromEnv = (import.meta.env.VITE_GAS_WEBAPP_URL as string | undefined)?.trim();
  return fromEnv || DEFAULT_GAS_WEBAPP_URL;
}

export function setGasUrl(url: string): void {
  const cleaned = url.trim();
  if (cleaned) {
    localStorage.setItem(STORAGE_KEYS.GAS_URL, cleaned);
  } else {
    localStorage.setItem(STORAGE_KEYS.GAS_URL, '__LOCAL__');
  }
}

export function resetGasUrlToDefault(): void {
  localStorage.removeItem(STORAGE_KEYS.GAS_URL);
}

export function isGasConnected(): boolean {
  const url = getGasUrl();
  return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(url);
}

export function getSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token || !parsed?.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession | null): void {
  if (!session) {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
  } else {
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));
  }
}

export function getCachedPublicBootstrap(): PublicBootstrapData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PUBLIC_CACHE);
    return raw ? (JSON.parse(raw) as PublicBootstrapData) : null;
  } catch {
    return null;
  }
}

export function getCachedAdminBootstrap(): AdminBootstrapData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ADMIN_CACHE);
    return raw ? (JSON.parse(raw) as AdminBootstrapData) : null;
  } catch {
    return null;
  }
}

export function saveCachedAdminBootstrap(data: AdminBootstrapData): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ADMIN_CACHE, JSON.stringify(data));
  } catch {
    // Abaikan jika penyimpanan browser penuh
  }
}

/* ============================================================================
 * HASH KATA SANDI LOKAL (SHA-256 BERGARAM 64 PUTARAN)
 * ============================================================================ */

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministik jika dijalankan di konteks non-HTTPS lokal
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function hashLocalPassword(password: string, salt: string): Promise<string> {
  let acc = `${salt}::${password}::TP_AUTH_V2`;
  for (let i = 0; i < 64; i++) {
    acc = await sha256Hex(`${acc}:${i}:${salt}`);
  }
  return acc;
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/* ============================================================================
 * DATA AWAL & CADANGAN LOKAL (SAAT OFFLINE / PROSES DEPLOY AWAL)
 * ============================================================================ */

function buildInitialLocalDb(): LocalDatabase {
  const now = new Date();
  const h = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3600000).toISOString();

  const products: Product[] = [
    {
      id: 'PRD-001',
      code: 'SPK-FLX',
      name: 'Spanduk & Baliho Flexi Outdoor',
      category: 'Spanduk & Banner',
      unit: 'm²',
      basePrice: 25000,
      variants: [
        { label: 'Flexi China 280gr (Standar)', price: 25000 },
        { label: 'Flexi Korea 340gr (Tebal)', price: 38000 },
        { label: 'Flexi Korcin 440gr (Premium)', price: 52000 },
      ],
      addons: [
        { id: 'ADD-CINCIN', name: 'Cincin / Mata Ayam', unit: 'pcs', price: 1000 },
        { id: 'ADD-SELONGSONG', name: 'Selongsong Bambu', unit: 'sisi', price: 5000 },
      ],
      minOrder: 1,
      leadTime: '1 Hari Kerja',
      description: 'Cetak spanduk luar ruangan beresolusi tinggi, warna tajam, dengan opsi tambahan cincin/mata ayam dan selongsong.',
      imageKey: 'spanduk',
      isActive: true,
      sortOrder: 1,
      updatedAt: h(72),
    },
    {
      id: 'PRD-002',
      code: 'BNR-XST',
      name: 'X-Banner & Roll-Up Banner',
      category: 'Spanduk & Banner',
      unit: 'set',
      basePrice: 85000,
      variants: [
        { label: 'X-Banner 60x160 cm + Rangka', price: 85000 },
        { label: 'Y-Banner 60x160 cm Kokoh', price: 110000 },
        { label: 'Roll-Up Banner 80x200 cm Albatros', price: 295000 },
      ],
      minOrder: 1,
      leadTime: '1-2 Hari Kerja',
      description: 'Paket cetak lengkap dengan rangka rapi untuk promosi toko, seminar kampus, dan acara instansi.',
      imageKey: 'spanduk',
      isActive: true,
      sortOrder: 2,
      updatedAt: h(70),
    },
    {
      id: 'PRD-003',
      code: 'SVR-MUG',
      name: 'Mug Keramik Custom Full Print',
      category: 'Souvenir Custom',
      unit: 'pcs',
      basePrice: 22000,
      variants: [
        { label: 'Mug Putih Standar SNI + Box', price: 22000 },
        { label: 'Mug Warna Dalam (Navy / Merah)', price: 28000 },
        { label: 'Mug Bunglon / Magic Print', price: 42000 },
      ],
      addons: [{ id: 'ADD-PITA', name: 'Box Kado + Pita', unit: 'pcs', price: 3500 }],
      minOrder: 12,
      leadTime: '2-3 Hari Kerja',
      description: 'Mug keramik lapisan cetak sublimasi awet dicuci, cocok untuk seminar, sekolah, dan hadiah.',
      imageKey: 'souvenir',
      isActive: true,
      sortOrder: 3,
      updatedAt: h(68),
    },
    {
      id: 'PRD-004',
      code: 'SVR-TMB',
      name: 'Tumbler Stainless Grafir & UV Print',
      category: 'Souvenir Custom',
      unit: 'pcs',
      basePrice: 65000,
      variants: [
        { label: 'Tumbler Sakura 500ml Grafir Laser', price: 65000 },
        { label: 'Tumbler LED Suhu 500ml UV Print', price: 78000 },
        { label: 'Tumbler Bowling Premium + Box', price: 95000 },
      ],
      minOrder: 10,
      leadTime: '3-4 Hari Kerja',
      description: 'Tumbler termos tahan panas/dingin dengan grafir laser permanen atau cetak warna penuh.',
      imageKey: 'souvenir',
      isActive: true,
      sortOrder: 4,
      updatedAt: h(65),
    },
    {
      id: 'PRD-005',
      code: 'SVR-TOT',
      name: 'Goodie Bag & Tote Bag Custom',
      category: 'Souvenir Custom',
      unit: 'pcs',
      basePrice: 18500,
      variants: [
        { label: 'Spunbond Press 30x40 cm', price: 7500 },
        { label: 'Blacu Tebal Sablon 30x40 cm', price: 18500 },
        { label: 'Kanvas Premium DTF 35x40 cm', price: 36000 },
      ],
      minOrder: 25,
      leadTime: '3-5 Hari Kerja',
      description: 'Tas cendera mata seminar, pengajian, lembaga pendidikan, dan acara perusahaan berjahitan kuat.',
      imageKey: 'souvenir',
      isActive: true,
      sortOrder: 5,
      updatedAt: h(60),
    },
    {
      id: 'PRD-006',
      code: 'CTK-BRS',
      name: 'Brosur, Selebaran & Undangan',
      category: 'Buku & Percetakan',
      unit: 'lembar',
      basePrice: 650,
      variants: [
        { label: 'Brosur A5 Art Paper 120gr (1 Sisi)', price: 650 },
        { label: 'Brosur A4 Art Paper 150gr (2 Sisi)', price: 1450 },
        { label: 'Undangan Hardcover Foil + Amplop', price: 6500 },
      ],
      minOrder: 100,
      leadTime: '2-3 Hari Kerja',
      description: 'Cetak tajam dengan potongan presisi serta pilihan lipat dua atau lipat tiga.',
      imageKey: 'buku',
      isActive: true,
      sortOrder: 6,
      updatedAt: h(55),
    },
    {
      id: 'PRD-007',
      code: 'CTK-BKU',
      name: 'Buku Agenda, Modul & Yasin Custom',
      category: 'Buku & Percetakan',
      unit: 'eks',
      basePrice: 24000,
      variants: [
        { label: 'Blocknote A5 Spiral Isi 50 Lbr', price: 16000 },
        { label: 'Buku Modul / Panduan Softcover', price: 24000 },
        { label: 'Buku Agenda Hardcover Custom Logo', price: 52000 },
      ],
      minOrder: 20,
      leadTime: '4-6 Hari Kerja',
      description: 'Cetak buku kegiatan, modul pelatihan, buku penghubung sekolah, hingga agenda sampul keras.',
      imageKey: 'buku',
      isActive: true,
      sortOrder: 7,
      updatedAt: h(50),
    },
    {
      id: 'PRD-008',
      code: 'STK-VNL',
      name: 'Stiker Label & Box Kemasan Produk',
      category: 'Stiker & Kemasan',
      unit: 'lembar A3+',
      basePrice: 12000,
      variants: [
        { label: 'Stiker Chromo A3+ + Potong Pola', price: 12000 },
        { label: 'Stiker Vinyl Anti Air A3+ + Potong', price: 18500 },
        { label: 'Box Kemasan Ivory 300gr Laminasi', price: 3200 },
      ],
      addons: [{ id: 'ADD-LAMINASI', name: 'Laminasi Glossy / Doff', unit: 'lembar A3+', price: 3000 }],
      minOrder: 5,
      leadTime: '1-2 Hari Kerja',
      description: 'Stiker label makanan, minuman, kosmetik, dan kemasan kotak tahan air dengan potong pola presisi.',
      imageKey: 'stiker',
      isActive: true,
      sortOrder: 8,
      updatedAt: h(45),
    },
  ];

  const order1Items: OrderItem[] = [
    {
      productId: 'PRD-004',
      productName: 'Tumbler Stainless Grafir & UV Print',
      sizeSpec: 'Tumbler Sakura 500ml Grafir Logo',
      qty: 50,
      unit: 'pcs',
      unitPrice: 65000,
      subtotal: 3250000,
    },
    {
      productId: 'PRD-005',
      productName: 'Goodie Bag & Tote Bag Custom',
      sizeSpec: 'Kanvas Premium DTF 35x40 cm',
      qty: 50,
      unit: 'pcs',
      unitPrice: 36000,
      subtotal: 1800000,
    },
  ];

  const order2Items: OrderItem[] = [
    {
      productId: 'PRD-001',
      productName: 'Spanduk & Baliho Flexi Outdoor',
      sizeSpec: '3 x 1 Meter (Flexi Korea 340gr)',
      qty: 6,
      unit: 'm²',
      unitPrice: 38000,
      subtotal: 228000,
    },
    {
      productId: 'PRD-002',
      productName: 'X-Banner & Roll-Up Banner',
      sizeSpec: 'Roll-Up Banner 80x200 cm Albatros',
      qty: 2,
      unit: 'set',
      unitPrice: 295000,
      subtotal: 590000,
    },
  ];

  const order3Items: OrderItem[] = [
    {
      productId: 'PRD-007',
      productName: 'Buku Agenda, Modul & Yasin Custom',
      sizeSpec: 'Blocknote A5 Spiral Isi 50 Lbr',
      qty: 120,
      unit: 'eks',
      unitPrice: 16000,
      subtotal: 1920000,
    },
  ];

  const order4Items: OrderItem[] = [
    {
      productId: 'PRD-008',
      productName: 'Stiker Label & Box Kemasan Produk',
      sizeSpec: 'Vinyl Anti Air A3+ Cut Bulat 5cm',
      qty: 25,
      unit: 'lembar A3+',
      unitPrice: 18500,
      subtotal: 462500,
    },
    {
      productId: 'PRD-006',
      productName: 'Brosur, Selebaran & Undangan',
      sizeSpec: 'Brosur A5 Art Paper 120gr',
      qty: 500,
      unit: 'lembar',
      unitPrice: 650,
      subtotal: 325000,
    },
  ];

  const order5Items: OrderItem[] = [
    {
      productId: 'PRD-003',
      productName: 'Mug Keramik Custom Full Print',
      sizeSpec: 'Mug Putih Standar SNI + Box',
      qty: 60,
      unit: 'pcs',
      unitPrice: 22000,
      subtotal: 1320000,
    },
  ];

  const order6Items: OrderItem[] = [
    {
      productId: 'PRD-001',
      productName: 'Spanduk & Baliho Flexi Outdoor',
      sizeSpec: '5 x 1.5 Meter (Flexi Korea 340gr)',
      qty: 15,
      unit: 'm²',
      unitPrice: 38000,
      subtotal: 570000,
    },
  ];

  const orders: Order[] = [
    {
      id: 'ORD-TP001',
      orderCode: 'TP-20261203-001',
      source: 'ADMIN',
      customerName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      customerGender: 'LAKI_LAKI',
      customerWa: '6281342110099',
      customerAddress: 'Jl. Toddopuli Raya Timur, Makassar',
      items: order1Items,
      totalQty: 100,
      subtotal: 5050000,
      discountType: 'AMOUNT',
      discountValue: 150000,
      discount: 150000,
      grandTotal: 4900000,
      dpAmount: 0,
      paidAmount: 4900000,
      remainingAmount: 0,
      paymentStatus: 'LUNAS',
      orderStatus: 'SELESAI',
      statusNote: 'Pesanan selesai & sudah diambil perwakilan sekolah.',
      statusHistory: [
        { status: 'PROGRES', note: 'Pesanan dicatat admin', by: 'Admin Operasional 1', at: h(30) },
        { status: 'SELESAI', note: 'Sudah diterima pelanggan & nota diterbitkan', by: 'Pemilik Usaha', at: h(4) },
      ],
      notes: 'Grafir logo sekolah di sisi depan, warna tumbler biru dongker & putih campur 25/25.',
      createdBy: 'Admin Operasional 1',
      createdAt: h(30),
      updatedAt: h(4),
    },
    {
      id: 'ORD-TP002',
      orderCode: 'TP-20261204-002',
      source: 'WEB',
      customerName: 'Ibu Nurul Hidayah',
      customerGender: 'PEREMPUAN',
      customerWa: '6285299881122',
      customerAddress: 'Perumahan BTP Blok G, Tamalanrea, Makassar',
      items: order2Items,
      totalQty: 8,
      subtotal: 818000,
      discountType: 'NONE',
      discountValue: 0,
      discount: 0,
      grandTotal: 818000,
      dpAmount: 0,
      paidAmount: 0,
      remainingAmount: 818000,
      paymentStatus: 'BELUM_BAYAR',
      orderStatus: 'PROGRES',
      statusNote: 'Desain disetujui via WhatsApp, sedang cetak Flexi Korea.',
      statusHistory: [
        { status: 'PROGRES', note: 'Pesanan mandiri masuk & sedang diproses', by: 'Pelanggan Mandiri', at: h(14) },
      ],
      notes: 'Acara pembukaan cabang baru hari Sabtu pagi, mohon selesai Jumat sore.',
      createdBy: 'Pelanggan Mandiri',
      createdAt: h(14),
      updatedAt: h(6),
    },
    {
      id: 'ORD-TP003',
      orderCode: 'TP-20261204-003',
      source: 'WEB',
      customerName: 'Bapak Rahmatullah (Panitia Seminar)',
      customerGender: 'LAKI_LAKI',
      customerWa: '6282187654321',
      customerAddress: 'Kampus Unhas Tamalanrea, Makassar',
      items: order3Items,
      totalQty: 120,
      subtotal: 1920000,
      discountType: 'NONE',
      discountValue: 0,
      discount: 0,
      grandTotal: 1920000,
      dpAmount: 0,
      paidAmount: 0,
      remainingAmount: 1920000,
      paymentStatus: 'BELUM_BAYAR',
      orderStatus: 'PROGRES',
      statusNote: 'Menunggu berkas desain dikirim melalui WhatsApp admin.',
      statusHistory: [
        { status: 'PROGRES', note: 'Pesanan mandiri masuk', by: 'Pelanggan Mandiri', at: h(2) },
      ],
      notes: 'Sampul warna penuh laminasi doff, berkas desain dikirim lewat WhatsApp.',
      createdBy: 'Pelanggan Mandiri',
      createdAt: h(2),
      updatedAt: h(2),
    },
    {
      id: 'ORD-TP004',
      orderCode: 'TP-20261128-004',
      source: 'ADMIN',
      customerName: 'Ibu Nurul Hidayah',
      customerGender: 'PEREMPUAN',
      customerWa: '6285299881122',
      customerAddress: 'Perumahan BTP Blok G, Tamalanrea, Makassar',
      items: order4Items,
      totalQty: 525,
      subtotal: 787500,
      discountType: 'AMOUNT',
      discountValue: 37500,
      discount: 37500,
      grandTotal: 750000,
      dpAmount: 0,
      paidAmount: 750000,
      remainingAmount: 0,
      paymentStatus: 'LUNAS',
      orderStatus: 'SELESAI',
      statusNote: 'Selesai dan diterima pelanggan.',
      statusHistory: [
        { status: 'PROGRES', note: 'Pesanan dicatat admin', by: 'Admin Operasional 1', at: h(24 * 9) },
        { status: 'SELESAI', note: 'Selesai & nota diterbitkan', by: 'Admin Operasional 1', at: h(24 * 8) },
      ],
      notes: 'Stiker label kemasan kue & brosur promosi.',
      createdBy: 'Admin Operasional 1',
      createdAt: h(24 * 9),
      updatedAt: h(24 * 8),
    },
    {
      id: 'ORD-TP005',
      orderCode: 'TP-20261115-005',
      source: 'ADMIN',
      customerName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      customerGender: 'LAKI_LAKI',
      customerWa: '6281342110099',
      customerAddress: 'Jl. Toddopuli Raya Timur, Makassar',
      items: order5Items,
      totalQty: 60,
      subtotal: 1320000,
      discountType: 'PERCENT',
      discountValue: 5,
      discount: 66000,
      grandTotal: 1254000,
      dpAmount: 0,
      paidAmount: 1254000,
      remainingAmount: 0,
      paymentStatus: 'LUNAS',
      orderStatus: 'SELESAI',
      statusNote: 'Selesai & diambil panitia kegiatan.',
      statusHistory: [
        { status: 'PROGRES', note: 'Pesanan masuk', by: 'Admin Operasional 2', at: h(24 * 23) },
        { status: 'SELESAI', note: 'Selesai dengan diskon 5%', by: 'Admin Operasional 2', at: h(24 * 21) },
      ],
      notes: 'Mug untuk acara wisuda tahfidz.',
      createdBy: 'Admin Operasional 2',
      createdAt: h(24 * 23),
      updatedAt: h(24 * 21),
    },
    {
      id: 'ORD-TP006',
      orderCode: 'TP-20261020-006',
      source: 'WEB',
      customerName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      customerGender: 'LAKI_LAKI',
      customerWa: '6281342110099',
      customerAddress: 'Jl. Toddopuli Raya Timur, Makassar',
      items: order6Items,
      totalQty: 15,
      subtotal: 570000,
      discountType: 'NONE',
      discountValue: 0,
      discount: 0,
      grandTotal: 570000,
      dpAmount: 0,
      paidAmount: 570000,
      remainingAmount: 0,
      paymentStatus: 'LUNAS',
      orderStatus: 'SELESAI',
      statusNote: 'Spanduk selesai & terpasang.',
      statusHistory: [
        { status: 'PROGRES', note: 'Pesanan masuk', by: 'Pelanggan Mandiri', at: h(24 * 46) },
        { status: 'SELESAI', note: 'Pesanan selesai', by: 'Admin Operasional 1', at: h(24 * 45) },
      ],
      notes: 'Spanduk lomba antar kelas.',
      createdBy: 'Pelanggan Mandiri',
      createdAt: h(24 * 46),
      updatedAt: h(24 * 45),
    },
  ];

  const customers: Customer[] = [
    {
      id: 'CST-001',
      name: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      gender: 'LAKI_LAKI',
      waNumber: '6281342110099',
      address: 'Jl. Toddopuli Raya Timur, Makassar',
      completedOrderCount: 3,
      totalOrderCount: 3,
      totalSpent: 6724000,
      broadcastCount: 1,
      lastBroadcastAt: h(24),
      lastOrderAt: h(30),
      notes: 'Langganan cendera mata sekolah',
      createdAt: h(24 * 46),
      updatedAt: h(4),
    },
    {
      id: 'CST-002',
      name: 'Ibu Nurul Hidayah',
      gender: 'PEREMPUAN',
      waNumber: '6285299881122',
      address: 'Perumahan BTP Blok G, Tamalanrea, Makassar',
      completedOrderCount: 1,
      totalOrderCount: 2,
      totalSpent: 1568000,
      broadcastCount: 0,
      lastBroadcastAt: '',
      lastOrderAt: h(14),
      notes: '',
      createdAt: h(24 * 9),
      updatedAt: h(6),
    },
    {
      id: 'CST-003',
      name: 'Bapak Rahmatullah (Panitia Seminar)',
      gender: 'LAKI_LAKI',
      waNumber: '6282187654321',
      address: 'Kampus Unhas Tamalanrea, Makassar',
      completedOrderCount: 0,
      totalOrderCount: 1,
      totalSpent: 1920000,
      broadcastCount: 0,
      lastBroadcastAt: '',
      lastOrderAt: h(2),
      notes: '',
      createdAt: h(2),
      updatedAt: h(2),
    },
  ];

  const invoices: Invoice[] = [
    {
      id: 'INV-TP001-V1',
      invoiceNumber: 'NOTA-20261203-001-V1',
      orderId: 'ORD-TP001',
      orderCode: 'TP-20261203-001',
      version: 1,
      paymentStatus: 'LUNAS',
      customerName: orders[0].customerName,
      customerGender: orders[0].customerGender,
      customerWa: orders[0].customerWa,
      items: order1Items,
      totalQty: 100,
      subtotal: 5050000,
      discountType: 'AMOUNT',
      discountValue: 150000,
      discount: 150000,
      grandTotal: 4900000,
      paidAmount: 4900000,
      remainingAmount: 0,
      issuedAt: h(4),
      issuedBy: 'Pemilik Usaha',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'TERKIRIM_WA_APP',
      sentAt: h(3),
      notes: 'Pesanan selesai & nota diterbitkan.',
    },
    {
      id: 'INV-TP004-V1',
      invoiceNumber: 'NOTA-20261128-004-V1',
      orderId: 'ORD-TP004',
      orderCode: 'TP-20261128-004',
      version: 1,
      paymentStatus: 'LUNAS',
      customerName: orders[3].customerName,
      customerGender: orders[3].customerGender,
      customerWa: orders[3].customerWa,
      items: order4Items,
      totalQty: 525,
      subtotal: 787500,
      discountType: 'AMOUNT',
      discountValue: 37500,
      discount: 37500,
      grandTotal: 750000,
      paidAmount: 750000,
      remainingAmount: 0,
      issuedAt: h(24 * 8),
      issuedBy: 'Admin Operasional 1',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'TERKIRIM_WA_MANUAL',
      sentAt: h(24 * 8),
      notes: 'Pesanan selesai.',
    },
    {
      id: 'INV-TP005-V1',
      invoiceNumber: 'NOTA-20261115-005-V1',
      orderId: 'ORD-TP005',
      orderCode: 'TP-20261115-005',
      version: 1,
      paymentStatus: 'LUNAS',
      customerName: orders[4].customerName,
      customerGender: orders[4].customerGender,
      customerWa: orders[4].customerWa,
      items: order5Items,
      totalQty: 60,
      subtotal: 1320000,
      discountType: 'PERCENT',
      discountValue: 5,
      discount: 66000,
      grandTotal: 1254000,
      paidAmount: 1254000,
      remainingAmount: 0,
      issuedAt: h(24 * 21),
      issuedBy: 'Admin Operasional 2',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'TERKIRIM_WA_APP',
      sentAt: h(24 * 21),
      notes: 'Diskon 5% pelanggan sekolah.',
    },
    {
      id: 'INV-TP006-V1',
      invoiceNumber: 'NOTA-20261020-006-V1',
      orderId: 'ORD-TP006',
      orderCode: 'TP-20261020-006',
      version: 1,
      paymentStatus: 'LUNAS',
      customerName: orders[5].customerName,
      customerGender: orders[5].customerGender,
      customerWa: orders[5].customerWa,
      items: order6Items,
      totalQty: 15,
      subtotal: 570000,
      discountType: 'NONE',
      discountValue: 0,
      discount: 0,
      grandTotal: 570000,
      paidAmount: 570000,
      remainingAmount: 0,
      issuedAt: h(24 * 45),
      issuedBy: 'Admin Operasional 1',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'BELUM_DIKIRIM',
      sentAt: '',
      notes: 'Spanduk acara sekolah.',
    },
  ];

  const admins: AdminUser[] = [
    {
      id: 'ADM-001',
      name: 'Super Admin Utama',
      waNumber: '6281234567890',
      role: 'SUPER_ADMIN',
      isActive: true,
      hasPassword: false,
      createdAt: h(240),
      lastLogin: '',
    },
    {
      id: 'ADM-002',
      name: 'Pemilik Tarbiyah Printing',
      waNumber: '6281355442211',
      role: 'OWNER',
      isActive: true,
      hasPassword: false,
      createdAt: h(200),
      lastLogin: '',
    },
    {
      id: 'ADM-003',
      name: 'Admin Operasional 1',
      waNumber: '6285244118899',
      role: 'ADMIN',
      isActive: true,
      hasPassword: false,
      createdAt: h(120),
      lastLogin: '',
    },
    {
      id: 'ADM-004',
      name: 'Admin Operasional 2',
      waNumber: '6282199337744',
      role: 'ADMIN',
      isActive: true,
      hasPassword: false,
      createdAt: h(96),
      lastLogin: '',
    },
  ];

  const leads: Lead[] = [
    {
      id: 'LD-001',
      name: 'Panitia PPDB SDIT Wahdah',
      gender: 'LAKI_LAKI',
      waNumber: '6285341223344',
      category: 'Sekolah & Yayasan',
      source: 'Kunjungan',
      notes: 'Kebutuhan spanduk & brosur PPDB semester baru.',
      broadcastCount: 1,
      lastBroadcastAt: h(20),
      createdAt: h(48),
      updatedAt: h(20),
    },
    {
      id: 'LD-002',
      name: 'Ibu Syamsiah (UMKM Kuliner)',
      gender: 'PEREMPUAN',
      waNumber: '6282290112233',
      category: 'UMKM',
      source: 'Instagram',
      notes: 'Tertarik cetak stiker vinyl dan kotak kue.',
      broadcastCount: 0,
      lastBroadcastAt: '',
      createdAt: h(26),
      updatedAt: h(26),
    },
    {
      id: 'LD-003',
      name: 'Humas DKM Masjid Al-Markaz',
      gender: 'LAKI_LAKI',
      waNumber: '6281144556677',
      category: 'Instansi & Masjid',
      source: 'Rekomendasi',
      notes: 'Agenda kegiatan Ramadan dan cendera mata kajian.',
      broadcastCount: 0,
      lastBroadcastAt: '',
      createdAt: h(12),
      updatedAt: h(12),
    },
  ];

  const activityHistory: ActivityHistoryRecord[] = [
    {
      id: 'HIS-001',
      timestamp: h(4),
      actorName: 'Pemilik Tarbiyah Printing',
      actorRole: 'OWNER',
      actorWa: '6281355442211',
      action: 'STATUS_CHANGE',
      entityType: 'ORDER',
      entityId: 'ORD-TP001',
      entityLabel: 'TP-20261203-001',
      summary: 'Status pesanan TP-20261203-001 diperbarui menjadi Selesai.',
      changesDetail: 'Status Pesanan: Siap Diambil / Dikirim → Selesai; Pesanan Selesai Pelanggan: 0 → 1',
      beforeSnapshot: JSON.stringify({ orderCode: 'TP-20261203-001', orderStatus: 'SIAP_DIAMBIL' }),
      afterSnapshot: JSON.stringify({ orderCode: 'TP-20261203-001', orderStatus: 'SELESAI' }),
    },
    {
      id: 'HIS-002',
      timestamp: h(2),
      actorName: 'Pelanggan Mandiri',
      actorRole: 'PUBLIK',
      actorWa: '6282187654321',
      action: 'CREATE',
      entityType: 'ORDER',
      entityId: 'ORD-TP003',
      entityLabel: 'TP-20261204-003',
      summary: 'Pesanan mandiri baru TP-20261204-003 atas nama Bapak Rahmatullah (Panitia Seminar).',
      changesDetail: 'Total: Rp 1.920.000; Status: Menunggu Konfirmasi',
      beforeSnapshot: '',
      afterSnapshot: JSON.stringify({ orderCode: 'TP-20261204-003', customerName: 'Bapak Rahmatullah (Panitia Seminar)', grandTotal: 1920000 }),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'NTF-001',
      type: 'ORDER_NEW',
      title: 'Pesanan Mandiri Baru',
      message: 'Bapak Rahmatullah (TP-20261204-003) — Rp 1.920.000',
      refId: 'ORD-TP003',
      isRead: false,
      createdAt: h(2),
    },
    {
      id: 'NTF-002',
      type: 'PAYMENT_LUNAS',
      title: 'Pelunasan & Nota Lunas Terbit',
      message: 'Ust. Ahmad Fauzan (TP-20261203-001) — NOTA-20261203-001-V2',
      refId: 'ORD-TP001',
      isRead: false,
      createdAt: h(4),
    },
    {
      id: 'NTF-003',
      type: 'PAYMENT_UPDATE',
      title: 'Pembayaran DP Diterima',
      message: 'Ibu Nurul Hidayah (TP-20261204-002) — DP Rp 400.000',
      refId: 'ORD-TP002',
      isRead: true,
      createdAt: h(6),
    },
  ];

  const settings: AppSettings = {
    businessName: 'Tarbiyah Printing',
    tagline: 'Percetakan & Souvenir Custom',
    city: 'Makassar',
    address: 'Jl. Perintis Kemerdekaan No. 88, Tamalanrea, Makassar, Sulawesi Selatan',
    whatsappAdmin: '6281234567890',
    email: 'order@tarbiyahprinting.web.id',
    operationalHours: 'Senin - Sabtu, 08.30 - 17.30 WITA',
    logoDataUrl: '',
    stampDataUrl: '',
    bankAccounts: [
      {
        id: 'bank-bsi',
        bankName: 'BSI (Bank Syariah Indonesia)',
        accountNumber: '7189234561',
        accountHolder: 'Tarbiyah Printing',
      },
      {
        id: 'bank-bca',
        bankName: 'Bank BCA',
        accountNumber: '7890456123',
        accountHolder: 'Tarbiyah Printing Makassar',
      },
    ],
    invoiceFooterNote:
      'Terima kasih telah mempercayakan kebutuhan cetak & souvenir Anda kepada Tarbiyah Printing. Simpan nota ini sebagai bukti transaksi resmi.',
    driveFolderId: '',
    waGatewayProvider: 'wapisender',
    waGatewayUrl: 'https://wapisender.id/api',
    waGatewayToken: '',
    waDeviceKey: '',
    waWebhookAutoReply: false,
    previewTitle: 'Tarbiyah Printing — Percetakan & Souvenir Custom',
    previewDescription:
      'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan · Spanduk, Buku, Brosur, Stiker, Mug & Tumbler Custom',
    ogPreviewUrl: '',
    githubRepo: '',
    githubBranch: 'main',
    githubToken: '',
  };

  const broadcastLogs: BroadcastLog[] = [
    {
      id: 'BC-DEMO01',
      audience: 'CUSTOMER',
      targetCount: 3,
      successCount: 3,
      failedCount: 0,
      templatePreview:
        "Assalamu'alaikum Bapak/Ibu {{nama}}, promo cetak spanduk, brosur, dan souvenir custom Tarbiyah Printing minggu ini siap melayani kebutuhan acara Anda.",
      sentBy: 'Admin Operasional 1',
      sentAt: h(24),
    },
    {
      id: 'BC-DEMO02',
      audience: 'PROSPECT',
      targetCount: 2,
      successCount: 2,
      failedCount: 0,
      templatePreview:
        "Assalamu'alaikum {{nama}}, kami dari Tarbiyah Printing siap membantu kebutuhan cetak spanduk PPDB, buku agenda, stiker kemasan, dan souvenir instansi.",
      sentBy: 'Pemilik Tarbiyah Printing',
      sentAt: h(18),
    },
  ];

  const liveChats: LiveChatMessage[] = [
    {
      id: 'WIN-DEMO01',
      receivedAt: h(3),
      direction: 'IN',
      phone: '6285299881122',
      pushName: 'Ibu Nurul Hidayah',
      message: "Assalamu'alaikum kak, spanduk Flexi Korea saya yang kode TP-20261204-002 kira-kira selesai jam berapa besok?",
      sentBy: '',
      eventType: 'message',
    },
    {
      id: 'WOUT-DEMO02',
      receivedAt: h(2.5),
      direction: 'OUT',
      phone: '6285299881122',
      pushName: 'Ibu Nurul Hidayah',
      message: "Wa'alaikumussalam Ibu Nurul, alhamdulillah saat ini sedang proses cetak. InsyaAllah besok siang sekitar pukul 14.00 WITA sudah siap diambil ya Bu.",
      sentBy: 'Admin Operasional 1',
      eventType: 'message',
    },
    {
      id: 'WIN-DEMO03',
      receivedAt: h(0.8),
      direction: 'IN',
      phone: '6285299881122',
      pushName: 'Ibu Nurul Hidayah',
      message: 'Baik kak, terima kasih banyak. Nanti siang suami saya yang ambil sekalian pelunasan ya.',
      sentBy: '',
      eventType: 'message',
    },
    {
      id: 'WIN-DEMO04',
      receivedAt: h(1.6),
      direction: 'IN',
      phone: '6282187654321',
      pushName: 'Bapak Rahmatullah',
      message: "Assalamu'alaikum min, untuk pesanan Blocknote 120 eks (TP-20261204-003), desain sampulnya sudah siap. Boleh saya kirim file PDF di sini?",
      sentBy: '',
      eventType: 'message',
    },
    {
      id: 'WIN-DEMO05',
      receivedAt: h(5.2),
      direction: 'IN',
      phone: '6285341223344',
      pushName: 'Panitia PPDB SDIT Wahdah',
      message: "Assalamu'alaikum, boleh minta daftar harga cetak brosur A5 1.000 lembar dan spanduk 4x1 meter untuk PPDB?",
      sentBy: '',
      eventType: 'message',
    },
    {
      id: 'WOUT-DEMO06',
      receivedAt: h(4.9),
      direction: 'OUT',
      phone: '6285341223344',
      pushName: 'Panitia PPDB SDIT Wahdah',
      message: "Wa'alaikumussalam Pak, siap! Brosur A5 120gr Rp 650/lbr (1.000 lbr Rp 650.000) dan Spanduk Flexi Korea 340gr Rp 38.000/m². Boleh kami buatkan penawaran resminya?",
      sentBy: 'Admin Operasional 2',
      eventType: 'message',
    },
    {
      id: 'WIN-DEMO07',
      receivedAt: h(10),
      direction: 'IN',
      phone: '6281342110099',
      pushName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      message: 'Alhamdulillah 50 tumbler dan tote bag sudah sampai di sekolah, hasil grafirnya sangat rapi. Jazakumullahu khairan.',
      sentBy: '',
      eventType: 'message',
    },
    {
      id: 'WOUT-DEMO08',
      receivedAt: h(9.5),
      direction: 'OUT',
      phone: '6281342110099',
      pushName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      message: 'Wa iyyakum Ustadz, terima kasih banyak atas kepercayaannya kepada Tarbiyah Printing. Ditunggu pesanan berikutnya.',
      sentBy: 'Pemilik Tarbiyah Printing',
      eventType: 'message',
    },
  ];

  const liveChatMeta: LiveChatMeta[] = [
    {
      phone: '6285299881122',
      contactName: 'Ibu Nurul Hidayah',
      status: 'OPEN',
      assignedTo: 'Admin Operasional 1',
      labels: ['Pesanan', 'Pembayaran'],
      internalNotes: 'Pelunasan sisa Rp 418.000 saat pengambilan besok siang.',
      assignmentHistory: [
        {
          from: 'Belum Di-assign',
          to: 'Admin Operasional 1',
          by: 'Admin Operasional 1',
          at: h(2.5),
        },
      ],
      unreadCount: 1,
      updatedAt: h(0.8),
    },
    {
      phone: '6282187654321',
      contactName: 'Bapak Rahmatullah (Panitia Seminar)',
      status: 'OPEN',
      assignedTo: '',
      labels: ['Pesanan'],
      internalNotes: 'Menunggu kirim file PDF sampul blocknote.',
      assignmentHistory: [],
      unreadCount: 1,
      updatedAt: h(1.6),
    },
    {
      phone: '6285341223344',
      contactName: 'Panitia PPDB SDIT Wahdah',
      status: 'PENDING',
      assignedTo: 'Admin Operasional 2',
      labels: ['Pending'],
      internalNotes: 'Follow up penawaran PPDB besok pagi.',
      assignmentHistory: [
        {
          from: 'Belum Di-assign',
          to: 'Admin Operasional 2',
          by: 'Admin Operasional 2',
          at: h(4.9),
        },
      ],
      unreadCount: 0,
      updatedAt: h(4.9),
    },
    {
      phone: '6281342110099',
      contactName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      status: 'RESOLVED',
      assignedTo: 'Pemilik Tarbiyah Printing',
      labels: ['VIP'],
      internalNotes: 'Pelanggan tetap sekolah, sangat puas dengan hasil grafir.',
      assignmentHistory: [
        {
          from: 'Admin Operasional 1',
          to: 'Pemilik Tarbiyah Printing',
          by: 'Pemilik Tarbiyah Printing',
          at: h(9.5),
        },
      ],
      unreadCount: 0,
      updatedAt: h(9.5),
    },
  ];

  const ymdOffset = (daysAgo: number) => {
    const d = new Date(now.getTime() - daysAgo * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const expenses: ExpenseRecord[] = [
    {
      id: 'EXP-DEMO01',
      date: ymdOffset(1),
      category: 'Bahan Baku & Kertas',
      detail: 'Roll Flexi Korea 340gr 3.2m × 50m',
      qty: 2,
      unit: 'roll',
      nominal: 1450000,
      createdBy: 'Admin Operasional 1',
      createdAt: h(20),
      updatedAt: h(20),
    },
    {
      id: 'EXP-DEMO02',
      date: ymdOffset(3),
      category: 'Tinta & Toner',
      detail: 'Tinta Outdoor CMYK 1 Liter (Set 4 Warna)',
      qty: 4,
      unit: 'liter',
      nominal: 680000,
      createdBy: 'Pemilik Tarbiyah Printing',
      createdAt: h(68),
      updatedAt: h(68),
    },
    {
      id: 'EXP-DEMO03',
      date: ymdOffset(7),
      category: 'Operasional & Listrik',
      detail: 'Token Listrik Workshop & Internet',
      qty: 1,
      unit: 'paket',
      nominal: 550000,
      createdBy: 'Pemilik Tarbiyah Printing',
      createdAt: h(168),
      updatedAt: h(168),
    },
    {
      id: 'EXP-DEMO04',
      date: ymdOffset(18),
      category: 'Bahan Baku & Kertas',
      detail: 'Mug Keramik Polos Coating Sublim (Dus isi 36)',
      qty: 3,
      unit: 'dus',
      nominal: 975000,
      createdBy: 'Admin Operasional 2',
      createdAt: h(24 * 18),
      updatedAt: h(24 * 18),
    },
  ];

  const broadcastJobs: BroadcastJob[] = [
    {
      id: 'BCJ-DEMO01',
      title: 'Promo Cetak Spanduk & Souvenir Pekan Ini',
      audience: 'CUSTOMER',
      status: 'COMPLETED',
      delaySeconds: 15,
      totalCount: 3,
      sentCount: 3,
      successCount: 3,
      failedCount: 0,
      templatePreview:
        "Assalamu'alaikum Bapak/Ibu {{nama}}, promo cetak spanduk, brosur, dan souvenir custom Tarbiyah Printing minggu ini siap melayani kebutuhan acara Anda.",
      mediaUrl: '',
      mediaName: '',
      mediaMimetype: '',
      startedAt: h(24),
      estimatedFinishAt: h(23.95),
      nextSendAt: '',
      completedAt: h(23.95),
      createdBy: 'Admin Operasional 1',
      updatedAt: h(23.95),
    },
  ];

  const broadcastQueue: BroadcastQueueItem[] = [
    {
      id: 'BCQ-DEMO01-0001',
      jobId: 'BCJ-DEMO01',
      seq: 1,
      recipientName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      waNumber: '6281342110099',
      message: "Assalamu'alaikum Bapak Ust. Ahmad Fauzan (SIT Al-Bina), promo cetak spanduk, brosur, dan souvenir custom Tarbiyah Printing minggu ini siap melayani kebutuhan acara Anda.",
      status: 'SENT',
      sentAt: h(24),
      info: 'Terkirim via WapiSender',
    },
    {
      id: 'BCQ-DEMO01-0002',
      jobId: 'BCJ-DEMO01',
      seq: 2,
      recipientName: 'Ibu Nurul Hidayah',
      waNumber: '6285299881122',
      message: "Assalamu'alaikum Ibu Nurul Hidayah, promo cetak spanduk, brosur, dan souvenir custom Tarbiyah Printing minggu ini siap melayani kebutuhan acara Anda.",
      status: 'SENT',
      sentAt: h(23.98),
      info: 'Terkirim via WapiSender',
    },
    {
      id: 'BCQ-DEMO01-0003',
      jobId: 'BCJ-DEMO01',
      seq: 3,
      recipientName: 'Bapak Rahmatullah (Panitia Seminar)',
      waNumber: '6282187654321',
      message: "Assalamu'alaikum Bapak Rahmatullah (Panitia Seminar), promo cetak spanduk, brosur, dan souvenir custom Tarbiyah Printing minggu ini siap melayani kebutuhan acara Anda.",
      status: 'SENT',
      sentAt: h(23.95),
      info: 'Terkirim via WapiSender',
    },
  ];

  return {
    products,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    units: DEFAULT_UNITS.map((u) => ({ ...u })),
    orders,
    invoices,
    admins,
    adminPasswords: {},
    customers,
    leads,
    broadcastLogs,
    broadcastJobs,
    broadcastQueue,
    expenses,
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c })),
    activityHistory,
    notifications,
    liveChats,
    liveChatMeta,
    settings,
  };
}

function readLocalDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DB);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
      const fallback = buildInitialLocalDb();
      return {
        ...fallback,
        ...parsed,
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories
            : fallback.categories,
        units:
          Array.isArray(parsed.units) && parsed.units.length > 0
            ? parsed.units
            : fallback.units,
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : fallback.expenses,
        expenseCategories:
          Array.isArray(parsed.expenseCategories) && parsed.expenseCategories.length > 0
            ? parsed.expenseCategories
            : fallback.expenseCategories,
        broadcastJobs: Array.isArray(parsed.broadcastJobs) ? parsed.broadcastJobs : fallback.broadcastJobs,
        broadcastQueue: Array.isArray(parsed.broadcastQueue) ? parsed.broadcastQueue : fallback.broadcastQueue,
        adminPasswords: parsed.adminPasswords || {},
        customers: Array.isArray(parsed.customers) ? parsed.customers : fallback.customers,
        activityHistory: Array.isArray(parsed.activityHistory) ? parsed.activityHistory : fallback.activityHistory,
        liveChats: Array.isArray(parsed.liveChats) ? parsed.liveChats : fallback.liveChats,
        liveChatMeta: Array.isArray(parsed.liveChatMeta) ? parsed.liveChatMeta : fallback.liveChatMeta,
        admins: (parsed.admins || fallback.admins).map((a) => ({
          ...a,
          hasPassword: Boolean((parsed.adminPasswords || {})[a.id]?.hash),
        })),
        orders: (parsed.orders || fallback.orders).map((o) => ({
          ...o,
          customerGender: normalizeGender(o.customerGender),
          orderStatus: normalizeOrderStatus(o.orderStatus),
          statusNote: o.statusNote || '',
          statusHistory: Array.isArray(o.statusHistory) ? o.statusHistory : [],
        })),
        leads: (parsed.leads || fallback.leads).map((l) => ({
          ...l,
          gender: normalizeGender(l.gender),
          broadcastCount: Number(l.broadcastCount || 0),
          updatedAt: l.updatedAt || l.createdAt,
        })),
      };
    }
  } catch {
    // lanjut ke data awal
  }
  const seeded = buildInitialLocalDb();
  localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(seeded));
  return seeded;
}

function writeLocalDb(db: LocalDatabase): void {
  localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(db));
}

function getLocalSuperCode(): string {
  return localStorage.getItem(STORAGE_KEYS.LOCAL_SUPER_CODE) || DEFAULT_LOCAL_SUPER_CODE;
}

function pushLocalHistory(
  db: LocalDatabase,
  actor: { name: string; role: string; waNumber?: string },
  action: ActivityHistoryRecord['action'],
  entityType: ActivityHistoryRecord['entityType'],
  entityId: string,
  entityLabel: string,
  summary: string,
  changesDetail: string,
  beforeObj: unknown,
  afterObj: unknown
): void {
  const entry: ActivityHistoryRecord = {
    id: `HIS-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorName: actor.name || 'Admin',
    actorRole: actor.role || 'ADMIN',
    actorWa: actor.waNumber ? normalizeWa(actor.waNumber) : '',
    action,
    entityType,
    entityId,
    entityLabel,
    summary,
    changesDetail,
    beforeSnapshot: beforeObj ? JSON.stringify(beforeObj) : '',
    afterSnapshot: afterObj ? JSON.stringify(afterObj) : '',
  };
  db.activityHistory.unshift(entry);
  if (db.activityHistory.length > 600) {
    db.activityHistory = db.activityHistory.slice(0, 600);
  }
}

function recalculateLocalCustomerStats(db: LocalDatabase, rawWa: string): void {
  const wa = normalizeWa(rawWa);
  if (!wa) return;
  const matchedOrders = db.orders.filter((o) => normalizeWa(o.customerWa) === wa);
  let completed = 0;
  let totalOrders = 0;
  let totalSpent = 0;
  let lastOrderAt = '';

  for (const ord of matchedOrders) {
    const st = normalizeOrderStatus(ord.orderStatus);
    if (st !== 'DIBATALKAN') {
      totalOrders += 1;
      totalSpent += Number(ord.grandTotal || 0);
    }
    if (st === 'SELESAI') {
      completed += 1;
    }
    if (ord.createdAt > lastOrderAt) {
      lastOrderAt = ord.createdAt;
    }
  }

  db.customers = db.customers.map((c) =>
    normalizeWa(c.waNumber) === wa
      ? {
          ...c,
          completedOrderCount: completed,
          totalOrderCount: totalOrders,
          totalSpent,
          lastOrderAt: lastOrderAt || c.lastOrderAt,
          updatedAt: new Date().toISOString(),
        }
      : c
  );
}

function upsertLocalCustomerFromOrder(
  db: LocalDatabase,
  order: Order,
  actor: { name: string; role: string; waNumber?: string }
): void {
  const wa = normalizeWa(order.customerWa);
  if (!wa) return;
  const now = new Date().toISOString();

  // Cek apakah sebelumnya ada di Calon Pelanggan -> otomatis naik status ke Pelanggan & hapus dari Calon Pelanggan
  const existingLead = db.leads.find((l) => normalizeWa(l.waNumber) === wa);
  let carryBroadcastCount = 0;
  let carryLastBroadcastAt = '';
  let carryGender: Gender = normalizeGender(order.customerGender);
  let carryNotes = '';

  if (existingLead) {
    carryBroadcastCount = Number(existingLead.broadcastCount || 0);
    carryLastBroadcastAt = existingLead.lastBroadcastAt || '';
    if (!carryGender) carryGender = normalizeGender(existingLead.gender);
    carryNotes = existingLead.notes || '';
    db.leads = db.leads.filter((l) => l.id !== existingLead.id);
    pushLocalHistory(
      db,
      actor,
      'PROMOTE',
      'CUSTOMER',
      existingLead.id,
      `${order.customerName} (${wa})`,
      `Calon pelanggan ${existingLead.name} otomatis naik status menjadi Pelanggan karena membuat pesanan ${order.orderCode}.`,
      'Status Kontak: Calon Pelanggan → Pelanggan (dihapus dari daftar Calon Pelanggan agar tidak ganda)',
      existingLead,
      { waNumber: wa, name: order.customerName, orderCode: order.orderCode }
    );
  }

  const existingCustomer = db.customers.find((c) => normalizeWa(c.waNumber) === wa);
  if (existingCustomer) {
    db.customers = db.customers.map((c) =>
      c.id === existingCustomer.id
        ? {
            ...c,
            name: order.customerName || c.name,
            gender: carryGender || c.gender,
            address: order.customerAddress || c.address,
            broadcastCount: Math.max(c.broadcastCount, c.broadcastCount + (existingLead ? carryBroadcastCount : 0)),
            lastBroadcastAt: carryLastBroadcastAt || c.lastBroadcastAt,
            lastOrderAt: order.createdAt,
            updatedAt: now,
          }
        : c
    );
  } else {
    db.customers.unshift({
      id: `CST-${Date.now().toString(36).toUpperCase()}`,
      name: order.customerName,
      gender: carryGender,
      waNumber: wa,
      address: order.customerAddress || '',
      completedOrderCount: normalizeOrderStatus(order.orderStatus) === 'SELESAI' ? 1 : 0,
      totalOrderCount: 1,
      totalSpent: order.grandTotal,
      broadcastCount: carryBroadcastCount,
      lastBroadcastAt: carryLastBroadcastAt,
      lastOrderAt: order.createdAt,
      notes: carryNotes,
      createdAt: now,
      updatedAt: now,
    });
  }

  recalculateLocalCustomerStats(db, wa);
}

function incrementLocalBroadcastForWa(db: LocalDatabase, rawWa: string): void {
  const wa = normalizeWa(rawWa);
  if (!wa) return;
  const now = new Date().toISOString();
  let matchedCustomer = false;
  db.customers = db.customers.map((c) => {
    if (normalizeWa(c.waNumber) === wa) {
      matchedCustomer = true;
      return { ...c, broadcastCount: Number(c.broadcastCount || 0) + 1, lastBroadcastAt: now, updatedAt: now };
    }
    return c;
  });
  if (!matchedCustomer) {
    db.leads = db.leads.map((l) =>
      normalizeWa(l.waNumber) === wa
        ? { ...l, broadcastCount: Number(l.broadcastCount || 0) + 1, lastBroadcastAt: now, updatedAt: now }
        : l
    );
  }
}

function findLocalAccount(db: LocalDatabase, rawIdentifier: string): { account: AdminUser | null; isSuperDot: boolean } {
  const cleaned = String(rawIdentifier || '').trim();
  if (!cleaned) return { account: null, isSuperDot: false };

  const superCode = getLocalSuperCode();
  if (cleaned === superCode) {
    const superAcc = db.admins.find((a) => a.role === 'SUPER_ADMIN' && a.isActive) || db.admins[0] || null;
    return { account: superAcc, isSuperDot: true };
  }

  if (!/^\d+$/.test(cleaned)) {
    throw new Error('Isian nomor WhatsApp hanya boleh berisi angka tanpa huruf atau tanda baca.');
  }

  const waCheck = validateIndonesianMobile(cleaned);
  if (!waCheck.valid) {
    throw new Error(waCheck.error || 'Format nomor WhatsApp tidak sesuai.');
  }

  const found = db.admins.find((a) => normalizeWa(a.waNumber) === waCheck.normalized) || null;
  return { account: found, isSuperDot: false };
}

/* ============================================================================
 * KLIEN HTTP APPS SCRIPT (TEXT/PLAIN AGAR BEBAS PREFLIGHT CORS)
 * ============================================================================ */

class GasTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GasTransportError';
  }
}

async function callGas<T>(action: string, data?: Record<string, unknown>, token?: string): Promise<T> {
  const url = getGasUrl();
  if (!url) throw new GasTransportError('Alamat layanan belum diatur.');

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: token || '', data: data || {} }),
    });
  } catch {
    throw new GasTransportError('Tidak dapat terhubung ke layanan saat ini.');
  }

  if (!resp.ok) {
    throw new GasTransportError(`Layanan mengembalikan kode ${resp.status}`);
  }

  let json: ({ ok: boolean; error?: string } & T) | null = null;
  try {
    json = (await resp.json()) as { ok: boolean; error?: string } & T;
  } catch {
    throw new GasTransportError('Respons layanan belum siap (format tidak sesuai).');
  }

  if (!json || !json.ok) {
    const errMsg = json?.error || 'Terjadi kendala saat memproses permintaan.';
    if (/aksi tidak dikenali/i.test(errMsg)) {
      throw new GasTransportError(errMsg);
    }
    throw new Error(errMsg);
  }
  return json;
}

function buildLocalPublicBootstrap(): PublicBootstrapData {
  const db = readLocalDb();
  const categories = [...(db.categories || DEFAULT_CATEGORIES)].sort((a, b) => a.order - b.order);
  const units = [...(db.units || DEFAULT_UNITS)].sort((a, b) => a.order - b.order);
  return {
    products: db.products.filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    categories,
    units,
    profile: {
      businessName: db.settings.businessName,
      tagline: db.settings.tagline,
      city: db.settings.city,
      address: db.settings.address,
      whatsappAdmin: db.settings.whatsappAdmin,
      email: db.settings.email,
      operationalHours: db.settings.operationalHours,
      logoDataUrl: db.settings.logoDataUrl,
      previewTitle: db.settings.previewTitle || '',
      previewDescription: db.settings.previewDescription || '',
    },
    fetchedAt: new Date().toISOString(),
  };
}

function lookupLocalPublicOrders(query: string): PublicOrderRecord[] {
  const cleaned = query.trim();
  if (!cleaned) return [];
  const normQueryWa = normalizeWa(cleaned);
  const upperQuery = cleaned.toUpperCase();
  const db = readLocalDb();

  return db.orders
    .filter((o) => {
      const codeMatch = o.orderCode.toUpperCase() === upperQuery || o.id.toUpperCase() === upperQuery;
      const waMatch = normQueryWa.length >= 10 && normalizeWa(o.customerWa) === normQueryWa;
      return codeMatch || waMatch;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30)
    .map((o) => ({
      id: o.id,
      orderCode: o.orderCode,
      customerName: o.customerName,
      customerGender: o.customerGender,
      items: o.items,
      totalQty: o.totalQty,
      grandTotal: o.grandTotal,
      paidAmount: o.paidAmount,
      remainingAmount: o.remainingAmount,
      paymentStatus: o.paymentStatus,
      orderStatus: normalizeOrderStatus(o.orderStatus),
      statusNote: o.statusNote || '',
      statusHistory: o.statusHistory || [],
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      invoices: db.invoices
        .filter((inv) => inv.orderId === o.id || inv.orderCode === o.orderCode)
        .sort((a, b) => b.version - a.version)
        .map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          version: inv.version,
          paymentStatus: inv.paymentStatus,
          issuedAt: inv.issuedAt,
        })),
    }));
}

function normalizeAdminBootstrapPayload(raw: AdminBootstrapData): AdminBootstrapData {
  const orders = (raw.orders || []).map((o) => ({
    ...o,
    customerGender: normalizeGender(o.customerGender),
    orderStatus: normalizeOrderStatus(o.orderStatus),
    statusNote: o.statusNote || '',
    statusHistory: Array.isArray(o.statusHistory) ? o.statusHistory : [],
  }));

  // Jika layanan GAS versi lama belum mengembalikan customers, susun otomatis sementara dari orders
  let customers: Customer[] = Array.isArray(raw.customers) ? raw.customers : [];
  if (!Array.isArray(raw.customers)) {
    const map = new Map<string, Customer>();
    for (const o of orders) {
      const wa = normalizeWa(o.customerWa);
      if (!wa) continue;
      const existing = map.get(wa);
      const isDone = o.orderStatus === 'SELESAI';
      const isCancelled = o.orderStatus === 'DIBATALKAN';
      if (!existing) {
        map.set(wa, {
          id: `CST-${wa.slice(-6)}`,
          name: o.customerName,
          gender: o.customerGender,
          waNumber: wa,
          address: o.customerAddress || '',
          completedOrderCount: isDone ? 1 : 0,
          totalOrderCount: isCancelled ? 0 : 1,
          totalSpent: isCancelled ? 0 : o.grandTotal,
          broadcastCount: 0,
          lastBroadcastAt: '',
          lastOrderAt: o.createdAt,
          notes: '',
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
        });
      } else {
        if (isDone) existing.completedOrderCount += 1;
        if (!isCancelled) {
          existing.totalOrderCount += 1;
          existing.totalSpent += o.grandTotal;
        }
        if (o.createdAt > existing.lastOrderAt) {
          existing.lastOrderAt = o.createdAt;
          existing.name = o.customerName;
        }
      }
    }
    customers = Array.from(map.values());
  }

  const leads = (raw.leads || []).map((l) => ({
    ...l,
    gender: normalizeGender(l.gender),
    broadcastCount: Number(l.broadcastCount || 0),
    updatedAt: l.updatedAt || l.createdAt,
  }));

  const admins = (raw.admins || []).map((a) => ({
    ...a,
    hasPassword: Boolean(a.hasPassword),
  }));

  const categories =
    Array.isArray(raw.categories) && raw.categories.length > 0
      ? [...raw.categories].sort((a, b) => a.order - b.order)
      : DEFAULT_CATEGORIES.map((c) => ({ ...c }));

  const units =
    Array.isArray(raw.units) && raw.units.length > 0
      ? [...raw.units].sort((a, b) => a.order - b.order)
      : DEFAULT_UNITS.map((u) => ({ ...u }));

  const expenseCategories =
    Array.isArray(raw.expenseCategories) && raw.expenseCategories.length > 0
      ? [...raw.expenseCategories].sort((a, b) => a.order - b.order)
      : DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c }));

  const expenses = Array.isArray(raw.expenses)
    ? [...raw.expenses].sort((a, b) => {
        const d = String(b.date || '').localeCompare(String(a.date || ''));
        return d !== 0 ? d : String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      })
    : [];

  const broadcastJobs = Array.isArray(raw.broadcastJobs)
    ? [...raw.broadcastJobs].sort((a, b) =>
        String(b.startedAt || b.updatedAt).localeCompare(String(a.startedAt || a.updatedAt))
      )
    : [];

  return {
    ...raw,
    orders,
    categories,
    units,
    expenses,
    expenseCategories,
    broadcastJobs,
    customers,
    leads,
    admins,
    activityHistory: Array.isArray(raw.activityHistory) ? raw.activityHistory : [],
  };
}

/* ============================================================================
 * METODE LAYANAN TERPADU (GAS AKTIF + CADANGAN LOKAL OTOMATIS)
 * ============================================================================ */

export const api = {
  async getPublicBootstrap(): Promise<PublicBootstrapData> {
    if (isGasConnected()) {
      try {
        const res = await callGas<PublicBootstrapData>('getPublicBootstrap');
        localStorage.setItem(STORAGE_KEYS.PUBLIC_CACHE, JSON.stringify(res));
        return res;
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }
    const localRes = buildLocalPublicBootstrap();
    localStorage.setItem(STORAGE_KEYS.PUBLIC_CACHE, JSON.stringify(localRes));
    return localRes;
  },

  async lookupPublicOrders(query: string): Promise<PublicOrderRecord[]> {
    const cleaned = query.trim();
    if (!cleaned) return [];

    if (isGasConnected()) {
      try {
        const res = await callGas<{ orders: PublicOrderRecord[] }>('lookupPublicOrders', {
          query: cleaned,
        });
        return (res.orders || []).map((o) => ({
          ...o,
          orderStatus: normalizeOrderStatus(o.orderStatus),
          statusNote: o.statusNote || '',
          statusHistory: Array.isArray(o.statusHistory) ? o.statusHistory : [],
        }));
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }
    return lookupLocalPublicOrders(cleaned);
  },

  async createPublicOrder(payload: {
    customerName: string;
    customerGender: Gender;
    customerWa: string;
    customerAddress: string;
    items: OrderItem[];
    notes: string;
  }): Promise<{ order: Order; invoice?: Invoice | null; waDispatch?: WaDispatchStatus }> {
    const waCheck = validateIndonesianMobile(payload.customerWa);
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp tidak valid.');
    const cleanPayload = {
      ...payload,
      customerWa: waCheck.normalized,
      customerGender: normalizeGender(payload.customerGender),
    };

    if (isGasConnected()) {
      try {
        return await callGas<{ order: Order; invoice?: Invoice | null; waDispatch?: WaDispatchStatus }>(
          'createPublicOrder',
          cleanPayload
        );
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }
    return createLocalOrder(cleanPayload, 'WEB', 'Pelanggan Mandiri');
  },

  /* ---------- AUTENTIKASI 2 LANGKAH: WA + KATA SANDI PER USER ---------- */

  async checkLoginAccount(identifier: string): Promise<LoginCheckResult> {
    const cleaned = identifier.trim();
    if (!cleaned) throw new Error('Masukkan nomor WhatsApp terdaftar Anda.');
    if (cleaned !== '.' && !/^\d+$/.test(cleaned)) {
      throw new Error('Nomor WhatsApp hanya boleh berisi angka (tanpa huruf atau tanda baca).');
    }
    if (cleaned !== '.') {
      const check = validateIndonesianMobile(cleaned);
      if (!check.valid) throw new Error(check.error || 'Format nomor WhatsApp tidak sesuai.');
    }

    if (isGasConnected()) {
      try {
        const res = await callGas<LoginCheckResult>('checkLoginAccount', { identifier: cleaned });
        return res;
      } catch (err) {
        if (!(err instanceof GasTransportError)) {
          throw err;
        }
      }
    }

    const db = readLocalDb();
    const lookup = findLocalAccount(db, cleaned);
    if (!lookup.account) {
      throw new Error('Nomor WhatsApp belum terdaftar sebagai admin. Hubungi Pemilik atau Super Admin.');
    }
    if (!lookup.account.isActive) {
      throw new Error('Akun ini sedang dinonaktifkan. Hubungi Pemilik atau Super Admin.');
    }
    const hasPassword = Boolean(db.adminPasswords[lookup.account.id]?.hash);
    return {
      exists: true,
      isActive: true,
      hasPassword,
      displayName: lookup.account.name,
      role: lookup.account.role,
      waNumber: normalizeWa(lookup.account.waNumber),
      isSuperDot: lookup.isSuperDot,
    };
  },

  async setInitialPasswordAndLogin(
    identifier: string,
    password: string,
    confirmPassword: string
  ): Promise<AuthSession> {
    const cleaned = identifier.trim();
    if (!cleaned) throw new Error('Nomor WhatsApp wajib diisi.');
    if (password.length < 6) throw new Error('Kata sandi minimal 6 karakter.');
    if (password !== confirmPassword) throw new Error('Konfirmasi kata sandi tidak cocok.');

    if (isGasConnected()) {
      try {
        const res = await callGas<{ token: string; user: AuthSession['user']; expiresAt?: string }>(
          'setInitialPasswordAndLogin',
          { identifier: cleaned, password, confirmPassword }
        );
        const session: AuthSession = {
          token: res.token,
          user: res.user,
          expiresAt: res.expiresAt,
          mode: 'GAS',
        };
        saveSession(session);
        return session;
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }

    const db = readLocalDb();
    const lookup = findLocalAccount(db, cleaned);
    if (!lookup.account) throw new Error('Akun tidak ditemukan.');
    if (!lookup.account.isActive) throw new Error('Akun sedang dinonaktifkan.');
    if (db.adminPasswords[lookup.account.id]?.hash) {
      throw new Error('Kata sandi akun ini sudah pernah dibuat. Silakan masuk dengan kata sandi Anda.');
    }

    const salt = generateSalt();
    const hash = await hashLocalPassword(password, salt);
    const now = new Date().toISOString();
    db.adminPasswords[lookup.account.id] = { hash, salt };
    db.admins = db.admins.map((a) =>
      a.id === lookup.account!.id ? { ...a, hasPassword: true, lastLogin: now } : a
    );
    pushLocalHistory(
      db,
      { name: lookup.account.name, role: lookup.account.role, waNumber: lookup.account.waNumber },
      'PASSWORD_SET',
      'ADMIN',
      lookup.account.id,
      lookup.account.name,
      `Kata sandi awal dibuat untuk akun ${lookup.account.name} dan berhasil masuk.`,
      'Status kata sandi: Belum diatur → Sudah diatur',
      null,
      { id: lookup.account.id, name: lookup.account.name, role: lookup.account.role }
    );
    writeLocalDb(db);

    const session: AuthSession = {
      token: `LOCAL_${generateSalt()}`,
      user: {
        id: lookup.account.id,
        name: lookup.account.name,
        waNumber: normalizeWa(lookup.account.waNumber),
        role: lookup.account.role,
      },
      expiresAt: new Date(Date.now() + 90 * 24 * 3600000).toISOString(),
      mode: 'LOCAL',
    };
    saveSession(session);
    return session;
  },

  async login(identifier: string, password: string): Promise<AuthSession> {
    const cleaned = identifier.trim();
    if (!cleaned) throw new Error('Masukkan nomor WhatsApp terdaftar Anda.');
    if (!password) throw new Error('Masukkan kata sandi Anda.');

    if (isGasConnected()) {
      try {
        const res = await callGas<{ token: string; user: AuthSession['user']; expiresAt?: string }>('login', {
          identifier: cleaned,
          password,
        });
        const session: AuthSession = {
          token: res.token,
          user: res.user,
          expiresAt: res.expiresAt,
          mode: 'GAS',
        };
        saveSession(session);
        return session;
      } catch (err) {
        if (!(err instanceof GasTransportError)) {
          throw err;
        }
      }
    }

    const db = readLocalDb();
    const lookup = findLocalAccount(db, cleaned);
    if (!lookup.account) {
      throw new Error('Nomor WhatsApp belum terdaftar.');
    }
    if (!lookup.account.isActive) {
      throw new Error('Akun ini sedang dinonaktifkan. Silakan hubungi Pemilik atau Super Admin.');
    }

    const cred = db.adminPasswords[lookup.account.id];
    if (!cred?.hash) {
      throw new Error('Kata sandi belum dibuat untuk akun ini. Silakan buat kata sandi terlebih dahulu.');
    }
    const computed = await hashLocalPassword(password, cred.salt);
    if (computed !== cred.hash) {
      throw new Error('Kata sandi salah. Periksa kembali dan coba lagi.');
    }

    const now = new Date().toISOString();
    db.admins = db.admins.map((a) => (a.id === lookup.account!.id ? { ...a, lastLogin: now } : a));
    pushLocalHistory(
      db,
      { name: lookup.account.name, role: lookup.account.role, waNumber: lookup.account.waNumber },
      'LOGIN',
      'ADMIN',
      lookup.account.id,
      lookup.account.name,
      `${lookup.account.name} masuk ke ruang kerja.`,
      '',
      null,
      null
    );
    writeLocalDb(db);

    const session: AuthSession = {
      token: `LOCAL_${generateSalt()}`,
      user: {
        id: lookup.account.id,
        name: lookup.account.name,
        waNumber: normalizeWa(lookup.account.waNumber),
        role: lookup.account.role,
      },
      expiresAt: new Date(Date.now() + 90 * 24 * 3600000).toISOString(),
      mode: 'LOCAL',
    };
    saveSession(session);
    return session;
  },

  async resetAdminPassword(session: AuthSession, id: string): Promise<void> {
    const isSuper = session.user.role === 'SUPER_ADMIN';
    const isOwner = session.user.role === 'OWNER';
    if (!isSuper && !isOwner) {
      throw new Error('Anda tidak memiliki izin mengatur ulang kata sandi.');
    }
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('resetAdminPassword', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.admins.find((a) => a.id === id);
    if (!target) throw new Error('Akun tidak ditemukan.');
    if (isOwner && target.role !== 'ADMIN') {
      throw new Error('Pemilik hanya dapat mengatur ulang kata sandi akun Admin.');
    }
    delete db.adminPasswords[id];
    db.admins = db.admins.map((a) => (a.id === id ? { ...a, hasPassword: false } : a));
    pushLocalHistory(
      db,
      session.user,
      'PASSWORD_SET',
      'ADMIN',
      id,
      target.name,
      `Mengatur ulang kata sandi akun ${target.name} (pengguna wajib membuat kata sandi baru saat masuk berikutnya).`,
      'Kata sandi: Aktif → Diatur ulang',
      null,
      null
    );
    writeLocalDb(db);
  },

  async verifySession(): Promise<AuthSession | null> {
    const saved = getSavedSession();
    if (!saved) return null;

    if (saved.mode === 'GAS' && isGasConnected()) {
      try {
        const res = await callGas<{ valid: boolean; user: AuthSession['user'] }>('verifySession', {}, saved.token);
        if (res.valid && res.user) {
          const refreshed: AuthSession = { ...saved, user: res.user };
          saveSession(refreshed);
          return refreshed;
        }
        saveSession(null);
        return null;
      } catch (err) {
        if (!navigator.onLine || err instanceof GasTransportError) return saved;
        saveSession(null);
        return null;
      }
    }

    const db = readLocalDb();
    if (saved.user.id !== 'SUPER-ROOT') {
      const found = db.admins.find((a) => a.id === saved.user.id);
      if (!found || !found.isActive) {
        saveSession(null);
        return null;
      }
      const updated: AuthSession = {
        ...saved,
        user: { id: found.id, name: found.name, waNumber: found.waNumber, role: found.role },
      };
      saveSession(updated);
      return updated;
    }
    return saved;
  },

  async logout(): Promise<void> {
    const saved = getSavedSession();
    if (saved && saved.mode === 'GAS' && isGasConnected()) {
      try {
        await callGas('logout', {}, saved.token);
      } catch {
        // abaikan kendala jaringan saat keluar
      }
    }
    saveSession(null);
    localStorage.removeItem(STORAGE_KEYS.ADMIN_CACHE);
  },

  async getAdminBootstrap(session: AuthSession): Promise<AdminBootstrapData> {
    if (session.mode === 'GAS' && isGasConnected()) {
      const res = await callGas<AdminBootstrapData>('getAdminBootstrap', {}, session.token);
      const normalized = normalizeAdminBootstrapPayload(res);
      localStorage.setItem(STORAGE_KEYS.ADMIN_CACHE, JSON.stringify(normalized));
      return normalized;
    }
    const db = readLocalDb();
    const isSuper = session.user.role === 'SUPER_ADMIN';
    const isOwner = session.user.role === 'OWNER';
    const settingsOut: AppSettings = isSuper
      ? {
          ...db.settings,
          liveChatEnabledForAdmin: Boolean(db.settings.liveChatEnabledForAdmin),
        }
      : {
          businessName: db.settings.businessName,
          tagline: db.settings.tagline,
          city: db.settings.city,
          address: db.settings.address,
          whatsappAdmin: db.settings.whatsappAdmin,
          email: db.settings.email,
          operationalHours: db.settings.operationalHours,
          logoDataUrl: db.settings.logoDataUrl,
          stampDataUrl: db.settings.stampDataUrl,
          bankAccounts: db.settings.bankAccounts,
          invoiceFooterNote: db.settings.invoiceFooterNote,
          previewTitle: db.settings.previewTitle || '',
          previewDescription: db.settings.previewDescription || '',
          ogPreviewUrl: db.settings.ogPreviewUrl || '',
          liveChatEnabledForAdmin: Boolean(db.settings.liveChatEnabledForAdmin),
        };
    const visibleAdmins = isSuper
      ? db.admins
      : isOwner
        ? db.admins.filter((a) => a.role === 'ADMIN' || a.role === 'OWNER')
        : db.admins
            .filter((a) => a.isActive)
            .map((a) => ({
              ...a,
              waNumber: '',
            }));
    const res: AdminBootstrapData = {
      user: session.user,
      orders: [...db.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      products: [...db.products].sort((a, b) => a.sortOrder - b.sortOrder),
      categories: [...(db.categories || DEFAULT_CATEGORIES)].sort((a, b) => a.order - b.order),
      units: [...(db.units || DEFAULT_UNITS)].sort((a, b) => a.order - b.order),
      invoices: [...db.invoices].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
      customers: [...db.customers].sort((a, b) => (b.lastOrderAt || b.createdAt).localeCompare(a.lastOrderAt || a.createdAt)),
      leads: [...db.leads].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      broadcastLogs: [...db.broadcastLogs].sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
      broadcastJobs: [...(db.broadcastJobs || [])].sort((a, b) =>
        String(b.startedAt || b.updatedAt).localeCompare(String(a.startedAt || a.updatedAt))
      ),
      expenses: [...(db.expenses || [])].sort((a, b) => {
        const d = String(b.date || '').localeCompare(String(a.date || ''));
        return d !== 0 ? d : String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      }),
      expenseCategories: [...(db.expenseCategories || DEFAULT_EXPENSE_CATEGORIES)].sort((a, b) => a.order - b.order),
      activityHistory: isSuper
        ? [...db.activityHistory].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        : [],
      notifications: [...db.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      settings: settingsOut,
      admins: visibleAdmins,
      fetchedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEYS.ADMIN_CACHE, JSON.stringify(res));
    return res;
  },

  /* ---------- PESANAN ---------- */

  async createAdminOrder(
    session: AuthSession,
    payload: {
      customerName: string;
      customerGender: Gender;
      customerWa: string;
      customerAddress: string;
      items: OrderItem[];
      discountType?: DiscountType;
      discountValue?: number;
      discount?: number;
      paymentStatus?: PaymentStatus;
      dpAmount?: number;
      orderStatus?: OrderStatus;
      notes: string;
    }
  ): Promise<{ order: Order; invoice?: Invoice | null; waDispatch?: WaDispatchStatus }> {
    const waCheck = validateIndonesianMobile(payload.customerWa);
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp pelanggan tidak valid.');
    const calc = computeOrderPricing(payload.items, payload.discountType, payload.discountValue, payload.discount);
    const cleanPayload = {
      ...payload,
      items: calc.items,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      discount: calc.discount,
      customerWa: waCheck.normalized,
      customerGender: normalizeGender(payload.customerGender),
    };

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ order: Order; invoice?: Invoice | null; waDispatch?: WaDispatchStatus }>(
        'createAdminOrder',
        cleanPayload,
        session.token
      );
    }
    return createLocalOrder(cleanPayload, 'ADMIN', session.user.name, session.user);
  },

  async completeOrder(
    session: AuthSession,
    payload: {
      orderId: string;
      items: OrderItem[];
      discountType?: DiscountType;
      discountValue?: number;
      discount?: number;
      notes?: string;
      statusNote?: string;
      invoiceNote?: string;
      notifyWa?: boolean;
    }
  ): Promise<{ order: Order; invoice: Invoice; waNotified?: boolean }> {
    const calc = computeOrderPricing(payload.items, payload.discountType, payload.discountValue, payload.discount);
    const cleanPayload = {
      ...payload,
      items: calc.items,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      discount: calc.discount,
    };

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ order: Order; invoice: Invoice; waNotified?: boolean }>(
        'completeOrder',
        cleanPayload as Record<string, unknown>,
        session.token
      );
    }

    const db = readLocalDb();
    const target = db.orders.find((o) => o.id === payload.orderId);
    if (!target) throw new Error('Pesanan tidak ditemukan.');

    const now = new Date().toISOString();
    const statusNote = (payload.statusNote || 'Pesanan selesai dan nota telah diterbitkan.').trim();
    const nextHistory = [
      ...(target.statusHistory || []),
      {
        status: 'SELESAI' as OrderStatus,
        note: statusNote,
        by: session.user.name,
        at: now,
      },
    ];

    const updatedOrder: Order = {
      ...target,
      items: calc.items,
      totalQty: calc.totalQty,
      grossTotal: calc.grossTotal,
      itemDiscountTotal: calc.itemDiscountTotal,
      subtotal: calc.subtotal,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      discount: calc.discount,
      grandTotal: calc.grandTotal,
      dpAmount: 0,
      paidAmount: calc.grandTotal,
      remainingAmount: 0,
      paymentStatus: 'LUNAS',
      orderStatus: 'SELESAI',
      statusNote,
      statusHistory: nextHistory,
      notes: payload.notes !== undefined ? payload.notes.trim() : target.notes,
      updatedAt: now,
    };

    db.orders = db.orders.map((o) => (o.id === target.id ? updatedOrder : o));

    const prevVersions = db.invoices.filter((inv) => inv.orderId === target.id);
    const nextVersion = prevVersions.reduce((m, i) => Math.max(m, i.version), 0) + 1;
    const invNumber = `${target.orderCode.replace('TP-', 'NOTA-')}-V${nextVersion}`;
    const newInvoice: Invoice = {
      id: `INV-${Date.now().toString(36).toUpperCase()}`,
      invoiceNumber: invNumber,
      orderId: target.id,
      orderCode: target.orderCode,
      version: nextVersion,
      paymentStatus: 'LUNAS',
      customerName: updatedOrder.customerName,
      customerGender: updatedOrder.customerGender,
      customerWa: updatedOrder.customerWa,
      items: updatedOrder.items,
      totalQty: updatedOrder.totalQty,
      grossTotal: updatedOrder.grossTotal,
      itemDiscountTotal: updatedOrder.itemDiscountTotal,
      subtotal: updatedOrder.subtotal,
      discountType: updatedOrder.discountType,
      discountValue: updatedOrder.discountValue,
      discount: updatedOrder.discount,
      grandTotal: updatedOrder.grandTotal,
      paidAmount: updatedOrder.grandTotal,
      remainingAmount: 0,
      issuedAt: now,
      issuedBy: session.user.name,
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'BELUM_DIKIRIM',
      sentAt: '',
      notes: payload.invoiceNote?.trim() || 'Pesanan selesai & terhitung sebagai pemasukan resmi.',
    };

    db.invoices.unshift(newInvoice);
    recalculateLocalCustomerStats(db, updatedOrder.customerWa);

    db.notifications.unshift({
      id: `NTF-${Date.now().toString(36).toUpperCase()}`,
      type: 'PAYMENT_LUNAS',
      title: 'Pesanan Selesai & Nota Terbit',
      message: `${updatedOrder.customerName} (${updatedOrder.orderCode}) — Rp ${updatedOrder.grandTotal.toLocaleString('id-ID')}`,
      refId: updatedOrder.id,
      isRead: false,
      createdAt: now,
    });

    pushLocalHistory(
      db,
      session.user,
      'STATUS_CHANGE',
      'ORDER',
      updatedOrder.id,
      updatedOrder.orderCode,
      `Pesanan ${updatedOrder.orderCode} diselesaikan (${invNumber}) sebesar Rp ${updatedOrder.grandTotal.toLocaleString('id-ID')}.`,
      `Status: ${getOrderStatusMeta(target.orderStatus).label} → Selesai; Total Akhir: Rp ${updatedOrder.grandTotal.toLocaleString('id-ID')}`,
      target,
      updatedOrder
    );

    writeLocalDb(db);
    return { order: updatedOrder, invoice: newInvoice, waNotified: false };
  },

  async updateOrder(
    session: AuthSession,
    payload: Partial<Order> & { id: string; notifyWa?: boolean; issueInvoice?: boolean; invoiceNote?: string }
  ): Promise<{ order: Order; invoice?: Invoice | null; waNotified?: boolean }> {
    if (payload.customerWa) {
      const waCheck = validateIndonesianMobile(payload.customerWa);
      if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp tidak valid.');
      payload = { ...payload, customerWa: waCheck.normalized };
    }
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ order: Order; invoice?: Invoice | null; waNotified?: boolean }>(
        'updateOrder',
        payload as Record<string, unknown>,
        session.token
      );
    }
    const db = readLocalDb();
    let updatedOrder: Order | null = null;
    let beforeOrder: Order | null = null;
    let createdInvoice: Invoice | null = null;
    const pricingChanged =
      (Array.isArray(payload.items) && payload.items.length > 0) ||
      payload.discountType !== undefined ||
      payload.discountValue !== undefined ||
      payload.discount !== undefined;

    db.orders = db.orders.map((o) => {
      if (o.id !== payload.id) return o;
      beforeOrder = { ...o };
      const now = new Date().toISOString();
      const sourceItems = payload.items && payload.items.length > 0 ? payload.items : o.items;
      const calc = computeOrderPricing(
        sourceItems,
        payload.discountType !== undefined ? payload.discountType : o.discountType,
        payload.discountValue !== undefined ? payload.discountValue : o.discountValue,
        payload.discount !== undefined ? payload.discount : o.discount
      );
      const nextStatus = payload.orderStatus ? normalizeOrderStatus(payload.orderStatus) : o.orderStatus;
      const nextNote = payload.statusNote !== undefined ? payload.statusNote : o.statusNote;
      const statusChanged = nextStatus !== o.orderStatus;
      const nextHistory = [...(o.statusHistory || [])];
      if (statusChanged || (payload.statusNote !== undefined && payload.statusNote !== o.statusNote)) {
        nextHistory.push({
          status: nextStatus,
          note: nextNote || `Diperbarui ke ${getOrderStatusMeta(nextStatus).label}`,
          by: session.user.name,
          at: now,
        });
      }

      let nextPaid = o.paidAmount;
      let nextPayStatus: PaymentStatus = o.paymentStatus;
      if (pricingChanged) {
        if (o.paymentStatus === 'LUNAS') {
          nextPaid = calc.grandTotal;
        } else if (nextPaid > calc.grandTotal) {
          nextPaid = calc.grandTotal;
          nextPayStatus = calc.grandTotal > 0 ? 'LUNAS' : 'BELUM_BAYAR';
        } else if (nextPaid > 0 && nextPaid >= calc.grandTotal) {
          nextPayStatus = 'LUNAS';
        }
      }

      updatedOrder = {
        ...o,
        ...payload,
        customerGender:
          payload.customerGender !== undefined ? normalizeGender(payload.customerGender) : o.customerGender,
        customerWa: payload.customerWa ? normalizeWa(payload.customerWa) : o.customerWa,
        orderStatus: nextStatus,
        statusNote: nextNote,
        statusHistory: nextHistory,
        items: calc.items,
        totalQty: calc.totalQty,
        grossTotal: calc.grossTotal,
        itemDiscountTotal: calc.itemDiscountTotal,
        subtotal: calc.subtotal,
        discountType: calc.discountType,
        discountValue: calc.discountValue,
        discount: calc.discount,
        grandTotal: calc.grandTotal,
        paidAmount: nextPaid,
        paymentStatus: nextPayStatus,
        remainingAmount: Math.max(0, calc.grandTotal - nextPaid),
        updatedAt: now,
      };
      return updatedOrder;
    });

    if (!updatedOrder || !beforeOrder) throw new Error('Pesanan tidak ditemukan.');
    const finalOrder: Order = updatedOrder;
    const prevOrder: Order = beforeOrder;

    if (pricingChanged && payload.issueInvoice) {
      const prevVersions = db.invoices.filter((inv) => inv.orderId === finalOrder.id);
      const nextVersion = prevVersions.reduce((m, i) => Math.max(m, i.version), 0) + 1;
      const invNumber = `${finalOrder.orderCode.replace('TP-', 'NOTA-')}-V${nextVersion}`;
      createdInvoice = {
        id: `INV-${Date.now().toString(36).toUpperCase()}`,
        invoiceNumber: invNumber,
        orderId: finalOrder.id,
        orderCode: finalOrder.orderCode,
        version: nextVersion,
        paymentStatus: finalOrder.paymentStatus,
        customerName: finalOrder.customerName,
        customerGender: finalOrder.customerGender,
        customerWa: finalOrder.customerWa,
        items: finalOrder.items,
        totalQty: finalOrder.totalQty,
        grossTotal: finalOrder.grossTotal,
        itemDiscountTotal: finalOrder.itemDiscountTotal,
        subtotal: finalOrder.subtotal,
        discountType: finalOrder.discountType,
        discountValue: finalOrder.discountValue,
        discount: finalOrder.discount,
        grandTotal: finalOrder.grandTotal,
        paidAmount: finalOrder.paidAmount,
        remainingAmount: finalOrder.remainingAmount,
        issuedAt: finalOrder.updatedAt,
        issuedBy: session.user.name,
        driveFileId: '',
        driveFileUrl: '',
        sentStatus: 'BELUM_DIKIRIM',
        sentAt: '',
        notes: payload.invoiceNote?.trim() || 'Pembaruan harga/diskon & potongan pesanan.',
      };
      db.invoices.unshift(createdInvoice);
    }

    recalculateLocalCustomerStats(db, finalOrder.customerWa);
    if (prevOrder.customerWa !== finalOrder.customerWa) {
      recalculateLocalCustomerStats(db, prevOrder.customerWa);
    }

    const diffs: string[] = [];
    if (prevOrder.orderStatus !== finalOrder.orderStatus) {
      diffs.push(
        `Status Pesanan: ${getOrderStatusMeta(prevOrder.orderStatus).label} → ${getOrderStatusMeta(finalOrder.orderStatus).label}`
      );
    }
    if (prevOrder.statusNote !== finalOrder.statusNote && finalOrder.statusNote) {
      diffs.push(`Catatan Tahap: "${prevOrder.statusNote || '-'}" → "${finalOrder.statusNote}"`);
    }
    if (prevOrder.discount !== finalOrder.discount) {
      diffs.push(
        `Diskon/Potongan Total: Rp ${prevOrder.discount.toLocaleString('id-ID')} → Rp ${finalOrder.discount.toLocaleString('id-ID')}`
      );
    }
    if (prevOrder.grandTotal !== finalOrder.grandTotal) {
      diffs.push(`Total: Rp ${prevOrder.grandTotal.toLocaleString('id-ID')} → Rp ${finalOrder.grandTotal.toLocaleString('id-ID')}`);
    }

    pushLocalHistory(
      db,
      session.user,
      prevOrder.orderStatus !== finalOrder.orderStatus ? 'STATUS_CHANGE' : 'UPDATE',
      'ORDER',
      finalOrder.id,
      finalOrder.orderCode,
      prevOrder.orderStatus !== finalOrder.orderStatus
        ? `Status pesanan ${finalOrder.orderCode} diubah menjadi ${getOrderStatusMeta(finalOrder.orderStatus).label}.`
        : `Data pesanan ${finalOrder.orderCode} diperbarui.`,
      diffs.join('; ') || 'Perubahan rincian pesanan',
      prevOrder,
      finalOrder
    );

    writeLocalDb(db);
    return { order: finalOrder, invoice: createdInvoice, waNotified: false };
  },

  async updateOrderPayment(
    session: AuthSession,
    payload: { orderId: string; paymentStatus: PaymentStatus; paidAmount: number; note?: string }
  ): Promise<{ order: Order; invoice: Invoice }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ order: Order; invoice: Invoice }>('updateOrderPayment', payload, session.token);
    }
    const db = readLocalDb();
    const target = db.orders.find((o) => o.id === payload.orderId);
    if (!target) throw new Error('Pesanan tidak ditemukan.');

    const paidAmount =
      payload.paymentStatus === 'LUNAS'
        ? target.grandTotal
        : payload.paymentStatus === 'DP'
          ? Math.min(target.grandTotal, Math.max(0, Number(payload.paidAmount || 0)))
          : 0;
    const remainingAmount = Math.max(0, target.grandTotal - paidAmount);
    const now = new Date().toISOString();

    const updatedOrder: Order = {
      ...target,
      paymentStatus: payload.paymentStatus,
      dpAmount: payload.paymentStatus === 'DP' ? paidAmount : target.dpAmount,
      paidAmount,
      remainingAmount,
      updatedAt: now,
    };

    db.orders = db.orders.map((o) => (o.id === target.id ? updatedOrder : o));

    const prevVersions = db.invoices.filter((inv) => inv.orderId === target.id);
    const nextVersion = prevVersions.reduce((m, i) => Math.max(m, i.version), 0) + 1;
    const invNumber = `${target.orderCode.replace('TP-', 'NOTA-')}-V${nextVersion}`;
    const defaultNote =
      payload.paymentStatus === 'LUNAS'
        ? 'Nota Pelunasan (Lunas) diterbitkan.'
        : payload.paymentStatus === 'DP'
          ? 'Nota Uang Muka (DP) diperbarui.'
          : 'Nota diperbarui ke status Belum Bayar.';

    const newInvoice: Invoice = {
      id: `INV-${Date.now().toString(36).toUpperCase()}`,
      invoiceNumber: invNumber,
      orderId: target.id,
      orderCode: target.orderCode,
      version: nextVersion,
      paymentStatus: payload.paymentStatus,
      customerName: updatedOrder.customerName,
      customerGender: updatedOrder.customerGender,
      customerWa: updatedOrder.customerWa,
      items: updatedOrder.items,
      totalQty: updatedOrder.totalQty,
      grossTotal: updatedOrder.grossTotal,
      itemDiscountTotal: updatedOrder.itemDiscountTotal,
      subtotal: updatedOrder.subtotal,
      discountType: updatedOrder.discountType,
      discountValue: updatedOrder.discountValue,
      discount: updatedOrder.discount,
      grandTotal: updatedOrder.grandTotal,
      paidAmount: updatedOrder.paidAmount,
      remainingAmount: updatedOrder.remainingAmount,
      issuedAt: now,
      issuedBy: session.user.name,
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'BELUM_DIKIRIM',
      sentAt: '',
      notes: payload.note?.trim() || defaultNote,
    };

    db.invoices.unshift(newInvoice);
    db.notifications.unshift({
      id: `NTF-${Date.now().toString(36).toUpperCase()}`,
      type: payload.paymentStatus === 'LUNAS' ? 'PAYMENT_LUNAS' : 'PAYMENT_UPDATE',
      title: `Status Pembayaran: ${
        payload.paymentStatus === 'LUNAS' ? 'Lunas' : payload.paymentStatus === 'DP' ? 'DP' : 'Belum Bayar'
      }`,
      message: `${updatedOrder.customerName} (${updatedOrder.orderCode}) — ${invNumber}`,
      refId: updatedOrder.id,
      isRead: false,
      createdAt: now,
    });
    pushLocalHistory(
      db,
      session.user,
      'PAYMENT_UPDATE',
      'ORDER',
      updatedOrder.id,
      updatedOrder.orderCode,
      `Pembayaran ${updatedOrder.orderCode} diperbarui (${target.paymentStatus} → ${payload.paymentStatus}) & terbit ${invNumber}.`,
      `Pembayaran: ${target.paymentStatus} → ${payload.paymentStatus}; Dibayar: Rp ${target.paidAmount.toLocaleString('id-ID')} → Rp ${paidAmount.toLocaleString('id-ID')}`,
      target,
      updatedOrder
    );
    writeLocalDb(db);
    return { order: updatedOrder, invoice: newInvoice };
  },

  async deleteOrder(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteOrder', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.orders.find((o) => o.id === id);
    db.orders = db.orders.filter((o) => o.id !== id);
    if (target) {
      recalculateLocalCustomerStats(db, target.customerWa);
      pushLocalHistory(
        db,
        session.user,
        'DELETE',
        'ORDER',
        target.id,
        target.orderCode,
        `Menghapus pesanan ${target.orderCode} atas nama ${target.customerName}.`,
        'Data pesanan dihapus (rekaman lengkap tersimpan pada riwayat ini).',
        target,
        null
      );
    }
    writeLocalDb(db);
  },

  /* ---------- PRODUK, KATEGORI & SATUAN ---------- */

  async saveProduct(
    session: AuthSession,
    product: Partial<Product> & { imageDataUrl?: string; clearImage?: boolean }
  ): Promise<{ product: Product }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ product: Product }>('saveProduct', product as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const now = new Date().toISOString();
    const id = product.id?.trim() || `PRD-${Date.now().toString(36).toUpperCase()}`;
    const existing = db.products.find((p) => p.id === id);

    let nextCode = (product.code || existing?.code || '').trim().toUpperCase();
    if (!nextCode) {
      const maxNum = db.products.reduce((mx, p) => {
        const m = String(p.code || '').match(/BRG-(\d+)/i);
        return m && m[1] ? Math.max(mx, Number(m[1])) : mx;
      }, 0);
      nextCode = `BRG-${String(Math.max(maxNum + 1, db.products.length + 1)).padStart(3, '0')}`;
    }

    let nextImageUrl = existing?.imageUrl || '';
    let nextImageFileId = existing?.imageFileId || '';
    if (product.clearImage) {
      nextImageUrl = '';
      nextImageFileId = '';
    } else if (product.imageDataUrl && product.imageDataUrl.startsWith('data:image/')) {
      nextImageUrl = product.imageDataUrl;
      nextImageFileId = nextImageFileId || `local-${id}`;
    } else if (product.imageUrl !== undefined) {
      nextImageUrl = product.imageUrl;
      if (product.imageFileId !== undefined) nextImageFileId = product.imageFileId;
    }

    const saved: Product = {
      id,
      code: nextCode,
      name: (product.name || '').trim(),
      category: (product.category || 'Souvenir Custom').trim(),
      unit: (product.unit || 'pcs').trim(),
      basePrice: Math.max(0, Number(product.basePrice || 0)),
      variants: product.variants || [],
      addons: Array.isArray(product.addons)
        ? product.addons
            .filter((a) => String(a.name || '').trim())
            .map((a, idx) => ({
              id: String(a.id || `ADD-${idx + 1}`).trim(),
              name: String(a.name || '').trim(),
              unit: String(a.unit || 'pcs').trim() || 'pcs',
              price: Math.max(0, Math.round(Number(a.price || 0))),
            }))
        : existing?.addons || [],
      minOrder: Math.max(1, Number(product.minOrder || 1)),
      leadTime: (product.leadTime || '1-2 Hari Kerja').trim(),
      description: (product.description || '').trim(),
      imageKey: product.imageKey || 'souvenir',
      imageUrl: nextImageUrl,
      imageFileId: nextImageFileId,
      isActive: product.isActive !== false,
      sortOrder: Number(product.sortOrder ?? (existing ? existing.sortOrder : db.products.length + 1)),
      updatedAt: now,
    };
    db.products = existing ? db.products.map((p) => (p.id === id ? saved : p)) : [...db.products, saved];
    pushLocalHistory(
      db,
      session.user,
      existing ? 'UPDATE' : 'CREATE',
      'PRODUCT',
      saved.id,
      saved.name,
      existing ? `Memperbarui produk ${saved.name}.` : `Menambahkan produk baru ${saved.name}.`,
      existing
        ? `Harga Dasar: Rp ${existing.basePrice.toLocaleString('id-ID')} → Rp ${saved.basePrice.toLocaleString('id-ID')}; Aktif: ${existing.isActive ? 'Ya' : 'Tidak'} → ${saved.isActive ? 'Ya' : 'Tidak'}`
        : `Harga Dasar: Rp ${saved.basePrice.toLocaleString('id-ID')} / ${saved.unit}`,
      existing || null,
      saved
    );
    writeLocalDb(db);
    return { product: saved };
  },

  async deleteProduct(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteProduct', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.products.find((p) => p.id === id);
    db.products = db.products.filter((p) => p.id !== id);
    if (target) {
      pushLocalHistory(
        db,
        session.user,
        'DELETE',
        'PRODUCT',
        target.id,
        target.name,
        `Menghapus produk ${target.name}.`,
        'Produk dihapus (rekaman lengkap tersimpan di riwayat ini).',
        target,
        null
      );
    }
    writeLocalDb(db);
  },

  async saveCatalogTaxonomy(
    session: AuthSession,
    payload: {
      categories: CatalogCategoryItem[];
      units: CatalogUnitItem[];
      renameCategoryMap?: Record<string, string>;
      renameUnitMap?: Record<string, string>;
    }
  ): Promise<{ ok: boolean; categories: CatalogCategoryItem[]; units: CatalogUnitItem[] }> {
    const cleanCategories = payload.categories
      .map((c, idx) => ({ id: c.id || `cat-${idx + 1}`, name: c.name.trim(), order: idx + 1 }))
      .filter((c) => Boolean(c.name));
    const cleanUnits = payload.units
      .map((u, idx) => ({ id: u.id || `unit-${idx + 1}`, name: u.name.trim(), order: idx + 1 }))
      .filter((u) => Boolean(u.name));

    if (cleanCategories.length === 0) throw new Error('Minimal satu kategori barang wajib tersedia.');
    if (cleanUnits.length === 0) throw new Error('Minimal satu satuan barang wajib tersedia.');

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; categories: CatalogCategoryItem[]; units: CatalogUnitItem[] }>(
        'saveCatalogTaxonomy',
        {
          categories: cleanCategories,
          units: cleanUnits,
          renameCategoryMap: payload.renameCategoryMap || {},
          renameUnitMap: payload.renameUnitMap || {},
        },
        session.token
      );
    }

    const db = readLocalDb();
    db.categories = cleanCategories;
    db.units = cleanUnits;

    const rCat = payload.renameCategoryMap || {};
    const rUnit = payload.renameUnitMap || {};
    if (Object.keys(rCat).length > 0 || Object.keys(rUnit).length > 0) {
      const now = new Date().toISOString();
      db.products = db.products.map((p) => ({
        ...p,
        category: rCat[p.category] ? rCat[p.category].trim() : p.category,
        unit: rUnit[p.unit] ? rUnit[p.unit].trim() : p.unit,
        updatedAt: rCat[p.category] || rUnit[p.unit] ? now : p.updatedAt,
      }));
    }

    pushLocalHistory(
      db,
      session.user,
      'SETTINGS',
      'PRODUCT',
      'TAXONOMY',
      'Kategori & Satuan Barang',
      `Memperbarui daftar & urutan ${cleanCategories.length} kategori serta ${cleanUnits.length} satuan.`,
      `Kategori: ${cleanCategories.map((c) => c.name).join(', ')}`,
      null,
      { categories: cleanCategories, units: cleanUnits }
    );
    writeLocalDb(db);
    return { ok: true, categories: cleanCategories, units: cleanUnits };
  },

  /* ---------- PELANGGAN (CUSTOMERS) ---------- */

  async saveCustomer(session: AuthSession, customer: Partial<Customer>): Promise<{ customer: Customer }> {
    const waCheck = validateIndonesianMobile(customer.waNumber || '');
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp pelanggan tidak valid.');
    const cleanPayload = {
      ...customer,
      waNumber: waCheck.normalized,
      gender: normalizeGender(customer.gender),
    };

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ customer: Customer }>('saveCustomer', cleanPayload as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const duplicate = db.customers.find((c) => normalizeWa(c.waNumber) === waCheck.normalized && c.id !== customer.id);
    if (duplicate) {
      throw new Error(`Nomor WhatsApp ${waCheck.normalized} sudah terdaftar pada pelanggan ${duplicate.name}.`);
    }

    const existing = customer.id ? db.customers.find((c) => c.id === customer.id) : undefined;
    const now = new Date().toISOString();

    // Pastikan tidak ganda di Calon Pelanggan
    const matchingLead = db.leads.find((l) => normalizeWa(l.waNumber) === waCheck.normalized);
    if (matchingLead) {
      db.leads = db.leads.filter((l) => l.id !== matchingLead.id);
    }

    const saved: Customer = {
      id: existing?.id || `CST-${Date.now().toString(36).toUpperCase()}`,
      name: (customer.name || existing?.name || 'Pelanggan').trim(),
      gender: normalizeGender(customer.gender) || existing?.gender || '',
      waNumber: waCheck.normalized,
      address: (customer.address ?? existing?.address ?? '').trim(),
      completedOrderCount: existing?.completedOrderCount ?? 0,
      totalOrderCount: existing?.totalOrderCount ?? 0,
      totalSpent: existing?.totalSpent ?? 0,
      broadcastCount: Math.max(existing?.broadcastCount ?? 0, matchingLead?.broadcastCount ?? 0),
      lastBroadcastAt: existing?.lastBroadcastAt || matchingLead?.lastBroadcastAt || '',
      lastOrderAt: existing?.lastOrderAt || '',
      notes: (customer.notes ?? existing?.notes ?? '').trim(),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    db.customers = existing ? db.customers.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...db.customers];
    recalculateLocalCustomerStats(db, saved.waNumber);

    pushLocalHistory(
      db,
      session.user,
      existing ? 'UPDATE' : 'CREATE',
      'CUSTOMER',
      saved.id,
      `${saved.name} (${saved.waNumber})`,
      existing ? `Memperbarui data pelanggan ${saved.name}.` : `Menambahkan pelanggan ${saved.name}.`,
      existing
        ? `Nama: ${existing.name} → ${saved.name}; Jenis Kelamin: ${formatGenderLabel(existing.gender)} → ${formatGenderLabel(saved.gender)}; WA: ${existing.waNumber} → ${saved.waNumber}`
        : `WA: ${saved.waNumber}; Jenis Kelamin: ${formatGenderLabel(saved.gender)}`,
      existing || null,
      saved
    );
    writeLocalDb(db);
    return { customer: saved };
  },

  async deleteCustomer(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteCustomer', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.customers.find((c) => c.id === id);
    db.customers = db.customers.filter((c) => c.id !== id);
    if (target) {
      pushLocalHistory(
        db,
        session.user,
        'DELETE',
        'CUSTOMER',
        target.id,
        `${target.name} (${target.waNumber})`,
        `Menghapus pelanggan ${target.name} (${target.waNumber}).`,
        'Data pelanggan dihapus (rekaman lengkap tersimpan di riwayat ini).',
        target,
        null
      );
    }
    writeLocalDb(db);
  },

  /* ---------- CALON PELANGGAN (LEADS) ---------- */

  async saveLead(session: AuthSession, lead: Partial<Lead>): Promise<{ lead: Lead }> {
    const waCheck = validateIndonesianMobile(lead.waNumber || '');
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp calon pelanggan tidak valid.');
    const cleanPayload = {
      ...lead,
      waNumber: waCheck.normalized,
      gender: normalizeGender(lead.gender),
    };

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ lead: Lead }>('saveLead', cleanPayload as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();

    // Larangan status ganda: jika sudah Pelanggan, tolak masuk ke Calon Pelanggan
    const existingCustomer = db.customers.find((c) => normalizeWa(c.waNumber) === waCheck.normalized);
    if (existingCustomer) {
      throw new Error(
        `Nomor ${waCheck.normalized} sudah berstatus Pelanggan atas nama ${existingCustomer.name}. Satu nomor hanya boleh berstatus Pelanggan atau Calon Pelanggan.`
      );
    }

    const duplicate = db.leads.find((l) => normalizeWa(l.waNumber) === waCheck.normalized && l.id !== lead.id);
    if (duplicate) {
      throw new Error(`Nomor WhatsApp ${waCheck.normalized} sudah terdaftar di Calon Pelanggan atas nama ${duplicate.name}.`);
    }

    const existing = lead.id ? db.leads.find((l) => l.id === lead.id) : undefined;
    const now = new Date().toISOString();
    const saved: Lead = {
      id: existing?.id || `LD-${Date.now().toString(36).toUpperCase()}`,
      name: (lead.name || 'Calon Pelanggan').trim(),
      gender: normalizeGender(lead.gender),
      waNumber: waCheck.normalized,
      category: (lead.category || 'Calon Pelanggan').trim(),
      source: (lead.source || existing?.source || 'Input Manual').trim(),
      notes: (lead.notes || '').trim(),
      broadcastCount: existing?.broadcastCount ?? Number(lead.broadcastCount || 0),
      lastBroadcastAt: existing?.lastBroadcastAt || lead.lastBroadcastAt || '',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    db.leads = existing ? db.leads.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...db.leads];
    pushLocalHistory(
      db,
      session.user,
      existing ? 'UPDATE' : 'CREATE',
      'LEAD',
      saved.id,
      `${saved.name} (${saved.waNumber})`,
      existing ? `Memperbarui calon pelanggan ${saved.name}.` : `Menambahkan calon pelanggan ${saved.name}.`,
      existing
        ? `Nama: ${existing.name} → ${saved.name}; Jenis Kelamin: ${formatGenderLabel(existing.gender)} → ${formatGenderLabel(saved.gender)}; WA: ${existing.waNumber} → ${saved.waNumber}`
        : `WA: ${saved.waNumber}; Jenis Kelamin: ${formatGenderLabel(saved.gender)}; Sumber: ${saved.source}`,
      existing || null,
      saved
    );
    writeLocalDb(db);
    return { lead: saved };
  },

  async bulkSaveLeads(
    session: AuthSession,
    leads: Array<{ name: string; gender?: Gender | string; waNumber: string; category?: string; notes?: string }>,
    category: string,
    source = 'Tambah Massal'
  ): Promise<BulkSaveLeadsResult> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<BulkSaveLeadsResult>('bulkSaveLeads', { leads, category, source }, session.token);
    }
    const db = readLocalDb();
    const leadSeen = new Set(db.leads.map((l) => normalizeWa(l.waNumber)));
    const customerSeen = new Set(db.customers.map((c) => normalizeWa(c.waNumber)));
    const added: Lead[] = [];
    let skippedDuplicate = 0;
    let skippedExistingCustomer = 0;
    let skippedInvalid = 0;
    const now = new Date().toISOString();

    for (const item of leads) {
      const waCheck = validateIndonesianMobile(item.waNumber);
      if (!waCheck.valid) {
        skippedInvalid++;
        continue;
      }
      const wa = waCheck.normalized;
      if (customerSeen.has(wa)) {
        skippedExistingCustomer++;
        continue;
      }
      if (leadSeen.has(wa)) {
        skippedDuplicate++;
        continue;
      }
      leadSeen.add(wa);
      added.push({
        id: `LD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        name: (item.name || 'Calon Pelanggan').trim(),
        gender: normalizeGender(item.gender),
        waNumber: wa,
        category: item.category || category || 'Calon Pelanggan',
        source,
        notes: item.notes || '',
        broadcastCount: 0,
        lastBroadcastAt: '',
        createdAt: now,
        updatedAt: now,
      });
    }

    db.leads = [...added, ...db.leads];
    const skipped = skippedDuplicate + skippedExistingCustomer + skippedInvalid;
    pushLocalHistory(
      db,
      session.user,
      'CREATE',
      'LEAD',
      `BULK-${Date.now().toString(36)}`,
      `Import ${added.length} Calon Pelanggan`,
      `Menambahkan ${added.length} calon pelanggan lewat ${source}.`,
      `Berhasil: ${added.length}; Sudah Pelanggan: ${skippedExistingCustomer}; Duplikat: ${skippedDuplicate}; Nomor tidak valid: ${skippedInvalid}`,
      null,
      { addedCount: added.length, skippedExistingCustomer, skippedDuplicate, skippedInvalid }
    );
    writeLocalDb(db);
    return { added, skipped, skippedDuplicate, skippedExistingCustomer, skippedInvalid };
  },

  async deleteLead(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteLead', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.leads.find((l) => l.id === id);
    db.leads = db.leads.filter((l) => l.id !== id);
    if (target) {
      pushLocalHistory(
        db,
        session.user,
        'DELETE',
        'LEAD',
        target.id,
        `${target.name} (${target.waNumber})`,
        `Menghapus calon pelanggan ${target.name} (${target.waNumber}).`,
        'Data calon pelanggan dihapus (rekaman lengkap tersimpan di riwayat ini).',
        target,
        null
      );
    }
    writeLocalDb(db);
  },

  /* ---------- NOTA, WHATSAPP & SIARAN ---------- */

  async markInvoiceSent(session: AuthSession, invoiceId: string, channel: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('markInvoiceSent', { invoiceId, channel }, session.token);
      return;
    }
    const db = readLocalDb();
    const now = new Date().toISOString();
    db.invoices = db.invoices.map((inv) =>
      inv.id === invoiceId ? { ...inv, sentStatus: channel, sentAt: now } : inv
    );
    writeLocalDb(db);
  },

  async recordManualBroadcast(
    session: AuthSession,
    payload: { waNumber: string; name?: string; audience?: 'CUSTOMER' | 'PROSPECT' }
  ): Promise<void> {
    const waCheck = validateIndonesianMobile(payload.waNumber);
    if (!waCheck.valid) return;
    if (session.mode === 'GAS' && isGasConnected()) {
      try {
        await callGas(
          'recordManualBroadcast',
          { waNumber: waCheck.normalized, name: payload.name || '', audience: payload.audience || '' },
          session.token
        );
        return;
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }
    const db = readLocalDb();
    incrementLocalBroadcastForWa(db, waCheck.normalized);
    pushLocalHistory(
      db,
      session.user,
      'BROADCAST',
      'BROADCAST',
      waCheck.normalized,
      payload.name || waCheck.normalized,
      `Pesan massal manual via WhatsApp ke ${payload.name || waCheck.normalized} (${waCheck.normalized}).`,
      'Hitungan pesan massal kontak bertambah +1',
      null,
      { waNumber: waCheck.normalized, audience: payload.audience || '' }
    );
    writeLocalDb(db);
  },

  async sendWhatsApp(
    session: AuthSession,
    payload: {
      targetWa: string;
      message: string;
      mediaUrl?: string;
      mediaBase64?: string;
      mediaFilename?: string;
      mediaMimetype?: string;
      invoiceId?: string;
      isBroadcast?: boolean;
    }
  ): Promise<{
    ok: boolean;
    gatewayNotConfigured?: boolean;
    error?: string;
    info?: string;
    messageId?: string;
    waStatus?: string;
  }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      const url = getGasUrl();
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'sendWhatsApp', token: session.token, data: payload }),
      });
      return (await resp.json()) as {
        ok: boolean;
        gatewayNotConfigured?: boolean;
        error?: string;
        info?: string;
        messageId?: string;
        waStatus?: string;
      };
    }

    const db = readLocalDb();
    const isWapiReady =
      db.settings.waGatewayProvider === 'wapisender' &&
      Boolean(db.settings.waGatewayToken && db.settings.waDeviceKey);
    const isOtherReady =
      Boolean(db.settings.waGatewayProvider && db.settings.waGatewayProvider !== 'none' && db.settings.waGatewayProvider !== 'wapisender') &&
      Boolean(db.settings.waGatewayUrl && db.settings.waGatewayToken);

    if (!isWapiReady && !isOtherReady) {
      return {
        ok: false,
        gatewayNotConfigured: true,
        error:
          session.user.role === 'SUPER_ADMIN'
            ? 'Koneksi WapiSender belum lengkap atau belum terhubung ke GAS Web App. Lengkapi API Key & Device Key di menu Pengaturan.'
            : 'Pengiriman otomatis belum diaktifkan. Gunakan tombol Buka WhatsApp untuk mengirim pesan secara langsung.',
      };
    }
    if (payload.invoiceId) {
      await this.markInvoiceSent(session, payload.invoiceId, 'TERKIRIM_WA_APP');
    }
    if (payload.isBroadcast) {
      incrementLocalBroadcastForWa(db, payload.targetWa);
      writeLocalDb(db);
    }
    return { ok: true, info: 'Pesan berhasil dikirim.' };
  },

  /* ---------- WAPISENDER DEVICE, QR, PAIRING, VALIDASI & TES ---------- */

  async wapiDeviceStatus(
    session: AuthSession,
    overrides?: { waGatewayUrl?: string; waGatewayToken?: string; waDeviceKey?: string }
  ): Promise<WapiDeviceStatusResponse> {
    if (session.mode !== 'GAS' || !isGasConnected()) {
      throw new Error(
        session.user.role === 'SUPER_ADMIN'
          ? 'Hubungkan layanan GAS Web App terlebih dahulu agar WapiSender dapat diakses secara aman melalui server.'
          : 'Layanan WhatsApp otomatis belum aktif saat ini.'
      );
    }
    return callGas<WapiDeviceStatusResponse>('wapiDeviceStatus', overrides || {}, session.token);
  },

  async wapiConnectQr(
    session: AuthSession,
    overrides?: { waGatewayUrl?: string; waGatewayToken?: string; waDeviceKey?: string }
  ): Promise<{
    ok: boolean;
    code: string;
    qrType?: 'text' | 'image';
    alreadyConnected?: boolean;
    duration: number;
    qrDebug?: {
      host?: string;
      path?: string;
      isInternalUrl?: boolean;
      httpStatus?: number;
      contentType?: string;
      fetchError?: string;
      dataKeys?: string[];
    } | null;
    message?: string;
  }> {
    if (session.mode !== 'GAS' || !isGasConnected()) {
      throw new Error(
        session.user.role === 'SUPER_ADMIN'
          ? 'Hubungkan layanan GAS Web App terlebih dahulu untuk memuat QR Code WapiSender.'
          : 'Layanan WhatsApp otomatis belum aktif saat ini.'
      );
    }
    return callGas<{
      ok: boolean;
      code: string;
      qrType?: 'text' | 'image';
      alreadyConnected?: boolean;
      duration: number;
      qrDebug?: {
        host?: string;
        path?: string;
        isInternalUrl?: boolean;
        httpStatus?: number;
        contentType?: string;
        fetchError?: string;
        dataKeys?: string[];
      } | null;
      message?: string;
    }>(
      'wapiConnectQr',
      overrides || {},
      session.token
    );
  },

  async wapiPairCode(
    session: AuthSession,
    phone: string,
    overrides?: { waGatewayUrl?: string; waGatewayToken?: string; waDeviceKey?: string }
  ): Promise<{ ok: boolean; code: string; phone: string; message?: string }> {
    if (session.mode !== 'GAS' || !isGasConnected()) {
      throw new Error(
        session.user.role === 'SUPER_ADMIN'
          ? 'Hubungkan layanan GAS Web App terlebih dahulu untuk meminta Pairing Code WapiSender.'
          : 'Layanan WhatsApp otomatis belum aktif saat ini.'
      );
    }
    const waCheck = validateIndonesianMobile(phone);
    if (!waCheck.valid) throw new Error(waCheck.error || 'Format nomor WhatsApp perangkat tidak valid.');
    return callGas<{ ok: boolean; code: string; phone: string; message?: string }>(
      'wapiPairCode',
      { ...(overrides || {}), phone: waCheck.normalized },
      session.token
    );
  },

  async wapiDisconnect(
    session: AuthSession,
    overrides?: { waGatewayUrl?: string; waGatewayToken?: string; waDeviceKey?: string }
  ): Promise<{ ok: boolean; message?: string }> {
    if (session.mode !== 'GAS' || !isGasConnected()) {
      throw new Error(
        session.user.role === 'SUPER_ADMIN'
          ? 'Hubungkan layanan GAS Web App terlebih dahulu untuk memutuskan perangkat WapiSender.'
          : 'Layanan WhatsApp otomatis belum aktif saat ini.'
      );
    }
    return callGas<{ ok: boolean; message?: string }>('wapiDisconnect', overrides || {}, session.token);
  },

  async wapiValidateNumbers(
    session: AuthSession,
    phones: string[],
    overrides?: { waGatewayUrl?: string; waGatewayToken?: string; waDeviceKey?: string }
  ): Promise<{ ok: boolean; results: WapiValidationItem[]; message?: string }> {
    if (session.mode !== 'GAS' || !isGasConnected()) {
      throw new Error(
        session.user.role === 'SUPER_ADMIN'
          ? 'Hubungkan layanan GAS Web App dan lengkapi kredensial WapiSender untuk validasi nomor WA.'
          : 'Layanan pengecekan nomor WhatsApp aktif belum terhubung.'
      );
    }
    return callGas<{ ok: boolean; results: WapiValidationItem[]; message?: string }>(
      'wapiValidateNumbers',
      { ...(overrides || {}), phones },
      session.token
    );
  },

  async wapiSendTest(
    session: AuthSession,
    payload: {
      targetWa: string;
      message?: string;
      waGatewayUrl?: string;
      waGatewayToken?: string;
      waDeviceKey?: string;
    }
  ): Promise<{ ok: boolean; messageId?: string; waStatus?: string; info?: string; error?: string }> {
    if (session.mode !== 'GAS' || !isGasConnected()) {
      throw new Error('Hubungkan layanan GAS Web App terlebih dahulu untuk mengirim pesan tes WapiSender.');
    }
    const waCheck = validateIndonesianMobile(payload.targetWa);
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp tujuan tidak valid.');
    return callGas<{ ok: boolean; messageId?: string; waStatus?: string; info?: string; error?: string }>(
      'wapiSendTest',
      { ...payload, targetWa: waCheck.normalized },
      session.token
    );
  },

  async logBroadcastLocal(
    session: AuthSession,
    payload: {
      audience: 'CUSTOMER' | 'PROSPECT';
      targetCount: number;
      successCount: number;
      failedCount: number;
      templatePreview: string;
    }
  ): Promise<BroadcastLog> {
    const db = readLocalDb();
    const now = new Date().toISOString();
    const log: BroadcastLog = {
      id: `BC-${Date.now().toString(36).toUpperCase()}`,
      audience: payload.audience,
      targetCount: payload.targetCount,
      successCount: payload.successCount,
      failedCount: payload.failedCount,
      templatePreview: payload.templatePreview.slice(0, 220),
      sentBy: session.user.name,
      sentAt: now,
    };
    db.broadcastLogs.unshift(log);
    db.notifications.unshift({
      id: `NTF-${Date.now().toString(36).toUpperCase()}`,
      type: 'BROADCAST',
      title: `Pesan Massal ${payload.audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}`,
      message: `${payload.successCount} berhasil, ${payload.failedCount} gagal dari ${payload.targetCount} penerima.`,
      refId: log.id,
      isRead: false,
      createdAt: now,
    });
    pushLocalHistory(
      db,
      session.user,
      'BROADCAST',
      'BROADCAST',
      log.id,
      `Pesan Massal ${payload.audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}`,
      `Mengirim pesan massal ke ${payload.targetCount} kontak (${payload.successCount} berhasil, ${payload.failedCount} gagal).`,
      payload.templatePreview.slice(0, 120),
      null,
      log
    );
    writeLocalDb(db);
    return log;
  },

  /* ---------- LIVE CHAT WHATSAPP BERSAMA (TEAM INBOX) ---------- */

  async getLiveChats(
    session: AuthSession,
    limit = 600
  ): Promise<{ ok: boolean; messages: LiveChatMessage[]; chatMeta: LiveChatMeta[]; waReady: boolean; fetchedAt: string }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      const res = await callGas<{
        ok: boolean;
        messages: LiveChatMessage[];
        chatMeta?: LiveChatMeta[];
        waReady: boolean;
        fetchedAt: string;
      }>('getLiveChats', { limit }, session.token);
      return {
        ...res,
        chatMeta: Array.isArray(res.chatMeta) ? res.chatMeta : [],
      };
    }
    const db = readLocalDb();
    if (session.user.role !== 'SUPER_ADMIN' && !db.settings.liveChatEnabledForAdmin) {
      throw new Error('Menu Live Chat sedang dinonaktifkan oleh Super Admin.');
    }
    const waReady = Boolean(
      (db.settings.waGatewayProvider === 'wapisender' && db.settings.waGatewayToken && db.settings.waDeviceKey) ||
        (db.settings.waGatewayProvider &&
          db.settings.waGatewayProvider !== 'none' &&
          db.settings.waGatewayProvider !== 'wapisender' &&
          db.settings.waGatewayUrl &&
          db.settings.waGatewayToken)
    );
    const messages = [...(db.liveChats || [])]
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
      .slice(-limit);
    return {
      ok: true,
      messages,
      chatMeta: db.liveChatMeta || [],
      waReady,
      fetchedAt: new Date().toISOString(),
    };
  },

  async sendLiveChatReply(
    session: AuthSession,
    payload: {
      phone: string;
      message: string;
      pushName?: string;
      mediaBase64?: string;
      mediaFilename?: string;
      mediaMimetype?: string;
    }
  ): Promise<{ ok: boolean; chatMessage: LiveChatMessage; chatMeta?: LiveChatMeta; messageId?: string }> {
    const waCheck = validateIndonesianMobile(payload.phone);
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp tidak valid.');
    const cleanedMsg = (payload.message || '').trim();
    const hasMedia = Boolean(payload.mediaBase64);
    if (!cleanedMsg && !hasMedia) throw new Error('Isi pesan atau lampiran tidak boleh kosong.');

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; chatMessage: LiveChatMessage; chatMeta?: LiveChatMeta; messageId?: string }>(
        'sendLiveChatReply',
        {
          phone: waCheck.normalized,
          message: cleanedMsg,
          pushName: payload.pushName || '',
          mediaBase64: payload.mediaBase64 || '',
          mediaFilename: payload.mediaFilename || '',
          mediaMimetype: payload.mediaMimetype || '',
        },
        session.token
      );
    }

    const db = readLocalDb();
    if (session.user.role !== 'SUPER_ADMIN' && !db.settings.liveChatEnabledForAdmin) {
      throw new Error('Menu Live Chat sedang dinonaktifkan oleh Super Admin.');
    }
    const now = new Date().toISOString();
    const msgObj: LiveChatMessage = {
      id: `WOUT-${Date.now().toString(36).toUpperCase()}`,
      receivedAt: now,
      direction: 'OUT',
      phone: waCheck.normalized,
      pushName: payload.pushName || '',
      message: cleanedMsg || (payload.mediaFilename ? `[Lampiran: ${payload.mediaFilename}]` : '[Lampiran Media]'),
      sentBy: session.user.name,
      eventType: hasMedia ? (String(payload.mediaMimetype || '').startsWith('image/') ? 'image' : 'document') : 'message',
      mediaUrl: payload.mediaBase64 || '',
      mediaName: payload.mediaFilename || '',
    };
    db.liveChats = [...(db.liveChats || []), msgObj];
    const existingMetaIdx = (db.liveChatMeta || []).findIndex((m) => normalizeWa(m.phone) === waCheck.normalized);
    let updatedMeta: LiveChatMeta;
    if (existingMetaIdx >= 0) {
      const prev = db.liveChatMeta[existingMetaIdx];
      const nextAssigned = prev.assignedTo || session.user.name;
      const nextHist =
        !prev.assignedTo && nextAssigned
          ? [...prev.assignmentHistory, { from: 'Belum Di-assign', to: nextAssigned, by: session.user.name, at: now }]
          : prev.assignmentHistory;
      updatedMeta = {
        ...prev,
        contactName: payload.pushName || prev.contactName,
        assignedTo: nextAssigned,
        assignmentHistory: nextHist,
        unreadCount: 0,
        updatedAt: now,
      };
      db.liveChatMeta = db.liveChatMeta.map((m, idx) => (idx === existingMetaIdx ? updatedMeta : m));
    } else {
      updatedMeta = {
        phone: waCheck.normalized,
        contactName: payload.pushName || waCheck.normalized,
        status: 'OPEN',
        assignedTo: session.user.name,
        labels: [],
        internalNotes: '',
        assignmentHistory: [{ from: 'Belum Di-assign', to: session.user.name, by: session.user.name, at: now }],
        unreadCount: 0,
        updatedAt: now,
      };
      db.liveChatMeta = [updatedMeta, ...(db.liveChatMeta || [])];
    }
    writeLocalDb(db);
    return { ok: true, chatMessage: msgObj, chatMeta: updatedMeta };
  },

  async updateLiveChatMeta(
    session: AuthSession,
    payload: {
      phone: string;
      status?: LiveChatStatus;
      assignedTo?: string;
      labels?: string[];
      internalNotes?: string;
      contactName?: string;
      markRead?: boolean;
    }
  ): Promise<{ ok: boolean; chatMeta: LiveChatMeta }> {
    const waCheck = validateIndonesianMobile(payload.phone);
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp tidak valid.');

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; chatMeta: LiveChatMeta }>(
        'updateLiveChatMeta',
        { ...payload, phone: waCheck.normalized },
        session.token
      );
    }

    const db = readLocalDb();
    if (session.user.role !== 'SUPER_ADMIN' && !db.settings.liveChatEnabledForAdmin) {
      throw new Error('Menu Live Chat sedang dinonaktifkan oleh Super Admin.');
    }
    const now = new Date().toISOString();
    const idx = (db.liveChatMeta || []).findIndex((m) => normalizeWa(m.phone) === waCheck.normalized);
    const prev: LiveChatMeta =
      idx >= 0
        ? db.liveChatMeta[idx]
        : {
            phone: waCheck.normalized,
            contactName: payload.contactName || '',
            status: 'OPEN',
            assignedTo: '',
            labels: [],
            internalNotes: '',
            assignmentHistory: [],
            unreadCount: 0,
            updatedAt: now,
          };

    const nextAssigned = payload.assignedTo !== undefined ? payload.assignedTo.trim() : prev.assignedTo;
    const nextHistory =
      payload.assignedTo !== undefined && nextAssigned !== prev.assignedTo
        ? [
            ...prev.assignmentHistory,
            {
              from: prev.assignedTo || 'Belum Di-assign',
              to: nextAssigned || 'Belum Di-assign',
              by: session.user.name,
              at: now,
            },
          ].slice(-30)
        : prev.assignmentHistory;

    const updated: LiveChatMeta = {
      ...prev,
      phone: waCheck.normalized,
      contactName: payload.contactName !== undefined ? payload.contactName.trim() : prev.contactName,
      status: payload.status || prev.status,
      assignedTo: nextAssigned,
      labels: Array.isArray(payload.labels) ? payload.labels : prev.labels,
      internalNotes: payload.internalNotes !== undefined ? payload.internalNotes : prev.internalNotes,
      assignmentHistory: nextHistory,
      unreadCount: payload.markRead ? 0 : prev.unreadCount,
      updatedAt: now,
    };

    if (idx >= 0) {
      db.liveChatMeta = db.liveChatMeta.map((m, i) => (i === idx ? updated : m));
    } else {
      db.liveChatMeta = [updated, ...(db.liveChatMeta || [])];
    }

    if (payload.contactName && payload.contactName.trim()) {
      const cleanName = payload.contactName.trim();
      db.customers = db.customers.map((c) =>
        normalizeWa(c.waNumber) === waCheck.normalized ? { ...c, name: cleanName, updatedAt: now } : c
      );
      db.leads = db.leads.map((l) =>
        normalizeWa(l.waNumber) === waCheck.normalized ? { ...l, name: cleanName, updatedAt: now } : l
      );
    }

    writeLocalDb(db);
    return { ok: true, chatMeta: updated };
  },

  async seedDummyData(
    session: AuthSession
  ): Promise<{ ok: boolean; inserted: Record<string, number>; message: string }> {
    if (session.user.role !== 'SUPER_ADMIN') {
      throw new Error('Hanya Super Admin yang dapat memuat data contoh.');
    }
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; inserted: Record<string, number>; message: string }>(
        'seedDummyData',
        {},
        session.token
      );
    }

    const current = readLocalDb();
    const fresh = buildInitialLocalDb();
    const inserted: Record<string, number> = {
      customers: 0,
      leads: 0,
      orders: 0,
      invoices: 0,
      liveChats: 0,
      broadcastLogs: 0,
    };

    const existingCustWa = new Set(current.customers.map((c) => normalizeWa(c.waNumber)));
    fresh.customers.forEach((c) => {
      if (!existingCustWa.has(normalizeWa(c.waNumber))) {
        current.customers.unshift(c);
        inserted.customers++;
      }
    });

    const existingLeadWa = new Set([
      ...current.leads.map((l) => normalizeWa(l.waNumber)),
      ...current.customers.map((c) => normalizeWa(c.waNumber)),
    ]);
    fresh.leads.forEach((l) => {
      if (!existingLeadWa.has(normalizeWa(l.waNumber))) {
        current.leads.unshift(l);
        inserted.leads++;
      }
    });

    const existingOrdCodes = new Set(current.orders.map((o) => o.orderCode));
    fresh.orders.forEach((o) => {
      if (!existingOrdCodes.has(o.orderCode)) {
        current.orders.unshift(o);
        inserted.orders++;
      }
    });

    const existingInvNums = new Set(current.invoices.map((i) => i.invoiceNumber));
    fresh.invoices.forEach((i) => {
      if (!existingInvNums.has(i.invoiceNumber)) {
        current.invoices.unshift(i);
        inserted.invoices++;
      }
    });

    const existingChatIds = new Set(current.liveChats.map((m) => m.id));
    fresh.liveChats.forEach((m) => {
      if (!existingChatIds.has(m.id)) {
        current.liveChats.push(m);
        inserted.liveChats++;
      }
    });

    const existingMetaPhones = new Set((current.liveChatMeta || []).map((m) => normalizeWa(m.phone)));
    fresh.liveChatMeta.forEach((m) => {
      if (!existingMetaPhones.has(normalizeWa(m.phone))) {
        current.liveChatMeta.push(m);
      }
    });

    const existingBcIds = new Set(current.broadcastLogs.map((b) => b.id));
    fresh.broadcastLogs.forEach((b) => {
      if (!existingBcIds.has(b.id)) {
        current.broadcastLogs.unshift(b);
        inserted.broadcastLogs++;
      }
    });

    writeLocalDb(current);
    return {
      ok: true,
      inserted,
      message: `Data contoh berhasil dimuat: ${inserted.customers} pelanggan, ${inserted.leads} calon pelanggan, ${inserted.orders} pesanan, ${inserted.invoices} nota, ${inserted.liveChats} pesan Live Chat, ${inserted.broadcastLogs} log pesan massal.`,
    };
  },

  /* ---------- PENGATURAN & TIM ADMIN ---------- */

  async saveSettings(
    session: AuthSession,
    payload: Partial<AppSettings> & {
      newSuperAdminCode?: string;
      ogPreviewDataUrl?: string;
      ogPreviewWidth?: number;
      ogPreviewHeight?: number;
      faviconDataUrl?: string;
    }
  ): Promise<{
    ok?: boolean;
    ogPreviewUrl?: string;
    githubSynced?: boolean;
    githubSyncDetail?: string;
    message?: string;
  }> {
    const isSuper = session.user.role === 'SUPER_ADMIN';
    // Non-Super Admin hanya boleh mengirim pengaturan profil bisnis, nota & pratinjau link
    const safePayload: Partial<AppSettings> & {
      newSuperAdminCode?: string;
      ogPreviewDataUrl?: string;
      ogPreviewWidth?: number;
      ogPreviewHeight?: number;
      faviconDataUrl?: string;
    } = isSuper
      ? payload
      : {
          businessName: payload.businessName,
          tagline: payload.tagline,
          city: payload.city,
          address: payload.address,
          whatsappAdmin: payload.whatsappAdmin,
          email: payload.email,
          operationalHours: payload.operationalHours,
          logoDataUrl: payload.logoDataUrl,
          stampDataUrl: payload.stampDataUrl,
          bankAccounts: payload.bankAccounts,
          invoiceFooterNote: payload.invoiceFooterNote,
          previewTitle: payload.previewTitle,
          previewDescription: payload.previewDescription,
          previewBadgeEnabled: payload.previewBadgeEnabled,
          previewBadgeText: payload.previewBadgeText,
          previewAspectRatio: payload.previewAspectRatio,
          ogPreviewDataUrl: payload.ogPreviewDataUrl,
          ogPreviewWidth: payload.ogPreviewWidth,
          ogPreviewHeight: payload.ogPreviewHeight,
          faviconDataUrl: payload.faviconDataUrl,
        };

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{
        ok?: boolean;
        ogPreviewUrl?: string;
        githubSynced?: boolean;
        githubSyncDetail?: string;
        message?: string;
      }>('saveSettings', safePayload as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const cleanedFolder =
      isSuper && safePayload.driveFolderId !== undefined
        ? extractDriveFolderId(safePayload.driveFolderId)
        : db.settings.driveFolderId;
    const cleanedBackupFolder =
      isSuper && safePayload.backupFolderId !== undefined
        ? extractDriveFolderId(safePayload.backupFolderId)
        : db.settings.backupFolderId;

    const beforeSettings = { ...db.settings, waGatewayToken: '***', waDeviceKey: '***', githubToken: '***' };
    const {
      ogPreviewDataUrl,
      ogPreviewWidth: _ogPreviewWidth,
      ogPreviewHeight: _ogPreviewHeight,
      faviconDataUrl: _faviconDataUrl,
      newSuperAdminCode,
      ...settingsPatch
    } = safePayload;
    db.settings = {
      ...db.settings,
      ...settingsPatch,
      whatsappAdmin: settingsPatch.whatsappAdmin ? normalizeWa(settingsPatch.whatsappAdmin) : db.settings.whatsappAdmin,
      driveFolderId: cleanedFolder,
      backupFolderId: cleanedBackupFolder,
      backupRetentionDays:
        isSuper && settingsPatch.backupRetentionDays !== undefined
          ? Math.min(90, Math.max(1, Number(settingsPatch.backupRetentionDays || 14)))
          : db.settings.backupRetentionDays || 14,
      liveChatEnabledForAdmin:
        isSuper && settingsPatch.liveChatEnabledForAdmin !== undefined
          ? Boolean(settingsPatch.liveChatEnabledForAdmin)
          : Boolean(db.settings.liveChatEnabledForAdmin),
      ogPreviewUrl: ogPreviewDataUrl || settingsPatch.ogPreviewUrl || db.settings.ogPreviewUrl || '',
    };
    if (isSuper && newSuperAdminCode && newSuperAdminCode.trim().length >= 1) {
      localStorage.setItem(STORAGE_KEYS.LOCAL_SUPER_CODE, newSuperAdminCode.trim());
    }
    pushLocalHistory(
      db,
      session.user,
      'SETTINGS',
      'SETTINGS',
      'APP_SETTINGS',
      isSuper ? 'Pengaturan Usaha & Sistem' : 'Pengaturan Profil Bisnis & Nota',
      'Memperbarui pengaturan profil bisnis, nota, atau koneksi layanan.',
      'Pengaturan diperbarui',
      beforeSettings,
      { ...db.settings, waGatewayToken: '***', waDeviceKey: '***', githubToken: '***' }
    );
    writeLocalDb(db);
    return {
      ok: true,
      ogPreviewUrl: db.settings.ogPreviewUrl || '',
      githubSynced: false,
      message: 'Pengaturan dan pratinjau tautan berhasil disimpan.',
    };
  },

  async uploadDriveAsset(
    session: AuthSession,
    payload: { base64: string; fileName: string; mimeType: string; folderId?: string; invoiceId?: string }
  ): Promise<{ fileUrl: string; fileId?: string }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ fileUrl: string; fileId: string }>('uploadDriveAsset', payload, session.token);
    }
    return { fileUrl: payload.base64 };
  },

  /* ---------- BACKUP OTOMATIS SPREADSHEET (SUPER ADMIN) ---------- */

  async getBackupStatus(
    session: AuthSession,
    backupFolderId?: string
  ): Promise<BackupStatusResponse> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<BackupStatusResponse>(
        'getBackupStatus',
        backupFolderId ? { backupFolderId: extractDriveFolderId(backupFolderId) } : {},
        session.token
      );
    }
    const db = readLocalDb();
    return {
      ok: true,
      backupFolderId: extractDriveFolderId(backupFolderId || db.settings.backupFolderId || ''),
      backupEnabled: Boolean(db.settings.backupEnabled),
      triggerActive: false,
      retentionDays: db.settings.backupRetentionDays || 14,
      lastRunAt: db.settings.backupLastRunAt || '',
      lastFileName: db.settings.backupLastFileName || '',
      lastFileUrl: db.settings.backupLastFileUrl || '',
      files: [],
      message: 'Hubungkan URL Web App Google Apps Script terlebih dahulu agar jadwal backup otomatis pukul 00.00 ke Google Drive dapat berjalan.',
    };
  },

  async configureBackupTrigger(
    session: AuthSession,
    payload: { enabled: boolean; backupFolderId?: string; retentionDays?: number }
  ): Promise<BackupStatusResponse> {
    const cleanFolder = extractDriveFolderId(payload.backupFolderId || '');
    const retentionDays = Math.min(90, Math.max(1, Number(payload.retentionDays || 14)));
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<BackupStatusResponse>(
        'configureBackupTrigger',
        { enabled: payload.enabled, backupFolderId: cleanFolder, retentionDays },
        session.token
      );
    }
    throw new Error('Aktifkan koneksi Google Apps Script (Web App) terlebih dahulu agar jadwal backup 00.00 dapat dipasang di Google Drive.');
  },

  async runBackupNow(
    session: AuthSession,
    payload?: { backupFolderId?: string; retentionDays?: number }
  ): Promise<BackupStatusResponse & { trashedCount?: number }> {
    const cleanFolder = extractDriveFolderId(payload?.backupFolderId || '');
    const retentionDays = Math.min(90, Math.max(1, Number(payload?.retentionDays || 14)));
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<BackupStatusResponse & { trashedCount?: number }>(
        'runBackupNow',
        { backupFolderId: cleanFolder, retentionDays },
        session.token
      );
    }
    throw new Error('Hubungkan URL Web App Google Apps Script terlebih dahulu untuk menyalin Spreadsheet ke Google Drive.');
  },

  async saveAdmin(session: AuthSession, admin: Partial<AdminUser>): Promise<{ admin: AdminUser }> {
    const isSuper = session.user.role === 'SUPER_ADMIN';
    const isOwner = session.user.role === 'OWNER';
    if (!isSuper && !isOwner) {
      throw new Error('Anda tidak memiliki izin untuk mengelola tim admin.');
    }
    const waCheck = validateIndonesianMobile(admin.waNumber || '');
    if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp admin tidak valid.');

    const cleanPayload = { ...admin, waNumber: waCheck.normalized };

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ admin: AdminUser }>('saveAdmin', cleanPayload as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const duplicate = db.admins.find((a) => normalizeWa(a.waNumber) === waCheck.normalized && a.id !== admin.id);
    if (duplicate) throw new Error('Nomor WhatsApp sudah dipakai oleh akun admin lain.');

    const existing = admin.id ? db.admins.find((a) => a.id === admin.id) : undefined;
    if (isOwner && existing && existing.role !== 'ADMIN') {
      throw new Error('Pemilik hanya dapat mengubah akun dengan peran Admin.');
    }

    const nextRole = isSuper
      ? admin.role === 'SUPER_ADMIN'
        ? 'SUPER_ADMIN'
        : admin.role === 'OWNER'
          ? 'OWNER'
          : 'ADMIN'
      : 'ADMIN';

    const saved: AdminUser = {
      id: existing?.id || `ADM-${Date.now().toString(36).toUpperCase()}`,
      name: (admin.name || '').trim(),
      waNumber: waCheck.normalized,
      role: nextRole,
      isActive: admin.isActive !== false,
      hasPassword: Boolean(existing && db.adminPasswords[existing.id]?.hash),
      createdAt: existing?.createdAt || admin.createdAt || new Date().toISOString(),
      lastLogin: existing?.lastLogin || admin.lastLogin || '',
    };
    db.admins = existing ? db.admins.map((a) => (a.id === saved.id ? saved : a)) : [...db.admins, saved];
    pushLocalHistory(
      db,
      session.user,
      existing ? 'UPDATE' : 'CREATE',
      'ADMIN',
      saved.id,
      saved.name,
      existing ? `Memperbarui akun ${saved.name}.` : `Menambahkan akun ${saved.name} (${saved.role}).`,
      existing
        ? `Nama: ${existing.name} → ${saved.name}; WA: ${existing.waNumber} → ${saved.waNumber}; Aktif: ${existing.isActive ? 'Ya' : 'Tidak'} → ${saved.isActive ? 'Ya' : 'Tidak'}`
        : `WA: ${saved.waNumber}; Peran: ${saved.role}`,
      existing || null,
      saved
    );
    writeLocalDb(db);
    return { admin: saved };
  },

  async deleteAdmin(session: AuthSession, id: string): Promise<void> {
    const isSuper = session.user.role === 'SUPER_ADMIN';
    const isOwner = session.user.role === 'OWNER';
    if (!isSuper && !isOwner) throw new Error('Akses ditolak.');
    if (id === session.user.id) throw new Error('Tidak dapat menghapus akun yang sedang dipakai masuk.');
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteAdmin', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.admins.find((a) => a.id === id);
    if (isOwner && target && target.role !== 'ADMIN') {
      throw new Error('Pemilik hanya dapat menghapus akun dengan peran Admin.');
    }
    db.admins = db.admins.filter((a) => a.id !== id);
    delete db.adminPasswords[id];
    if (target) {
      pushLocalHistory(
        db,
        session.user,
        'DELETE',
        'ADMIN',
        target.id,
        target.name,
        `Menghapus akun ${target.name} (${target.waNumber}).`,
        'Akun dihapus (rekaman tersimpan di riwayat ini).',
        target,
        null
      );
    }
    writeLocalDb(db);
  },

  async markNotificationsRead(session: AuthSession, id?: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('markNotificationsRead', { id: id || '' }, session.token);
      return;
    }
    const db = readLocalDb();
    db.notifications = db.notifications.map((n) => (!id || n.id === id ? { ...n, isRead: true } : n));
    writeLocalDb(db);
  },

  async testGasConnection(url: string): Promise<{ ok: boolean; service?: string; error?: string }> {
    try {
      const resp = await fetch(`${url.trim()}?action=ping`);
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };
      return (await resp.json()) as { ok: boolean; service?: string; error?: string };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Gagal terhubung' };
    }
  },

  /* ---------- PENGELUARAN & KATEGORI PENGELUARAN ---------- */

  async saveExpense(
    session: AuthSession,
    payload: {
      id?: string;
      date: string;
      category: string;
      detail?: string;
      qty: number;
      unit: string;
      nominal: number;
    }
  ): Promise<{ expense: ExpenseRecord }> {
    if (!payload.category.trim()) throw new Error('Kategori pengeluaran wajib dipilih.');
    const nominal = Math.max(0, Math.round(Number(payload.nominal || 0)));
    if (nominal <= 0) throw new Error('Nominal pengeluaran harus lebih dari Rp0.');

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ expense: ExpenseRecord }>(
        'saveExpense',
        {
          id: payload.id || '',
          date: payload.date,
          category: payload.category.trim(),
          detail: (payload.detail || '').trim(),
          qty: Math.max(0.01, Number(payload.qty || 1)),
          unit: (payload.unit || 'pcs').trim() || 'pcs',
          nominal,
        },
        session.token
      );
    }

    const db = readLocalDb();
    const nowIso = new Date().toISOString();
    const existing = payload.id ? db.expenses.find((e) => e.id === payload.id) : undefined;
    const saved: ExpenseRecord = {
      id: existing?.id || `EXP-${Date.now().toString(36).toUpperCase()}`,
      date: payload.date.slice(0, 10),
      category: payload.category.trim(),
      detail: (payload.detail || '').trim(),
      qty: Math.max(0.01, Number(payload.qty || 1)),
      unit: (payload.unit || 'pcs').trim() || 'pcs',
      nominal,
      createdBy: existing?.createdBy || session.user.name,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    db.expenses = existing
      ? db.expenses.map((e) => (e.id === saved.id ? saved : e))
      : [saved, ...db.expenses];
    pushLocalHistory(
      db,
      session.user,
      existing ? 'UPDATE' : 'CREATE',
      'EXPENSE',
      saved.id,
      `${saved.category} (${saved.date})`,
      `${existing ? 'Memperbarui' : 'Mencatat'} pengeluaran ${saved.category} sebesar Rp ${saved.nominal.toLocaleString('id-ID')}.`,
      `${saved.detail ? `${saved.detail} · ` : ''}${saved.qty} ${saved.unit}`,
      existing || null,
      saved
    );
    writeLocalDb(db);
    return { expense: saved };
  },

  async deleteExpense(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteExpense', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    const target = db.expenses.find((e) => e.id === id);
    db.expenses = db.expenses.filter((e) => e.id !== id);
    if (target) {
      pushLocalHistory(
        db,
        session.user,
        'DELETE',
        'EXPENSE',
        target.id,
        `${target.category} (${target.date})`,
        `Menghapus catatan pengeluaran ${target.category} Rp ${target.nominal.toLocaleString('id-ID')}.`,
        target.detail || '-',
        target,
        null
      );
    }
    writeLocalDb(db);
  },

  async saveExpenseCategories(
    session: AuthSession,
    categories: ExpenseCategoryItem[]
  ): Promise<{ expenseCategories: ExpenseCategoryItem[] }> {
    const cleaned: ExpenseCategoryItem[] = [];
    const seen = new Set<string>();
    categories.forEach((c, idx) => {
      const name = String(c.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) return;
      seen.add(name.toLowerCase());
      cleaned.push({
        id: c.id || `expcat-${Date.now().toString(36)}-${idx + 1}`,
        name,
        order: cleaned.length + 1,
      });
    });
    if (cleaned.length === 0) throw new Error('Minimal harus ada satu kategori pengeluaran.');

    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ expenseCategories: ExpenseCategoryItem[] }>(
        'saveExpenseCategories',
        { categories: cleaned },
        session.token
      );
    }

    const db = readLocalDb();
    db.expenseCategories = cleaned;
    writeLocalDb(db);
    return { expenseCategories: cleaned };
  },

  /* ---------- ANTREAN BROADCAST PERSISTEN (SERVER-SIDE GAS + FALLBACK LOKAL) ---------- */

  async createBroadcastJob(
    session: AuthSession,
    payload: {
      title?: string;
      audience: 'CUSTOMER' | 'PROSPECT';
      delaySeconds: number;
      templatePreview: string;
      mediaBase64?: string;
      mediaFilename?: string;
      mediaMimetype?: string;
      mediaUrl?: string;
      recipients: Array<{ name: string; waNumber: string; message: string }>;
    }
  ): Promise<{ ok: boolean; job: BroadcastJob }> {
    if (!payload.recipients.length) throw new Error('Daftar penerima broadcast kosong.');
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; job: BroadcastJob }>(
        'createBroadcastJob',
        payload as unknown as Record<string, unknown>,
        session.token
      );
    }

    const db = readLocalDb();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const delaySec = Math.max(3, Math.round(payload.delaySeconds || 10));
    const estFinishIso = new Date(nowMs + Math.max(0, payload.recipients.length - 1) * delaySec * 1000).toISOString();
    const jobId = `BCJ-${Date.now().toString(36).toUpperCase()}`;

    const job: BroadcastJob = {
      id: jobId,
      title:
        payload.title?.trim() ||
        `Broadcast ${payload.audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'} (${payload.recipients.length} kontak)`,
      audience: payload.audience,
      status: 'RUNNING',
      delaySeconds: delaySec,
      totalCount: payload.recipients.length,
      sentCount: 0,
      successCount: 0,
      failedCount: 0,
      templatePreview: payload.templatePreview.slice(0, 320),
      mediaUrl: payload.mediaUrl || '',
      mediaName: payload.mediaFilename || '',
      mediaMimetype: payload.mediaMimetype || '',
      startedAt: nowIso,
      estimatedFinishAt: estFinishIso,
      nextSendAt: nowIso,
      completedAt: '',
      createdBy: session.user.name,
      updatedAt: nowIso,
    };

    const qItems: BroadcastQueueItem[] = payload.recipients.map((r, idx) => ({
      id: `BCQ-${jobId.slice(4)}-${String(idx + 1).padStart(4, '0')}`,
      jobId,
      seq: idx + 1,
      recipientName: r.name || normalizeWa(r.waNumber),
      waNumber: normalizeWa(r.waNumber),
      message: r.message,
      status: 'PENDING',
      sentAt: '',
      info: '',
    }));

    db.broadcastJobs = [job, ...(db.broadcastJobs || [])];
    db.broadcastQueue = [...qItems, ...(db.broadcastQueue || [])];
    writeLocalDb(db);
    // Proses item #1 langsung di mode lokal
    tickLocalBroadcastJobs();
    const refreshed = readLocalDb().broadcastJobs.find((j) => j.id === jobId) || job;
    return { ok: true, job: refreshed };
  },

  async getBroadcastJobs(session: AuthSession): Promise<{ ok: boolean; jobs: BroadcastJob[] }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; jobs: BroadcastJob[] }>('getBroadcastJobs', {}, session.token);
    }
    tickLocalBroadcastJobs();
    const db = readLocalDb();
    const jobs = [...(db.broadcastJobs || [])].sort((a, b) =>
      String(b.startedAt || b.updatedAt).localeCompare(String(a.startedAt || a.updatedAt))
    );
    return { ok: true, jobs };
  },

  async getBroadcastJobDetail(
    session: AuthSession,
    jobId: string
  ): Promise<{ ok: boolean; job: BroadcastJob; items: BroadcastQueueItem[] }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; job: BroadcastJob; items: BroadcastQueueItem[] }>(
        'getBroadcastJobDetail',
        { jobId },
        session.token
      );
    }
    tickLocalBroadcastJobs();
    const db = readLocalDb();
    const job = (db.broadcastJobs || []).find((j) => j.id === jobId);
    if (!job) throw new Error('Riwayat broadcast tidak ditemukan.');
    const items = (db.broadcastQueue || [])
      .filter((it) => it.jobId === jobId)
      .sort((a, b) => a.seq - b.seq);
    return { ok: true, job: { ...job, items }, items };
  },

  async pauseBroadcastJob(session: AuthSession, jobId: string): Promise<{ ok: boolean; job: BroadcastJob }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; job: BroadcastJob }>('pauseBroadcastJob', { jobId }, session.token);
    }
    const db = readLocalDb();
    const nowIso = new Date().toISOString();
    let updated: BroadcastJob | null = null;
    db.broadcastJobs = (db.broadcastJobs || []).map((j) => {
      if (j.id === jobId && j.status === 'RUNNING') {
        updated = { ...j, status: 'PAUSED', updatedAt: nowIso };
        return updated;
      }
      if (j.id === jobId) updated = j;
      return j;
    });
    if (!updated) throw new Error('Broadcast tidak ditemukan.');
    writeLocalDb(db);
    return { ok: true, job: updated };
  },

  async resumeBroadcastJob(session: AuthSession, jobId: string): Promise<{ ok: boolean; job: BroadcastJob }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; job: BroadcastJob }>('resumeBroadcastJob', { jobId }, session.token);
    }
    const db = readLocalDb();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let updated: BroadcastJob | null = null;
    db.broadcastJobs = (db.broadcastJobs || []).map((j) => {
      if (j.id === jobId && j.status === 'PAUSED') {
        const rem = Math.max(0, j.totalCount - j.sentCount);
        updated = {
          ...j,
          status: 'RUNNING',
          nextSendAt: nowIso,
          estimatedFinishAt: new Date(nowMs + Math.max(0, rem - 1) * j.delaySeconds * 1000).toISOString(),
          updatedAt: nowIso,
        };
        return updated;
      }
      if (j.id === jobId) updated = j;
      return j;
    });
    if (!updated) throw new Error('Broadcast tidak ditemukan.');
    writeLocalDb(db);
    tickLocalBroadcastJobs();
    const fresh = readLocalDb().broadcastJobs.find((j) => j.id === jobId) || updated;
    return { ok: true, job: fresh };
  },

  async cancelBroadcastJob(session: AuthSession, jobId: string): Promise<{ ok: boolean; job: BroadcastJob }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ ok: boolean; job: BroadcastJob }>('cancelBroadcastJob', { jobId }, session.token);
    }
    const db = readLocalDb();
    const nowIso = new Date().toISOString();
    let updated: BroadcastJob | null = null;
    db.broadcastJobs = (db.broadcastJobs || []).map((j) => {
      if (j.id === jobId) {
        updated = { ...j, status: 'CANCELLED', completedAt: nowIso, updatedAt: nowIso };
        return updated;
      }
      return j;
    });
    db.broadcastQueue = (db.broadcastQueue || []).map((it) =>
      it.jobId === jobId && it.status === 'PENDING'
        ? { ...it, status: 'CANCELLED', info: `Dibatalkan oleh ${session.user.name}` }
        : it
    );
    if (!updated) throw new Error('Broadcast tidak ditemukan.');
    writeLocalDb(db);
    return { ok: true, job: updated };
  },

  async deleteBroadcastJob(session: AuthSession, jobId: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteBroadcastJob', { jobId }, session.token);
      return;
    }
    const db = readLocalDb();
    db.broadcastJobs = (db.broadcastJobs || []).filter((j) => j.id !== jobId);
    db.broadcastQueue = (db.broadcastQueue || []).filter((it) => it.jobId !== jobId);
    writeLocalDb(db);
  },
};

/**
 * Mode Lokal: memajukan antrean broadcast berdasarkan timestamp `nextSendAt`,
 * sehingga meskipun tab sempat ditutup dan dibuka lagi, progres tetap konsisten.
 */
function tickLocalBroadcastJobs(): void {
  const db = readLocalDb();
  const nowMs = Date.now();
  let changed = false;

  db.broadcastJobs = (db.broadcastJobs || []).map((job) => {
    if (job.status !== 'RUNNING') return job;
    const delayMs = Math.max(3, job.delaySeconds || 10) * 1000;
    let nextMs = job.nextSendAt ? new Date(job.nextSendAt).getTime() : nowMs;
    if (Number.isNaN(nextMs)) nextMs = nowMs;

    const pendingItems = (db.broadcastQueue || [])
      .filter((it) => it.jobId === job.id && it.status === 'PENDING')
      .sort((a, b) => a.seq - b.seq);

    if (pendingItems.length === 0) {
      changed = true;
      const doneIso = new Date(nowMs).toISOString();
      return { ...job, status: 'COMPLETED', completedAt: doneIso, updatedAt: doneIso };
    }

    let sent = job.sentCount;
    let success = job.successCount;
    let processedIds = new Set<string>();
    const sentTimestamps = new Map<string, string>();

    for (const item of pendingItems) {
      if (nextMs <= nowMs) {
        const atIso = new Date(Math.min(nowMs, nextMs)).toISOString();
        processedIds.add(item.id);
        sentTimestamps.set(item.id, atIso);
        incrementLocalBroadcastForWa(db, item.waNumber);
        sent += 1;
        success += 1;
        nextMs += delayMs;
        changed = true;
      } else {
        break;
      }
    }

    if (processedIds.size === 0) return job;

    db.broadcastQueue = (db.broadcastQueue || []).map((it) =>
      processedIds.has(it.id)
        ? {
            ...it,
            status: 'SENT',
            sentAt: sentTimestamps.get(it.id) || new Date(nowMs).toISOString(),
            info: 'Terkirim (Simulasi Lokal)',
          }
        : it
    );

    const remaining = Math.max(0, job.totalCount - sent);
    const updatedIso = new Date(nowMs).toISOString();
    if (remaining <= 0) {
      db.broadcastLogs.unshift({
        id: job.id,
        audience: job.audience,
        targetCount: job.totalCount,
        successCount: success,
        failedCount: job.failedCount,
        templatePreview: job.templatePreview,
        sentBy: job.createdBy,
        sentAt: updatedIso,
      });
      return {
        ...job,
        sentCount: sent,
        successCount: success,
        status: 'COMPLETED',
        completedAt: updatedIso,
        updatedAt: updatedIso,
      };
    }

    return {
      ...job,
      sentCount: sent,
      successCount: success,
      nextSendAt: new Date(nextMs).toISOString(),
      estimatedFinishAt: new Date(nextMs + Math.max(0, remaining - 1) * delayMs).toISOString(),
      updatedAt: updatedIso,
    };
  });

  if (changed) {
    writeLocalDb(db);
  }
}

function createLocalOrder(
  payload: {
    customerName: string;
    customerGender: Gender;
    customerWa: string;
    customerAddress?: string;
    items: OrderItem[];
    discountType?: DiscountType;
    discountValue?: number;
    discount?: number;
    paymentStatus?: PaymentStatus;
    dpAmount?: number;
    orderStatus?: OrderStatus;
    notes?: string;
  },
  source: 'WEB' | 'ADMIN',
  actorName: string,
  actorUser?: AuthSession['user']
): { order: Order; invoice?: Invoice | null; waDispatch: WaDispatchStatus } {
  const db = readLocalDb();
  const waCheck = validateIndonesianMobile(payload.customerWa);
  if (!payload.customerName.trim()) throw new Error('Nama pelanggan wajib diisi.');
  if (!waCheck.valid) throw new Error(waCheck.error || 'Nomor WhatsApp pelanggan belum sesuai.');
  if (!payload.items.length) throw new Error('Pilih minimal satu produk terlebih dahulu.');

  const wa = waCheck.normalized;
  const pricing = computeOrderPricing(payload.items, payload.discountType, payload.discountValue, payload.discount);
  const normalizedItems = pricing.items;
  const totalQty = pricing.totalQty;
  const subtotal = pricing.subtotal;
  const discount = pricing.discount;
  const grandTotal = pricing.grandTotal;
  const orderStatus: OrderStatus = source === 'WEB' ? 'PROGRES' : normalizeOrderStatus(payload.orderStatus || 'PROGRES');
  const isDone = orderStatus === 'SELESAI';
  const paymentStatus: PaymentStatus = isDone ? 'LUNAS' : 'BELUM_BAYAR';
  const paidAmount = isDone ? grandTotal : 0;
  const remainingAmount = isDone ? 0 : grandTotal;

  const now = new Date();
  const iso = now.toISOString();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const todayCount = db.orders.filter((o) => o.orderCode.startsWith(`TP-${ymd}`)).length + 1;
  const orderCode = `TP-${ymd}-${String(todayCount).padStart(3, '0')}`;
  const orderId = `ORD-${Date.now().toString(36).toUpperCase()}`;

  const order: Order = {
    id: orderId,
    orderCode,
    source,
    customerName: payload.customerName.trim(),
    customerGender: normalizeGender(payload.customerGender),
    customerWa: wa,
    customerAddress: (payload.customerAddress || '').trim(),
    items: normalizedItems,
    totalQty,
    grossTotal: pricing.grossTotal,
    itemDiscountTotal: pricing.itemDiscountTotal,
    subtotal,
    discountType: pricing.discountType,
    discountValue: pricing.discountValue,
    discount,
    grandTotal,
    dpAmount: 0,
    paidAmount,
    remainingAmount,
    paymentStatus,
    orderStatus,
    statusNote:
      source === 'WEB'
        ? 'Pesanan masuk, sedang dalam progres pengerjaan. Berkas desain dikirim langsung via WhatsApp.'
        : 'Pesanan dicatat dan masuk progres pengerjaan.',
    statusHistory: [
      {
        status: orderStatus,
        note: source === 'WEB' ? 'Pesanan masuk melalui halaman utama' : 'Pesanan dicatat oleh admin',
        by: actorName,
        at: iso,
      },
    ],
    notes: (payload.notes || '').trim(),
    createdBy: actorName,
    createdAt: iso,
    updatedAt: iso,
  };

  let invoice: Invoice | null = null;
  if (isDone) {
    invoice = {
      id: `INV-${Date.now().toString(36).toUpperCase()}`,
      invoiceNumber: `${orderCode.replace('TP-', 'NOTA-')}-V1`,
      orderId,
      orderCode,
      version: 1,
      paymentStatus: 'LUNAS',
      customerName: order.customerName,
      customerGender: order.customerGender,
      customerWa: order.customerWa,
      items: normalizedItems,
      totalQty,
      grossTotal: pricing.grossTotal,
      itemDiscountTotal: pricing.itemDiscountTotal,
      subtotal,
      discountType: pricing.discountType,
      discountValue: pricing.discountValue,
      discount,
      grandTotal,
      paidAmount: grandTotal,
      remainingAmount: 0,
      issuedAt: iso,
      issuedBy: actorName,
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'BELUM_DIKIRIM',
      sentAt: '',
      notes: 'Pesanan selesai & nota diterbitkan.',
    };
    db.invoices.unshift(invoice);
  }

  db.orders.unshift(order);

  const actor = actorUser || { name: actorName, role: source === 'WEB' ? 'PUBLIK' : 'ADMIN', waNumber: wa };
  upsertLocalCustomerFromOrder(db, order, actor);

  db.notifications.unshift({
    id: `NTF-${Date.now().toString(36).toUpperCase()}`,
    type: 'ORDER_NEW',
    title: source === 'WEB' ? 'Pesanan Mandiri Baru' : 'Pesanan Baru Dicatat Admin',
    message: `${order.customerName} (${orderCode}) — Estimasi Rp ${grandTotal.toLocaleString('id-ID')}`,
    refId: orderId,
    isRead: false,
    createdAt: iso,
  });

  pushLocalHistory(
    db,
    actor,
    'CREATE',
    'ORDER',
    orderId,
    orderCode,
    `Pesanan baru ${orderCode} atas nama ${order.customerName} (${formatGenderLabel(order.customerGender)}).`,
    `Estimasi: Rp ${grandTotal.toLocaleString('id-ID')}; Status: ${getOrderStatusMeta(orderStatus).label}`,
    null,
    order
  );

  writeLocalDb(db);

  return {
    order,
    invoice,
    waDispatch: {
      customerSent: false,
      adminSent: false,
      reason: 'Pengiriman otomatis WA aktif setelah layanan penghubung WA diatur.',
    },
  };
}
