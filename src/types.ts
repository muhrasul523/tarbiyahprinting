export type Role = 'ADMIN' | 'OWNER' | 'SUPER_ADMIN';

export type PaymentStatus = 'BELUM_BAYAR' | 'DP' | 'LUNAS';

export type OrderStatus =
  | 'BARU'
  | 'DESAIN'
  | 'PRODUKSI'
  | 'SIAP_AMBIL'
  | 'SELESAI'
  | 'DIBATALKAN';

export type ThemeMode = 'light' | 'dark' | 'system';

export type ContainerWidth = 'full95' | 'standard' | 'full';

export interface PublicOrderRecord {
  id: string;
  orderCode: string;
  customerName: string;
  items: OrderItem[];
  totalQty: number;
  grandTotal: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  createdAt: string;
  updatedAt: string;
  invoices: Array<{
    invoiceNumber: string;
    version: number;
    paymentStatus: PaymentStatus;
    issuedAt: string;
  }>;
}

export interface ProductVariant {
  label: string;
  price: number;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  basePrice: number;
  variants: ProductVariant[];
  minOrder: number;
  leadTime: string;
  description: string;
  imageKey: 'spanduk' | 'souvenir' | 'buku' | 'stiker' | string;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  sizeSpec: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

export interface Order {
  id: string;
  orderCode: string;
  source: 'WEB' | 'ADMIN';
  customerName: string;
  customerWa: string;
  customerAddress: string;
  items: OrderItem[];
  totalQty: number;
  subtotal: number;
  discount: number;
  grandTotal: number;
  dpAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  notes: string;
  designUrl: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  orderCode: string;
  version: number;
  paymentStatus: PaymentStatus;
  customerName: string;
  customerWa: string;
  items: OrderItem[];
  totalQty: number;
  grandTotal: number;
  paidAmount: number;
  remainingAmount: number;
  issuedAt: string;
  issuedBy: string;
  driveFileId: string;
  driveFileUrl: string;
  sentStatus: string;
  sentAt: string;
  notes: string;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface PublicProfile {
  businessName: string;
  tagline: string;
  city: string;
  address: string;
  whatsappAdmin: string;
  email: string;
  operationalHours: string;
  logoDataUrl: string;
}

export interface AppSettings extends PublicProfile {
  stampDataUrl: string;
  bankAccounts: BankAccount[];
  invoiceFooterNote: string;
  driveFolderId?: string;
  waGatewayProvider?: 'none' | 'fonnte' | 'wablas' | 'custom' | string;
  waGatewayUrl?: string;
  waGatewayToken?: string;
}

export interface AdminUser {
  id: string;
  name: string;
  waNumber: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  lastLogin: string;
}

export interface SessionUser {
  id: string;
  name: string;
  waNumber: string;
  role: Role;
}

export interface AuthSession {
  token: string;
  user: SessionUser;
  expiresAt?: string;
  mode: 'GAS' | 'LOCAL';
}

export interface Lead {
  id: string;
  name: string;
  waNumber: string;
  category: string;
  source: string;
  notes: string;
  lastBroadcastAt: string;
  createdAt: string;
}

export interface BroadcastLog {
  id: string;
  audience: 'CUSTOMER' | 'PROSPECT';
  targetCount: number;
  successCount: number;
  failedCount: number;
  templatePreview: string;
  sentBy: string;
  sentAt: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  refId: string;
  isRead: boolean;
  createdAt: string;
}

export interface PublicBootstrapData {
  products: Product[];
  profile: PublicProfile;
  fetchedAt: string;
}

export interface AdminBootstrapData {
  user: SessionUser;
  orders: Order[];
  products: Product[];
  invoices: Invoice[];
  leads: Lead[];
  broadcastLogs: BroadcastLog[];
  notifications: AppNotification[];
  settings: AppSettings;
  admins: AdminUser[];
  fetchedAt: string;
}
