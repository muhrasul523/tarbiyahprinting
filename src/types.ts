export type Role = 'ADMIN' | 'OWNER' | 'SUPER_ADMIN';

export type PaymentStatus = 'BELUM_BAYAR' | 'DP' | 'LUNAS';

export type DiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';

export type Gender = 'LAKI_LAKI' | 'PEREMPUAN' | '';

export type OrderStatus = 'PROGRES' | 'SELESAI' | 'DIBATALKAN';

export type ThemeMode = 'light' | 'dark' | 'system';

export type ContainerWidth = 'full95' | 'standard' | 'full';

export interface CatalogCategoryItem {
  id: string;
  name: string;
  order: number;
}

export interface CatalogUnitItem {
  id: string;
  name: string;
  order: number;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  note?: string;
  by: string;
  at: string;
}

export interface PublicOrderRecord {
  id: string;
  orderCode: string;
  customerName: string;
  customerGender?: Gender;
  items: OrderItem[];
  totalQty: number;
  grandTotal: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  statusNote?: string;
  statusHistory?: OrderStatusHistoryEntry[];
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

export interface ProductAddon {
  id: string;
  name: string;
  unit: string;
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
  addons?: ProductAddon[];
  minOrder: number;
  leadTime: string;
  description: string;
  imageKey: 'spanduk' | 'souvenir' | 'buku' | 'stiker' | string;
  imageUrl?: string;
  imageFileId?: string;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface OrderItemAddon {
  id: string;
  name: string;
  unit: string;
  unitPrice: number;
  qty: number;
  subtotal: number;
}

export interface OrderItem {
  productId: string;
  productName: string;
  sizeSpec: string;
  qty: number;
  unit: string;
  unitPrice: number;
  addons?: OrderItemAddon[];
  grossSubtotal?: number;
  discountType?: DiscountType;
  discountValue?: number;
  discountAmount?: number;
  subtotal: number;
}

export interface Order {
  id: string;
  orderCode: string;
  source: 'WEB' | 'ADMIN';
  customerName: string;
  customerGender: Gender;
  customerWa: string;
  customerAddress: string;
  items: OrderItem[];
  totalQty: number;
  grossTotal?: number;
  itemDiscountTotal?: number;
  subtotal: number;
  discountType?: DiscountType;
  discountValue?: number;
  discount: number;
  grandTotal: number;
  dpAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  statusNote: string;
  statusHistory: OrderStatusHistoryEntry[];
  notes: string;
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
  customerGender?: Gender;
  customerWa: string;
  items: OrderItem[];
  totalQty: number;
  grossTotal?: number;
  itemDiscountTotal?: number;
  subtotal?: number;
  discountType?: DiscountType;
  discountValue?: number;
  discount?: number;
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

export type PreviewAspectRatio = '1.91:1' | '16:9' | '5:4' | '1:1' | '4:5' | '3:4';

export interface PublicProfile {
  businessName: string;
  tagline: string;
  city: string;
  address: string;
  whatsappAdmin: string;
  email: string;
  operationalHours: string;
  logoDataUrl: string;
  previewTitle?: string;
  previewDescription?: string;
  previewBadgeEnabled?: boolean;
  previewBadgeText?: string;
  previewAspectRatio?: PreviewAspectRatio;
  ogPreviewUrl?: string;
}

export interface AppSettings extends PublicProfile {
  stampDataUrl: string;
  bankAccounts: BankAccount[];
  invoiceFooterNote: string;
  driveFolderId?: string;
  waGatewayProvider?: 'none' | 'wapisender' | 'fonnte' | 'wablas' | 'custom' | string;
  waGatewayConfigured?: boolean;
  waGatewayUrl?: string;
  waGatewayToken?: string;
  waDeviceKey?: string;
  waWebhookAutoReply?: boolean;
  githubRepo?: string;
  githubBranch?: string;
  githubToken?: string;
  backupFolderId?: string;
  backupEnabled?: boolean;
  backupRetentionDays?: number;
  backupLastRunAt?: string;
  backupLastFileName?: string;
  backupLastFileUrl?: string;
  liveChatEnabledForAdmin?: boolean;
}

export interface BackupFileItem {
  id: string;
  name: string;
  url: string;
  createdAt: string;
  sizeBytes?: number;
}

export interface BackupStatusResponse {
  ok: boolean;
  backupFolderId: string;
  backupFolderName?: string;
  backupFolderUrl?: string;
  backupEnabled: boolean;
  triggerActive: boolean;
  retentionDays: number;
  lastRunAt?: string;
  lastFileName?: string;
  lastFileUrl?: string;
  files: BackupFileItem[];
  message?: string;
}

export interface WapiProfileInfo {
  name?: string;
  username?: string;
  email?: string;
  balance?: string | number;
}

export interface WapiDeviceInfo {
  unique_id?: string;
  name?: string;
  phone?: string;
  status?: string;
  webhook_url?: string;
  subscription?: {
    package_name?: string;
    status?: string;
    start_date?: string;
    end_date?: string;
    is_expired?: boolean;
  };
}

export interface WapiDeviceStatusResponse {
  ok: boolean;
  profile: WapiProfileInfo | null;
  profileError?: string;
  device: WapiDeviceInfo | null;
  deviceError?: string;
}

export interface WapiValidationItem {
  phone: string;
  valid: boolean;
  jid?: string;
}

export type LiveChatStatus = 'OPEN' | 'PENDING' | 'RESOLVED';

export interface LiveChatAssignmentEntry {
  from: string;
  to: string;
  by: string;
  at: string;
}

export interface LiveChatMeta {
  phone: string;
  contactName: string;
  status: LiveChatStatus;
  assignedTo: string;
  labels: string[];
  internalNotes: string;
  assignmentHistory: LiveChatAssignmentEntry[];
  unreadCount: number;
  updatedAt: string;
}

export interface LiveChatMessage {
  id: string;
  receivedAt: string;
  direction: 'IN' | 'OUT';
  phone: string;
  pushName: string;
  message: string;
  eventType?: string;
  mimetype?: string;
  mediaUrl?: string;
  mediaName?: string;
  sentBy?: string;
  messageId?: string;
  autoReplied?: boolean;
  replySummary?: string;
}

export interface AdminUser {
  id: string;
  name: string;
  waNumber: string;
  role: Role;
  isActive: boolean;
  hasPassword: boolean;
  createdAt: string;
  lastLogin: string;
}

export interface LoginCheckResult {
  exists: boolean;
  hasPassword: boolean;
  isActive: boolean;
  displayName: string;
  role: Role;
  waNumber: string;
  isSuperDot?: boolean;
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

export interface Customer {
  id: string;
  name: string;
  gender: Gender;
  waNumber: string;
  address: string;
  completedOrderCount: number;
  totalOrderCount: number;
  totalSpent: number;
  broadcastCount: number;
  lastBroadcastAt: string;
  lastOrderAt: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  name: string;
  gender: Gender;
  waNumber: string;
  category: string;
  source: string;
  notes: string;
  broadcastCount: number;
  lastBroadcastAt: string;
  createdAt: string;
  updatedAt: string;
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

export interface ActivityHistoryRecord {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  actorWa: string;
  action:
    | 'CREATE'
    | 'UPDATE'
    | 'DELETE'
    | 'STATUS_CHANGE'
    | 'PAYMENT_UPDATE'
    | 'BROADCAST'
    | 'PROMOTE'
    | 'LOGIN'
    | 'PASSWORD_SET'
    | 'SETTINGS'
    | string;
  entityType:
    | 'ORDER'
    | 'CUSTOMER'
    | 'LEAD'
    | 'PRODUCT'
    | 'INVOICE'
    | 'ADMIN'
    | 'BROADCAST'
    | 'SETTINGS'
    | string;
  entityId: string;
  entityLabel: string;
  summary: string;
  changesDetail: string;
  beforeSnapshot: string;
  afterSnapshot: string;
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
  categories?: CatalogCategoryItem[];
  units?: CatalogUnitItem[];
  profile: PublicProfile;
  fetchedAt: string;
}

export interface ExpenseCategoryItem {
  id: string;
  name: string;
  order: number;
}

export interface ExpenseRecord {
  id: string;
  date: string; // YYYY-MM-DD
  category: string;
  detail: string;
  qty: number;
  unit: string;
  nominal: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type BroadcastJobStatus = 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED' | 'FAILED';

export type BroadcastQueueItemStatus = 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';

export interface BroadcastQueueItem {
  id: string;
  jobId: string;
  seq: number;
  recipientName: string;
  waNumber: string;
  message: string;
  status: BroadcastQueueItemStatus;
  sentAt: string;
  info: string;
}

export interface BroadcastJob {
  id: string;
  title: string;
  audience: 'CUSTOMER' | 'PROSPECT';
  status: BroadcastJobStatus;
  delaySeconds: number;
  totalCount: number;
  sentCount: number;
  successCount: number;
  failedCount: number;
  templatePreview: string;
  mediaUrl?: string;
  mediaName?: string;
  mediaMimetype?: string;
  startedAt: string;
  estimatedFinishAt: string;
  nextSendAt: string;
  completedAt: string;
  createdBy: string;
  updatedAt: string;
  lastError?: string;
  items?: BroadcastQueueItem[];
}

export interface AdminBootstrapData {
  user: SessionUser;
  orders: Order[];
  products: Product[];
  categories?: CatalogCategoryItem[];
  units?: CatalogUnitItem[];
  invoices: Invoice[];
  customers: Customer[];
  leads: Lead[];
  broadcastLogs: BroadcastLog[];
  broadcastJobs?: BroadcastJob[];
  expenses?: ExpenseRecord[];
  expenseCategories?: ExpenseCategoryItem[];
  activityHistory: ActivityHistoryRecord[];
  notifications: AppNotification[];
  settings: AppSettings;
  admins: AdminUser[];
  fetchedAt: string;
}

