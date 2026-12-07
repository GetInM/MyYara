export const PRODUCT_CATEGORIES = [
  'Web Applications',
  'Mobile Applications',
  'Ecommerce Applications',
  'SMS (Student Management Systems)',
  'HMS (Hospital Management Systems)',
  'HRMS (Human Resource Management System)',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export type WooStockStatus = 'instock' | 'lowstock' | 'outofstock';

export type WooOrderStatus =
  | 'pending'
  | 'processing'
  | 'on-hold'
  | 'completed'
  | 'cancelled'
  | 'refunded';

export type WooSortOption =
  | 'menu_order'
  | 'price'
  | 'price-desc'
  | 'availability'
  | 'sku';

export type WooServiceType = 'booking' | 'digital' | 'subscription' | 'integration';

export interface WooExtensionConfig {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'active' | 'configured' | 'available';
  planLabel: string;
  targetTab: 'orders' | 'services' | 'messages' | 'marketing' | 'settings';
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductCatalogEntry {
  id: string;
  slug?: string;
  sku: string;
  name: string;
  category: ProductCategory;
  serviceType?: WooServiceType;
  edition: string;
  priceCents: number;
  regularPriceCents?: number;
  initialStock: number;
  totalStock: number;
  imageUrl: string | null;
  tagline: string;
  description: string;
  leadTime: string;
  deliverableLabel?: string;
  deliverableUrl?: string;
  specs: ProductSpec[];
}

export interface ProductPublicView extends ProductCatalogEntry {
  slug: string;
  serviceType: WooServiceType;
  stockStatus: WooStockStatus;
  reservedStock: number;
  availableStock: number;
  myReservedQty: number;
}

export interface ReservationRecord {
  sessionId: string;
  productId: string;
  qty: number;
  expiresAt: number;
  updatedAt: number;
}

export interface CartLineItem {
  productId: string;
  slug: string;
  sku: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  qty: number;
  lineTotalCents: number;
  expiresAt: number;
  availableAfterCurrent: number;
  imageUrl: string | null;
}

export interface CartTotals {
  subtotalCents: number;
  discountCents: number;
  couponCode?: string | null;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  freeShippingThresholdCents: number;
}

export interface ShippingDetails {
  fullName: string;
  email: string;
  company?: string;
  addressLine1: string;
  city: string;
  postalCode: string;
  country: string;
  orderNotes?: string;
}

export type BankTransferChannel = 'CBE' | 'Telebirr';

export interface BankAccountInfo {
  channel: BankTransferChannel;
  label: string;
  accountNumber: string;
  accountName: string;
}

export const COMPANY_BANK_ACCOUNTS: readonly BankAccountInfo[] = [
  {
    channel: 'CBE',
    label: 'Commercial Bank of Ethiopia (CBE)',
    accountNumber: '1000355122933',
    accountName: 'Yara Technologies · Abdulaziz Alemu',
  },
  {
    channel: 'Telebirr',
    label: 'Telebirr',
    accountNumber: '+251902452700',
    accountName: 'Yara Technologies · Abdulaziz Alemu',
  },
] as const;

export interface PaymentReceiptMeta {
  receiptId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
  url: string;
}

export interface PaymentSummary {
  method?: 'card' | 'bank_transfer';
  tokenId: string;
  brand: string;
  last4: string;
  expMonth: string;
  expYear: string;
  cardholderName: string;
  authorizedAt: number;
  bankChannel?: BankTransferChannel;
  bankAccountNumber?: string;
  transferReference?: string;
  receipt?: PaymentReceiptMeta;
}

export interface OrderItemSnapshot {
  productId: string;
  sku: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  lineTotalCents: number;
  deliverableLabel?: string;
  deliverableUrl?: string;
}

export interface OrderNoteRecord {
  id: string;
  author: string;
  note: string;
  customerVisible: boolean;
  createdAt: number;
}

export interface OrderRecord {
  orderId: string;
  orderKey?: string;
  idempotencyKey: string;
  sessionId: string;
  customerEmail?: string;
  createdAt: number;
  updatedAt?: number;
  status: WooOrderStatus;
  paymentMethodTitle?: string;
  items: OrderItemSnapshot[];
  totals: CartTotals;
  shipping: ShippingDetails;
  payment: PaymentSummary;
  orderNotes?: OrderNoteRecord[];
}

export interface WooDownloadItem {
  id: string;
  source: 'order' | 'conversation';
  title: string;
  url: string;
  note?: string;
  orderId?: string;
  productName?: string;
  grantedAt: number;
}

export interface WooAnalyticsSummary {
  grossSalesCents: number;
  netSalesCents: number;
  totalOrders: number;
  processingOrders: number;
  completedOrders: number;
  onHoldOrders: number;
  cancelledOrRefundedOrders: number;
  averageOrderValueCents: number;
  openSlots: number;
  totalServices: number;
  categoryCounts: Record<ProductCategory, number>;
}

export interface StoreNoticeRecord {
  id: string;
  type: 'success' | 'info' | 'error';
  text: string;
  actionLabel?: string;
  actionTarget?: 'cart' | 'checkout' | 'shop' | 'account' | 'orders';
}

export interface InventoryLedgerState {
  products: Record<string, ProductCatalogEntry>;
  reservations: ReservationRecord[];
  orders: OrderRecord[];
  sessionCoupons?: Record<string, string>;
}

export interface CatalogSnapshotResponse {
  serverTime: number;
  reservationTtlMs: number;
  products: ProductPublicView[];
  cart: {
    items: CartLineItem[];
    totals: CartTotals;
    earliestExpiry: number | null;
    needsPayment: boolean;
  };
}
