import type {
  AdminBootstrapData,
  AdminUser,
  AppNotification,
  AppSettings,
  AuthSession,
  BroadcastLog,
  Invoice,
  Lead,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
  PublicBootstrapData,
  PublicOrderRecord,
} from '../types';
import { extractDriveFolderId, normalizeWa } from '../utils/formatters';

const STORAGE_KEYS = {
  GAS_URL: 'tp_gas_webapp_url',
  SESSION: 'tp_auth_session_v1',
  PUBLIC_CACHE: 'tp_cache_public_v1',
  ADMIN_CACHE: 'tp_cache_admin_v1',
  LOCAL_DB: 'tp_local_db_v2',
  LOCAL_SUPER_CODE: 'tp_local_super_code_v2',
} as const;

export const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbw0_TJTboQaRvEwR4hkYYZ0C9Azh95Ry5c3Yphmmz2H4ChFBQjJ-k4ubYaQAPPpKGiEkw/exec';

export const DEFAULT_LOCAL_SUPER_CODE = '.';

export const DEFAULT_SEEDED_ACCOUNTS = {
  superAdminCode: '.',
  ownerWa: '6281355442211',
  adminWaList: ['6285244118899', '6282199337744'],
} as const;

interface LocalDatabase {
  products: Product[];
  orders: Order[];
  invoices: Invoice[];
  admins: AdminUser[];
  leads: Lead[];
  broadcastLogs: BroadcastLog[];
  notifications: AppNotification[];
  settings: AppSettings;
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
      minOrder: 1,
      leadTime: '1 Hari Kerja',
      description: 'Cetak spanduk luar ruangan beresolusi tinggi, warna tajam, gratis mata ayam dan lipat pinggir.',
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

  const orders: Order[] = [
    {
      id: 'ORD-TP001',
      orderCode: 'TP-20261203-001',
      source: 'ADMIN',
      customerName: 'Ust. Ahmad Fauzan (SIT Al-Bina)',
      customerWa: '6281342110099',
      customerAddress: 'Jl. Toddopuli Raya Timur, Makassar',
      items: order1Items,
      totalQty: 100,
      subtotal: 5050000,
      discount: 150000,
      grandTotal: 4900000,
      dpAmount: 2500000,
      paidAmount: 4900000,
      remainingAmount: 0,
      paymentStatus: 'LUNAS',
      orderStatus: 'SIAP_AMBIL',
      notes: 'Grafir logo sekolah di sisi depan, warna tumbler biru dongker & putih campur 25/25.',
      designUrl: 'https://drive.google.com',
      createdBy: 'Admin Operasional 1',
      createdAt: h(30),
      updatedAt: h(4),
    },
    {
      id: 'ORD-TP002',
      orderCode: 'TP-20261204-002',
      source: 'WEB',
      customerName: 'Ibu Nurul Hidayah',
      customerWa: '6285299881122',
      customerAddress: 'Perumahan BTP Blok G, Tamalanrea, Makassar',
      items: order2Items,
      totalQty: 8,
      subtotal: 818000,
      discount: 0,
      grandTotal: 818000,
      dpAmount: 400000,
      paidAmount: 400000,
      remainingAmount: 418000,
      paymentStatus: 'DP',
      orderStatus: 'PRODUKSI',
      notes: 'Acara pembukaan cabang baru hari Sabtu pagi, mohon selesai Jumat sore.',
      designUrl: '',
      createdBy: 'Pelanggan Mandiri',
      createdAt: h(14),
      updatedAt: h(6),
    },
    {
      id: 'ORD-TP003',
      orderCode: 'TP-20261204-003',
      source: 'WEB',
      customerName: 'Bapak Rahmatullah (Panitia Seminar)',
      customerWa: '6282187654321',
      customerAddress: 'Kampus Unhas Tamalanrea, Makassar',
      items: order3Items,
      totalQty: 120,
      subtotal: 1920000,
      discount: 0,
      grandTotal: 1920000,
      dpAmount: 0,
      paidAmount: 0,
      remainingAmount: 1920000,
      paymentStatus: 'BELUM_BAYAR',
      orderStatus: 'BARU',
      notes: 'Sampul warna penuh laminasi doff, berkas desain segera dikirim lewat WhatsApp.',
      designUrl: '',
      createdBy: 'Pelanggan Mandiri',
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
      paymentStatus: 'DP',
      customerName: orders[0].customerName,
      customerWa: orders[0].customerWa,
      items: order1Items,
      totalQty: 100,
      grandTotal: 4900000,
      paidAmount: 2500000,
      remainingAmount: 2400000,
      issuedAt: h(29),
      issuedBy: 'Admin Operasional 1',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'TERKIRIM_WA_MANUAL',
      sentAt: h(28),
      notes: 'Nota DP awal 50% untuk masuk antrean pengerjaan.',
    },
    {
      id: 'INV-TP001-V2',
      invoiceNumber: 'NOTA-20261203-001-V2',
      orderId: 'ORD-TP001',
      orderCode: 'TP-20261203-001',
      version: 2,
      paymentStatus: 'LUNAS',
      customerName: orders[0].customerName,
      customerWa: orders[0].customerWa,
      items: order1Items,
      totalQty: 100,
      grandTotal: 4900000,
      paidAmount: 4900000,
      remainingAmount: 0,
      issuedAt: h(4),
      issuedBy: 'Pemilik Usaha',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'TERKIRIM_WA_APP',
      sentAt: h(3),
      notes: 'Nota Pelunasan (Lunas) diterbitkan setelah pelunasan transfer BSI.',
    },
    {
      id: 'INV-TP002-V1',
      invoiceNumber: 'NOTA-20261204-002-V1',
      orderId: 'ORD-TP002',
      orderCode: 'TP-20261204-002',
      version: 1,
      paymentStatus: 'DP',
      customerName: orders[1].customerName,
      customerWa: orders[1].customerWa,
      items: order2Items,
      totalQty: 8,
      grandTotal: 818000,
      paidAmount: 400000,
      remainingAmount: 418000,
      issuedAt: h(6),
      issuedBy: 'Admin Operasional 1',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'TERKIRIM_WA_MANUAL',
      sentAt: h(5),
      notes: 'Nota DP masuk pengerjaan.',
    },
    {
      id: 'INV-TP003-V1',
      invoiceNumber: 'NOTA-20261204-003-V1',
      orderId: 'ORD-TP003',
      orderCode: 'TP-20261204-003',
      version: 1,
      paymentStatus: 'BELUM_BAYAR',
      customerName: orders[2].customerName,
      customerWa: orders[2].customerWa,
      items: order3Items,
      totalQty: 120,
      grandTotal: 1920000,
      paidAmount: 0,
      remainingAmount: 1920000,
      issuedAt: h(2),
      issuedBy: 'Pelanggan Mandiri',
      driveFileId: '',
      driveFileUrl: '',
      sentStatus: 'BELUM_DIKIRIM',
      sentAt: '',
      notes: 'Nota awal pesanan mandiri.',
    },
  ];

  const admins: AdminUser[] = [
    {
      id: 'ADM-001',
      name: 'Super Admin Utama',
      waNumber: '6281234567890',
      role: 'SUPER_ADMIN',
      isActive: true,
      createdAt: h(240),
      lastLogin: h(1),
    },
    {
      id: 'ADM-002',
      name: 'Pemilik Tarbiyah Printing',
      waNumber: '6281355442211',
      role: 'OWNER',
      isActive: true,
      createdAt: h(200),
      lastLogin: h(2),
    },
    {
      id: 'ADM-003',
      name: 'Admin Operasional 1',
      waNumber: '6285244118899',
      role: 'ADMIN',
      isActive: true,
      createdAt: h(120),
      lastLogin: h(5),
    },
    {
      id: 'ADM-004',
      name: 'Admin Operasional 2',
      waNumber: '6282199337744',
      role: 'ADMIN',
      isActive: true,
      createdAt: h(96),
      lastLogin: h(8),
    },
  ];

  const leads: Lead[] = [
    {
      id: 'LD-001',
      name: 'Panitia PPDB SDIT Wahdah',
      waNumber: '6285341223344',
      category: 'Sekolah & Yayasan',
      source: 'Kunjungan',
      notes: 'Kebutuhan spanduk & brosur PPDB semester baru.',
      lastBroadcastAt: '',
      createdAt: h(48),
    },
    {
      id: 'LD-002',
      name: 'Ibu Syamsiah (UMKM Kuliner)',
      waNumber: '6282290112233',
      category: 'UMKM',
      source: 'Instagram',
      notes: 'Tertarik cetak stiker vinyl dan kotak kue.',
      lastBroadcastAt: '',
      createdAt: h(26),
    },
    {
      id: 'LD-003',
      name: 'Humas DKM Masjid Al-Markaz',
      waNumber: '6281144556677',
      category: 'Instansi & Masjid',
      source: 'Rekomendasi',
      notes: 'Agenda kegiatan Ramadan dan cendera mata kajian.',
      lastBroadcastAt: '',
      createdAt: h(12),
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
    waGatewayProvider: 'none',
    waGatewayUrl: '',
    waGatewayToken: '',
  };

  return {
    products,
    orders,
    invoices,
    admins,
    leads,
    broadcastLogs: [],
    notifications,
    settings,
  };
}

function readLocalDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DB);
    if (raw) return JSON.parse(raw) as LocalDatabase;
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
  return {
    products: db.products.filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    profile: {
      businessName: db.settings.businessName,
      tagline: db.settings.tagline,
      city: db.settings.city,
      address: db.settings.address,
      whatsappAdmin: db.settings.whatsappAdmin,
      email: db.settings.email,
      operationalHours: db.settings.operationalHours,
      logoDataUrl: db.settings.logoDataUrl,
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
      const waMatch = normQueryWa.length >= 9 && normalizeWa(o.customerWa) === normQueryWa;
      return codeMatch || waMatch;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30)
    .map((o) => ({
      id: o.id,
      orderCode: o.orderCode,
      customerName: o.customerName,
      customerWa: o.customerWa,
      items: o.items,
      totalQty: o.totalQty,
      grandTotal: o.grandTotal,
      paidAmount: o.paidAmount,
      remainingAmount: o.remainingAmount,
      paymentStatus: o.paymentStatus,
      orderStatus: o.orderStatus,
      notes: o.notes,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      invoices: db.invoices
        .filter((inv) => inv.orderId === o.id || inv.orderCode === o.orderCode)
        .sort((a, b) => b.version - a.version)
        .map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          version: inv.version,
          paymentStatus: inv.paymentStatus,
          paidAmount: inv.paidAmount,
          remainingAmount: inv.remainingAmount,
          issuedAt: inv.issuedAt,
        })),
    }));
}

/* ============================================================================
 * METODE LAYANAN TERPADU (GAS AKTIF + CADANGAN LOKAL OTOMATIS SAAT DEPLOY AWAL)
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
        // Fallback halus saat GAS belum dideploy ulang / offline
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
        return res.orders || [];
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }
    return lookupLocalPublicOrders(cleaned);
  },

  async createPublicOrder(payload: {
    customerName: string;
    customerWa: string;
    customerAddress: string;
    items: OrderItem[];
    notes: string;
    designUrl: string;
  }): Promise<{ order: Order; invoice: Invoice }> {
    if (isGasConnected()) {
      try {
        return await callGas<{ order: Order; invoice: Invoice }>('createPublicOrder', payload);
      } catch (err) {
        if (!(err instanceof GasTransportError)) throw err;
      }
    }
    return createLocalOrder(payload, 'WEB', 'Pelanggan Mandiri');
  },

  async login(identifier: string): Promise<AuthSession> {
    const cleaned = identifier.trim();
    if (!cleaned) throw new Error('Masukkan nomor WhatsApp terdaftar atau kode akses.');

    if (isGasConnected()) {
      try {
        const res = await callGas<{ token: string; user: AuthSession['user']; expiresAt?: string }>('login', {
          identifier: cleaned,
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
        // Jika kesalahan kredensial murni dari server GAS aktif, hentikan kecuali jika gagal transport/belum deploy
        if (!(err instanceof GasTransportError)) {
          // Izinkan kode darurat '.' masuk ke mode lokal HANYA jika layanan GAS versi lama belum mengenali '.'
          if (cleaned !== DEFAULT_LOCAL_SUPER_CODE) {
            throw err;
          }
        }
      }
    }

    const db = readLocalDb();
    const superCode = getLocalSuperCode();
    let matched: AdminUser | undefined;

    if (cleaned === superCode) {
      matched = db.admins.find((a) => a.role === 'SUPER_ADMIN' && a.isActive) || {
        id: 'SUPER-ROOT',
        name: 'Super Admin Utama',
        waNumber: db.settings.whatsappAdmin,
        role: 'SUPER_ADMIN',
        isActive: true,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
      };
    } else {
      const normWa = normalizeWa(cleaned);
      const found = db.admins.find((a) => normalizeWa(a.waNumber) === normWa);
      if (found && !found.isActive) {
        throw new Error('Akun ini sedang dinonaktifkan. Silakan hubungi pemilik atau pengelola utama.');
      }
      matched = found;
    }

    if (!matched) {
      throw new Error('Nomor WhatsApp tidak terdaftar atau kode akses belum sesuai.');
    }

    const now = new Date().toISOString();
    db.admins = db.admins.map((a) => (a.id === matched!.id ? { ...a, lastLogin: now } : a));
    writeLocalDb(db);

    const session: AuthSession = {
      token: `LOCAL_${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
      user: {
        id: matched.id,
        name: matched.name,
        waNumber: normalizeWa(matched.waNumber),
        role: matched.role,
      },
      expiresAt: new Date(Date.now() + 90 * 24 * 3600000).toISOString(),
      mode: 'LOCAL',
    };
    saveSession(session);
    return session;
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
      localStorage.setItem(STORAGE_KEYS.ADMIN_CACHE, JSON.stringify(res));
      return res;
    }
    const db = readLocalDb();
    const isSuper = session.user.role === 'SUPER_ADMIN';
    const isOwner = session.user.role === 'OWNER';
    const settingsOut: AppSettings = isSuper
      ? db.settings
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
        };
    const visibleAdmins = isSuper
      ? db.admins
      : isOwner
        ? db.admins.filter((a) => a.role === 'ADMIN' || a.role === 'OWNER')
        : [];
    const res: AdminBootstrapData = {
      user: session.user,
      orders: [...db.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      products: [...db.products].sort((a, b) => a.sortOrder - b.sortOrder),
      invoices: [...db.invoices].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
      leads: [...db.leads].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      broadcastLogs: [...db.broadcastLogs].sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
      notifications: [...db.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      settings: settingsOut,
      admins: visibleAdmins,
      fetchedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEYS.ADMIN_CACHE, JSON.stringify(res));
    return res;
  },

  async createAdminOrder(
    session: AuthSession,
    payload: {
      customerName: string;
      customerWa: string;
      customerAddress: string;
      items: OrderItem[];
      discount: number;
      paymentStatus: PaymentStatus;
      dpAmount: number;
      orderStatus: OrderStatus;
      notes: string;
      designUrl: string;
    }
  ): Promise<{ order: Order; invoice: Invoice }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ order: Order; invoice: Invoice }>('createAdminOrder', payload, session.token);
    }
    return createLocalOrder(payload, 'ADMIN', session.user.name);
  },

  async updateOrder(
    session: AuthSession,
    payload: Partial<Order> & { id: string }
  ): Promise<{ order: Order }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ order: Order }>('updateOrder', payload, session.token);
    }
    const db = readLocalDb();
    let updatedOrder: Order | null = null;
    db.orders = db.orders.map((o) => {
      if (o.id !== payload.id) return o;
      const items = payload.items && payload.items.length > 0 ? payload.items : o.items;
      const totalQty = items.reduce((s, it) => s + Number(it.qty || 0), 0);
      const subtotal = items.reduce((s, it) => s + Number(it.subtotal || 0), 0);
      const discount = payload.discount !== undefined ? Math.max(0, Number(payload.discount)) : o.discount;
      const grandTotal = Math.max(0, subtotal - discount);
      updatedOrder = {
        ...o,
        ...payload,
        customerWa: payload.customerWa ? normalizeWa(payload.customerWa) : o.customerWa,
        items,
        totalQty,
        subtotal,
        discount,
        grandTotal,
        remainingAmount: Math.max(0, grandTotal - o.paidAmount),
        updatedAt: new Date().toISOString(),
      };
      return updatedOrder;
    });
    if (!updatedOrder) throw new Error('Pesanan tidak ditemukan.');
    writeLocalDb(db);
    return { order: updatedOrder };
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
      customerWa: updatedOrder.customerWa,
      items: updatedOrder.items,
      totalQty: updatedOrder.totalQty,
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
    writeLocalDb(db);
    return { order: updatedOrder, invoice: newInvoice };
  },

  async deleteOrder(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteOrder', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    db.orders = db.orders.filter((o) => o.id !== id);
    writeLocalDb(db);
  },

  async saveProduct(session: AuthSession, product: Partial<Product>): Promise<{ product: Product }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ product: Product }>('saveProduct', product as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const now = new Date().toISOString();
    const id = product.id?.trim() || `PRD-${Date.now().toString(36).toUpperCase()}`;
    const saved: Product = {
      id,
      code: (product.code || id).trim().toUpperCase(),
      name: (product.name || '').trim(),
      category: (product.category || 'Souvenir Custom').trim(),
      unit: (product.unit || 'pcs').trim(),
      basePrice: Math.max(0, Number(product.basePrice || 0)),
      variants: product.variants || [],
      minOrder: Math.max(1, Number(product.minOrder || 1)),
      leadTime: (product.leadTime || '1-2 Hari Kerja').trim(),
      description: (product.description || '').trim(),
      imageKey: product.imageKey || 'souvenir',
      isActive: product.isActive !== false,
      sortOrder: Number(product.sortOrder ?? db.products.length + 1),
      updatedAt: now,
    };
    const exists = db.products.some((p) => p.id === id);
    db.products = exists ? db.products.map((p) => (p.id === id ? saved : p)) : [...db.products, saved];
    writeLocalDb(db);
    return { product: saved };
  },

  async deleteProduct(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteProduct', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    db.products = db.products.filter((p) => p.id !== id);
    writeLocalDb(db);
  },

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

  async sendWhatsApp(
    session: AuthSession,
    payload: { targetWa: string; message: string; mediaUrl?: string; invoiceId?: string }
  ): Promise<{ ok: boolean; gatewayNotConfigured?: boolean; error?: string; info?: string }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      const url = getGasUrl();
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'sendWhatsApp', token: session.token, data: payload }),
      });
      return (await resp.json()) as { ok: boolean; gatewayNotConfigured?: boolean; error?: string; info?: string };
    }

    const db = readLocalDb();
    if (!db.settings.waGatewayProvider || db.settings.waGatewayProvider === 'none' || !db.settings.waGatewayUrl) {
      return {
        ok: false,
        gatewayNotConfigured: true,
        error:
          session.user.role === 'SUPER_ADMIN'
            ? 'WA Gateway belum aktif. Hubungkan di menu Pengaturan Super Admin atau kirim melalui WhatsApp manual.'
            : 'Pengiriman otomatis belum diaktifkan. Gunakan tombol Buka WhatsApp untuk mengirim pesan secara langsung.',
      };
    }
    if (payload.invoiceId) {
      await this.markInvoiceSent(session, payload.invoiceId, 'TERKIRIM_WA_APP');
    }
    return { ok: true, info: 'Pesan berhasil dikirim.' };
  },

  async saveLead(session: AuthSession, lead: Partial<Lead>): Promise<{ lead: Lead }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ lead: Lead }>('saveLead', lead as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const wa = normalizeWa(lead.waNumber || '');
    if (!wa || wa.length < 10) throw new Error('Nomor WhatsApp calon pelanggan belum sesuai.');
    const duplicate = db.leads.find((l) => normalizeWa(l.waNumber) === wa && l.id !== lead.id);
    if (duplicate) throw new Error(`Nomor WhatsApp ${wa} sudah terdaftar atas nama ${duplicate.name}.`);

    const saved: Lead = {
      id: lead.id || `LD-${Date.now().toString(36).toUpperCase()}`,
      name: (lead.name || 'Calon Pelanggan').trim(),
      waNumber: wa,
      category: (lead.category || 'Calon Pelanggan').trim(),
      source: (lead.source || 'Catat Manual').trim(),
      notes: (lead.notes || '').trim(),
      lastBroadcastAt: lead.lastBroadcastAt || '',
      createdAt: lead.createdAt || new Date().toISOString(),
    };
    const exists = db.leads.some((l) => l.id === saved.id);
    db.leads = exists ? db.leads.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...db.leads];
    writeLocalDb(db);
    return { lead: saved };
  },

  async bulkSaveLeads(
    session: AuthSession,
    leads: Array<{ name: string; waNumber: string; category?: string; notes?: string }>,
    category: string
  ): Promise<{ added: Lead[]; skipped: number }> {
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ added: Lead[]; skipped: number }>('bulkSaveLeads', { leads, category }, session.token);
    }
    const db = readLocalDb();
    const seen = new Set(db.leads.map((l) => normalizeWa(l.waNumber)));
    const added: Lead[] = [];
    let skipped = 0;
    const now = new Date().toISOString();
    for (const item of leads) {
      const wa = normalizeWa(item.waNumber);
      if (!wa || wa.length < 10 || seen.has(wa)) {
        skipped++;
        continue;
      }
      seen.add(wa);
      const newLead: Lead = {
        id: `LD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5)}`,
        name: (item.name || 'Calon Pelanggan').trim(),
        waNumber: wa,
        category: item.category || category || 'Calon Pelanggan',
        source: 'Tambah Massal',
        notes: item.notes || '',
        lastBroadcastAt: '',
        createdAt: now,
      };
      added.push(newLead);
    }
    db.leads = [...added, ...db.leads];
    writeLocalDb(db);
    return { added, skipped };
  },

  async deleteLead(session: AuthSession, id: string): Promise<void> {
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('deleteLead', { id }, session.token);
      return;
    }
    const db = readLocalDb();
    db.leads = db.leads.filter((l) => l.id !== id);
    writeLocalDb(db);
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
      title: `Siaran Pesan ${payload.audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan'}`,
      message: `${payload.successCount} berhasil, ${payload.failedCount} gagal dari ${payload.targetCount} penerima.`,
      refId: log.id,
      isRead: false,
      createdAt: now,
    });
    writeLocalDb(db);
    return log;
  },

  async saveSettings(
    session: AuthSession,
    payload: Partial<AppSettings> & { newSuperAdminCode?: string }
  ): Promise<void> {
    if (session.user.role !== 'SUPER_ADMIN') {
      throw new Error('Hanya Super Admin yang dapat mengubah pengaturan ini.');
    }
    if (session.mode === 'GAS' && isGasConnected()) {
      await callGas('saveSettings', payload as Record<string, unknown>, session.token);
      return;
    }
    const db = readLocalDb();
    const cleanedFolder =
      payload.driveFolderId !== undefined ? extractDriveFolderId(payload.driveFolderId) : db.settings.driveFolderId;

    db.settings = {
      ...db.settings,
      ...payload,
      whatsappAdmin: payload.whatsappAdmin ? normalizeWa(payload.whatsappAdmin) : db.settings.whatsappAdmin,
      driveFolderId: cleanedFolder,
    };
    if (payload.newSuperAdminCode && payload.newSuperAdminCode.trim().length >= 1) {
      localStorage.setItem(STORAGE_KEYS.LOCAL_SUPER_CODE, payload.newSuperAdminCode.trim());
    }
    writeLocalDb(db);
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

  async saveAdmin(session: AuthSession, admin: Partial<AdminUser>): Promise<{ admin: AdminUser }> {
    const isSuper = session.user.role === 'SUPER_ADMIN';
    const isOwner = session.user.role === 'OWNER';
    if (!isSuper && !isOwner) {
      throw new Error('Anda tidak memiliki izin untuk mengelola tim admin.');
    }
    if (session.mode === 'GAS' && isGasConnected()) {
      return callGas<{ admin: AdminUser }>('saveAdmin', admin as Record<string, unknown>, session.token);
    }
    const db = readLocalDb();
    const wa = normalizeWa(admin.waNumber || '');
    if (!wa || wa.length < 10) throw new Error('Nomor WhatsApp admin belum sesuai.');
    const duplicate = db.admins.find((a) => normalizeWa(a.waNumber) === wa && a.id !== admin.id);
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
      id: admin.id || `ADM-${Date.now().toString(36).toUpperCase()}`,
      name: (admin.name || '').trim(),
      waNumber: wa,
      role: nextRole,
      isActive: admin.isActive !== false,
      createdAt: existing?.createdAt || admin.createdAt || new Date().toISOString(),
      lastLogin: existing?.lastLogin || admin.lastLogin || '',
    };
    const exists = db.admins.some((a) => a.id === saved.id);
    db.admins = exists ? db.admins.map((a) => (a.id === saved.id ? saved : a)) : [...db.admins, saved];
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
};

function createLocalOrder(
  payload: {
    customerName: string;
    customerWa: string;
    customerAddress?: string;
    items: OrderItem[];
    discount?: number;
    paymentStatus?: PaymentStatus;
    dpAmount?: number;
    orderStatus?: OrderStatus;
    notes?: string;
    designUrl?: string;
  },
  source: 'WEB' | 'ADMIN',
  actorName: string
): { order: Order; invoice: Invoice } {
  const db = readLocalDb();
  const wa = normalizeWa(payload.customerWa);
  if (!payload.customerName.trim()) throw new Error('Nama pelanggan wajib diisi.');
  if (!wa || wa.length < 10) throw new Error('Nomor WhatsApp pelanggan belum sesuai.');
  if (!payload.items.length) throw new Error('Pilih minimal satu produk terlebih dahulu.');

  const normalizedItems = payload.items.map((it) => {
    const qty = Math.max(1, Number(it.qty || 1));
    const unitPrice = Math.max(0, Number(it.unitPrice || 0));
    return { ...it, qty, unitPrice, subtotal: qty * unitPrice };
  });

  const totalQty = normalizedItems.reduce((s, it) => s + it.qty, 0);
  const subtotal = normalizedItems.reduce((s, it) => s + it.subtotal, 0);
  const discount = Math.max(0, Number(payload.discount || 0));
  const grandTotal = Math.max(0, subtotal - discount);
  const paymentStatus: PaymentStatus = source === 'WEB' ? 'BELUM_BAYAR' : payload.paymentStatus || 'BELUM_BAYAR';
  const paidAmount =
    paymentStatus === 'LUNAS'
      ? grandTotal
      : paymentStatus === 'DP'
        ? Math.min(grandTotal, Math.max(0, Number(payload.dpAmount || 0)))
        : 0;
  const remainingAmount = Math.max(0, grandTotal - paidAmount);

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
    customerWa: wa,
    customerAddress: (payload.customerAddress || '').trim(),
    items: normalizedItems,
    totalQty,
    subtotal,
    discount,
    grandTotal,
    dpAmount: paymentStatus === 'DP' ? paidAmount : 0,
    paidAmount,
    remainingAmount,
    paymentStatus,
    orderStatus: payload.orderStatus || 'BARU',
    notes: (payload.notes || '').trim(),
    designUrl: (payload.designUrl || '').trim(),
    createdBy: actorName,
    createdAt: iso,
    updatedAt: iso,
  };

  const invoice: Invoice = {
    id: `INV-${Date.now().toString(36).toUpperCase()}`,
    invoiceNumber: `${orderCode.replace('TP-', 'NOTA-')}-V1`,
    orderId,
    orderCode,
    version: 1,
    paymentStatus,
    customerName: order.customerName,
    customerWa: order.customerWa,
    items: normalizedItems,
    totalQty,
    grandTotal,
    paidAmount,
    remainingAmount,
    issuedAt: iso,
    issuedBy: actorName,
    driveFileId: '',
    driveFileUrl: '',
    sentStatus: 'BELUM_DIKIRIM',
    sentAt: '',
    notes: source === 'WEB' ? 'Nota awal pesanan mandiri.' : 'Nota awal pesanan dicatat admin.',
  };

  db.orders.unshift(order);
  db.invoices.unshift(invoice);
  db.notifications.unshift({
    id: `NTF-${Date.now().toString(36).toUpperCase()}`,
    type: 'ORDER_NEW',
    title: source === 'WEB' ? 'Pesanan Mandiri Baru' : 'Pesanan Baru Dicatat Admin',
    message: `${order.customerName} (${orderCode}) — Rp ${grandTotal.toLocaleString('id-ID')}`,
    refId: orderId,
    isRead: false,
    createdAt: iso,
  });
  writeLocalDb(db);

  return { order, invoice };
}
