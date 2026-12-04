export type ProductCategory =
  | 'Software & Web Apps'
  | 'Browser Extensions & Plugins'
  | 'APIs, Cloud & Integrations'
  | 'AI Systems & Automations'
  | 'UI/UX & Productivity Systems'
  | 'Maintenance & Retainers';

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductCatalogEntry {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  edition: string;
  priceCents: number;
  initialStock: number;
  totalStock: number;
  imageUrl: string | null;
  tagline: string;
  description: string;
  leadTime: string;
  specs: ProductSpec[];
}

export interface ProductPublicView extends ProductCatalogEntry {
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
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  freeShippingThresholdCents: number;
}

export interface ShippingDetails {
  fullName: string;
  email: string;
  addressLine1: string;
  city: string;
  postalCode: string;
  country: string;
}

export interface PaymentSummary {
  tokenId: string;
  brand: string;
  last4: string;
  expMonth: string;
  expYear: string;
  cardholderName: string;
  authorizedAt: number;
}

export interface OrderItemSnapshot {
  productId: string;
  sku: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface OrderRecord {
  orderId: string;
  idempotencyKey: string;
  sessionId: string;
  customerEmail?: string;
  createdAt: number;
  status: 'confirmed';
  items: OrderItemSnapshot[];
  totals: CartTotals;
  shipping: ShippingDetails;
  payment: PaymentSummary;
}

export interface InventoryLedgerState {
  products: Record<string, ProductCatalogEntry>;
  reservations: ReservationRecord[];
  orders: OrderRecord[];
}

export interface CatalogSnapshotResponse {
  serverTime: number;
  reservationTtlMs: number;
  products: ProductPublicView[];
  cart: {
    items: CartLineItem[];
    totals: CartTotals;
    earliestExpiry: number | null;
  };
}
