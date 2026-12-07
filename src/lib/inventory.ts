import type {
  CartLineItem,
  CartTotals,
  InventoryLedgerState,
  OrderItemSnapshot,
  OrderRecord,
  PaymentSummary,
  ProductCatalogEntry,
  ProductCategory,
  ProductPublicView,
  ReservationRecord,
  ShippingDetails,
  WooExtensionConfig,
  WooOrderStatus,
  WooServiceType,
  WooSortOption,
  WooStockStatus,
} from './types';

export const RESERVATION_TTL_MS = 10 * 60 * 1000;
export const FREE_SHIPPING_THRESHOLD_CENTS = 2500000; // ETB 25,000
export const STANDARD_SHIPPING_CENTS = 150000; // ETB 1,500 onboarding & setup
export const TAX_RATE = 0.15; // 15% VAT

export interface CouponDefinition {
  code: string;
  discountPercent: number;
  description: string;
  minSubtotalCents?: number;
}

export const WOO_COUPONS: Record<string, CouponDefinition> = {
  YARA10: {
    code: 'YARA10',
    discountPercent: 10,
    description: '10% client project kickoff discount',
  },
  STARTUP5: {
    code: 'STARTUP5',
    discountPercent: 5,
    description: '5% startup builder credit',
  },
};

export const WOO_ORDER_STATUS_META: Record<
  WooOrderStatus,
  { label: string; description: string }
> = {
  pending: {
    label: 'Pending payment',
    description: 'Order received, awaiting payment authorization.',
  },
  processing: {
    label: 'Processing',
    description: 'Payment confirmed; engineering sprint queued and in progress.',
  },
  'on-hold': {
    label: 'On hold',
    description: 'Awaiting client kickoff scope confirmation or asset handover.',
  },
  completed: {
    label: 'Completed',
    description: 'Project deliverables finalized and downloadable.',
  },
  cancelled: {
    label: 'Cancelled',
    description: 'Order cancelled and sprint slots released.',
  },
  refunded: {
    label: 'Refunded',
    description: 'Payment refunded and sprint slots released.',
  },
};

export const WOO_SERVICE_TYPE_META: Record<
  WooServiceType,
  { label: string; shortLabel: string; description: string }
> = {
  booking: {
    label: 'Sprint Bookings',
    shortLabel: 'Sprint Booking',
    description: 'Dedicated engineering build slots protected by 10-minute cart reservation.',
  },
  digital: {
    label: 'Extensions & Kits',
    shortLabel: 'Digital / Plugin',
    description: 'Browser extensions, IDE/CMS plugins, and UI/UX design systems with downloadable bundles.',
  },
  integration: {
    label: 'APIs & AI Systems',
    shortLabel: 'API & Automation',
    description: 'Payment gateways, cloud CI/CD pipelines, and RAG AI workflow integrations.',
  },
  subscription: {
    label: 'Retainer Subscriptions',
    shortLabel: 'Monthly Retainer',
    description: 'Recurring engineering SLA coverage with guaranteed 4-hour response.',
  },
};

export const WOO_PLATFORM_EXTENSIONS: WooExtensionConfig[] = [
  {
    id: 'ext-bookings',
    name: 'Yara Bookings · 10-Min Slot Hold',
    category: 'Capacity & Scheduling',
    description:
      'Reserves live engineering sprint slots atomically for 10 minutes at add-to-cart and automatically releases expired or cancelled holds.',
    status: 'active',
    planLabel: 'Core Module · Active',
    targetTab: 'orders',
  },
  {
    id: 'ext-payments',
    name: 'Yara Payments & Local ETB Gateways',
    category: 'Payments',
    description:
      'Tokenized card checkout with Luhn/CVC verification and webhook settlement support for Chapa, Telebirr, and bank transfer callbacks.',
    status: 'active',
    planLabel: 'ETB Ready · Active',
    targetTab: 'settings',
  },
  {
    id: 'ext-subscriptions',
    name: 'Yara Subscriptions · Monthly SLA',
    category: 'Recurring Revenue',
    description:
      'Powers monthly engineering retainers with dedicated priority hours, security patch cycles, and direct developer SLA portal access.',
    status: 'active',
    planLabel: 'Retainer Engine · Active',
    targetTab: 'services',
  },
  {
    id: 'ext-tax-shipping',
    name: 'Automated 15% VAT & Onboarding Rules',
    category: 'Taxes & Fulfillment',
    description:
      'Server-authoritative 15% Ethiopian VAT calculation plus ETB 1,500 onboarding & setup fee waived automatically above ETB 25,000.',
    status: 'active',
    planLabel: 'Ethiopia Tax · Active',
    targetTab: 'settings',
  },
  {
    id: 'ext-marketing-coupons',
    name: 'Yara Coupons & Kickoff Promos',
    category: 'Marketing',
    description:
      'Server-validated promotional codes (YARA10 for 10% kickoff discount, STARTUP5 for 5% builder credit) applied cleanly to cart and checkout.',
    status: 'active',
    planLabel: '2 Active Coupons',
    targetTab: 'marketing',
  },
  {
    id: 'ext-realtime-inbox',
    name: 'Direct Customer ↔ Admin Live Inbox',
    category: 'Customer Support',
    description:
      'Real-time Socket.IO messaging threads with product cards, private deliverable links, quick-reply templates, and throttled email alerts.',
    status: 'active',
    planLabel: 'Socket.IO · Active',
    targetTab: 'messages',
  },
];

export function deriveWooServiceType(
  category: ProductCategory,
  explicit?: WooServiceType
): WooServiceType {
  if (explicit) return explicit;
  if (
    category === 'SMS (Student Management Systems)' ||
    category === 'HMS (Hospital Management Systems)' ||
    category === 'HRMS (Human Resource Management System)'
  ) {
    return 'subscription';
  }
  if (category === 'Mobile Applications') {
    return 'digital';
  }
  if (category === 'Ecommerce Applications') {
    return 'integration';
  }
  return 'booking';
}

export function slugifyProductName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'service';
}

export function deriveWooStockStatus(availableStock: number): WooStockStatus {
  if (availableStock <= 0) return 'outofstock';
  if (availableStock <= 2) return 'lowstock';
  return 'instock';
}

export function normalizeWooOrderStatus(status: string | undefined): WooOrderStatus {
  if (
    status === 'pending' ||
    status === 'processing' ||
    status === 'on-hold' ||
    status === 'completed' ||
    status === 'cancelled' ||
    status === 'refunded'
  ) {
    return status;
  }
  // Map legacy 'confirmed' orders cleanly to WooCommerce 'processing'
  return 'processing';
}

export function formatCurrency(santim: number): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: santim % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(santim / 100);
  return `ETB ${formatted}`;
}

export function validateCouponCode(
  rawCode: string,
  subtotalCents: number
): { ok: true; coupon: CouponDefinition } | { ok: false; message: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { ok: false, message: 'Enter a promo or coupon code.' };
  }
  const found = WOO_COUPONS[code];
  if (!found) {
    return {
      ok: false,
      message: `Coupon "${code}" does not exist. Try YARA10 or STARTUP5.`,
    };
  }
  if (found.minSubtotalCents && subtotalCents < found.minSubtotalCents) {
    return {
      ok: false,
      message: `Coupon "${code}" requires a minimum spend of ${formatCurrency(found.minSubtotalCents)}.`,
    };
  }
  return { ok: true, coupon: found };
}

export function calculateTotals(
  items: Array<{ priceCents: number; qty: number }>,
  couponCode?: string | null
): CartTotals {
  const subtotalCents = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  if (subtotalCents === 0) {
    return {
      subtotalCents: 0,
      discountCents: 0,
      couponCode: couponCode ?? null,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 0,
      freeShippingThresholdCents: FREE_SHIPPING_THRESHOLD_CENTS,
    };
  }

  const normalizedCode = couponCode ? couponCode.trim().toUpperCase() : null;
  const coupon = normalizedCode ? WOO_COUPONS[normalizedCode] : undefined;
  const discountCents = coupon ? Math.round((subtotalCents * coupon.discountPercent) / 100) : 0;
  const discountedSubtotal = Math.max(0, subtotalCents - discountCents);

  const shippingCents =
    discountedSubtotal >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : STANDARD_SHIPPING_CENTS;
  const taxCents = Math.round(discountedSubtotal * TAX_RATE);

  return {
    subtotalCents,
    discountCents,
    couponCode: coupon ? coupon.code : null,
    shippingCents,
    taxCents,
    totalCents: discountedSubtotal + shippingCents + taxCents,
    freeShippingThresholdCents: FREE_SHIPPING_THRESHOLD_CENTS,
  };
}

export function reapExpiredReservations(
  state: InventoryLedgerState,
  now: number
): { expiredCount: number; affectedProductIds: string[] } {
  const affected = new Set<string>();
  let expiredCount = 0;
  const active: ReservationRecord[] = [];

  for (const res of state.reservations) {
    if (res.expiresAt <= now) {
      expiredCount += 1;
      affected.add(res.productId);
    } else {
      active.push(res);
    }
  }

  state.reservations = active;
  return {
    expiredCount,
    affectedProductIds: Array.from(affected),
  };
}

export function getReservedCount(
  state: InventoryLedgerState,
  productId: string,
  now: number,
  excludeSessionId?: string
): number {
  return state.reservations.reduce((sum, res) => {
    if (res.productId !== productId) return sum;
    if (res.expiresAt <= now) return sum;
    if (excludeSessionId && res.sessionId === excludeSessionId) return sum;
    return sum + res.qty;
  }, 0);
}

export function getProductPublicView(
  state: InventoryLedgerState,
  productId: string,
  sessionId: string,
  now: number
): ProductPublicView | null {
  const entry = state.products[productId];
  if (!entry) return null;

  const reservedStock = getReservedCount(state, productId, now);
  const myReservation = state.reservations.find(
    (r) => r.productId === productId && r.sessionId === sessionId && r.expiresAt > now
  );
  const availableStock = Math.max(0, entry.totalStock - reservedStock);

  return {
    ...entry,
    slug: entry.slug || slugifyProductName(entry.name),
    serviceType: deriveWooServiceType(entry.category, entry.serviceType),
    stockStatus: deriveWooStockStatus(availableStock),
    reservedStock,
    availableStock,
    myReservedQty: myReservation ? myReservation.qty : 0,
  };
}

export function queryAndSortProducts(
  products: ProductPublicView[],
  filters: {
    category?: 'All' | ProductCategory;
    serviceType?: 'All' | WooServiceType;
    search?: string;
    minPriceCents?: number;
    maxPriceCents?: number;
    inStockOnly?: boolean;
    orderby?: WooSortOption;
  }
): ProductPublicView[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  const filtered = products.filter((p) => {
    if (filters.category && filters.category !== 'All' && p.category !== filters.category) {
      return false;
    }
    if (
      filters.serviceType &&
      filters.serviceType !== 'All' &&
      p.serviceType !== filters.serviceType
    ) {
      return false;
    }
    if (typeof filters.minPriceCents === 'number' && p.priceCents < filters.minPriceCents) {
      return false;
    }
    if (typeof filters.maxPriceCents === 'number' && p.priceCents > filters.maxPriceCents) {
      return false;
    }
    if (filters.inStockOnly && p.availableStock <= 0) {
      return false;
    }
    if (q) {
      const hay = `${p.name} ${p.sku} ${p.category} ${p.serviceType} ${p.tagline} ${p.description} ${p.slug}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  switch (filters.orderby) {
    case 'price':
      sorted.sort((a, b) => a.priceCents - b.priceCents);
      break;
    case 'price-desc':
      sorted.sort((a, b) => b.priceCents - a.priceCents);
      break;
    case 'availability':
      sorted.sort((a, b) => b.availableStock - a.availableStock);
      break;
    case 'sku':
      sorted.sort((a, b) => a.sku.localeCompare(b.sku));
      break;
    default:
      break;
  }
  return sorted;
}

export function buildCartForSession(
  state: InventoryLedgerState,
  sessionId: string,
  now: number
): {
  items: CartLineItem[];
  totals: CartTotals;
  earliestExpiry: number | null;
  needsPayment: boolean;
} {
  const sessionRes = state.reservations.filter(
    (r) => r.sessionId === sessionId && r.expiresAt > now && r.qty > 0
  );

  const items: CartLineItem[] = [];
  let earliestExpiry: number | null = null;

  for (const res of sessionRes) {
    const product = state.products[res.productId];
    if (!product) continue;

    const otherReserved = getReservedCount(state, res.productId, now, sessionId);
    const maxForSession = Math.max(0, product.totalStock - otherReserved);
    const availableAfterCurrent = Math.max(0, maxForSession - res.qty);

    if (earliestExpiry === null || res.expiresAt < earliestExpiry) {
      earliestExpiry = res.expiresAt;
    }

    items.push({
      productId: product.id,
      slug: product.slug || slugifyProductName(product.name),
      sku: product.sku,
      name: product.name,
      category: product.category,
      priceCents: product.priceCents,
      qty: res.qty,
      lineTotalCents: product.priceCents * res.qty,
      expiresAt: res.expiresAt,
      availableAfterCurrent,
      imageUrl: product.imageUrl,
    });
  }

  const couponCode = state.sessionCoupons?.[sessionId] ?? null;
  const totals = calculateTotals(
    items.map((i) => ({ priceCents: i.priceCents, qty: i.qty })),
    couponCode
  );

  return {
    items,
    totals,
    earliestExpiry,
    needsPayment: items.length > 0 && totals.totalCents > 0,
  };
}

export type ReserveResult =
  | {
      ok: true;
      qty: number;
      availableStock: number;
    }
  | {
      ok: false;
      code: 'PRODUCT_NOT_FOUND' | 'INVALID_QUANTITY' | 'INSUFFICIENT_STOCK';
      message: string;
      maxAllowedForSession?: number;
      availableStock?: number;
    };

export function reserveProductForSession(
  state: InventoryLedgerState,
  sessionId: string,
  productId: string,
  desiredQty: number,
  now: number,
  ttlMs: number = RESERVATION_TTL_MS
): ReserveResult {
  reapExpiredReservations(state, now);

  const product = state.products[productId];
  if (!product) {
    return {
      ok: false,
      code: 'PRODUCT_NOT_FOUND',
      message: 'Product does not exist in catalog.',
    };
  }

  if (!Number.isInteger(desiredQty) || desiredQty < 0 || desiredQty > 99) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      message: 'Quantity must be a whole number between 0 and 99.',
    };
  }

  const otherReserved = getReservedCount(state, productId, now, sessionId);
  const maxAllowedForSession = Math.max(0, product.totalStock - otherReserved);

  if (desiredQty > maxAllowedForSession) {
    const currentView = getProductPublicView(state, productId, sessionId, now);
    return {
      ok: false,
      code: 'INSUFFICIENT_STOCK',
      message:
        maxAllowedForSession === 0
          ? `${product.name} is currently out of available stock.`
          : `Only ${maxAllowedForSession} unit${maxAllowedForSession === 1 ? '' : 's'} of ${product.name} available to reserve right now.`,
      maxAllowedForSession,
      availableStock: currentView?.availableStock ?? 0,
    };
  }

  const existingIndex = state.reservations.findIndex(
    (r) => r.sessionId === sessionId && r.productId === productId
  );

  if (desiredQty === 0) {
    if (existingIndex !== -1) {
      state.reservations.splice(existingIndex, 1);
    }
  } else {
    const nextExpiry = now + ttlMs;
    if (existingIndex !== -1) {
      state.reservations[existingIndex] = {
        sessionId,
        productId,
        qty: desiredQty,
        expiresAt: nextExpiry,
        updatedAt: now,
      };
    } else {
      state.reservations.push({
        sessionId,
        productId,
        qty: desiredQty,
        expiresAt: nextExpiry,
        updatedAt: now,
      });
    }

    for (const res of state.reservations) {
      if (res.sessionId === sessionId) {
        res.expiresAt = nextExpiry;
        res.updatedAt = now;
      }
    }
  }

  const updatedView = getProductPublicView(state, productId, sessionId, now)!;
  return {
    ok: true,
    qty: desiredQty,
    availableStock: updatedView.availableStock,
  };
}

export function clearSessionCart(state: InventoryLedgerState, sessionId: string): number {
  const before = state.reservations.length;
  state.reservations = state.reservations.filter((r) => r.sessionId !== sessionId);
  if (state.sessionCoupons && state.sessionCoupons[sessionId]) {
    delete state.sessionCoupons[sessionId];
  }
  return before - state.reservations.length;
}

export type CommitOrderResult =
  | {
      ok: true;
      idempotentReplay: boolean;
      order: OrderRecord;
    }
  | {
      ok: false;
      code: 'CART_EMPTY' | 'INSUFFICIENT_STOCK_AT_CHECKOUT';
      message: string;
      shortages?: Array<{ productId: string; name: string; requested: number; available: number }>;
    };

export function commitOrderAtomically(
  state: InventoryLedgerState,
  params: {
    sessionId: string;
    idempotencyKey: string;
    orderId: string;
    shipping: ShippingDetails;
    payment: PaymentSummary;
    now: number;
  }
): CommitOrderResult {
  const { sessionId, idempotencyKey, orderId, shipping, payment, now } = params;

  const existingOrder = state.orders.find((o) => o.idempotencyKey === idempotencyKey);
  if (existingOrder) {
    return {
      ok: true,
      idempotentReplay: true,
      order: existingOrder,
    };
  }

  reapExpiredReservations(state, now);

  const sessionRes = state.reservations.filter(
    (r) => r.sessionId === sessionId && r.expiresAt > now && r.qty > 0
  );

  if (sessionRes.length === 0) {
    return {
      ok: false,
      code: 'CART_EMPTY',
      message: 'Your cart reservation is empty or expired. Please add items again before checking out.',
    };
  }

  const shortages: Array<{ productId: string; name: string; requested: number; available: number }> = [];
  for (const res of sessionRes) {
    const product = state.products[res.productId];
    if (!product) {
      shortages.push({
        productId: res.productId,
        name: res.productId,
        requested: res.qty,
        available: 0,
      });
      continue;
    }
    const otherReserved = getReservedCount(state, res.productId, now, sessionId);
    const availableForSession = Math.max(0, product.totalStock - otherReserved);
    if (res.qty > availableForSession) {
      shortages.push({
        productId: product.id,
        name: product.name,
        requested: res.qty,
        available: availableForSession,
      });
    }
  }

  if (shortages.length > 0) {
    return {
      ok: false,
      code: 'INSUFFICIENT_STOCK_AT_CHECKOUT',
      message: 'One or more items exceeded available inventory before payment could be finalized.',
      shortages,
    };
  }

  const appliedCoupon = state.sessionCoupons?.[sessionId] ?? null;

  const orderItems: OrderItemSnapshot[] = [];
  for (const res of sessionRes) {
    const product = state.products[res.productId];
    product.totalStock -= res.qty;
    orderItems.push({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      qty: res.qty,
      unitPriceCents: product.priceCents,
      lineTotalCents: product.priceCents * res.qty,
      deliverableLabel: product.deliverableLabel,
      deliverableUrl: product.deliverableUrl,
    });
  }

  clearSessionCart(state, sessionId);

  const totals = calculateTotals(
    orderItems.map((item) => ({ priceCents: item.unitPriceCents, qty: item.qty })),
    appliedCoupon
  );

  const orderKey = `wc_yara_${now.toString(36)}_${orderId.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

  const isBankTransfer = payment.method === 'bank_transfer';
  const bankLabel = payment.bankChannel || payment.brand || 'Bank Transfer';
  const accountLabel = payment.bankAccountNumber ? ` (${payment.bankAccountNumber})` : '';
  const refLabel = payment.transferReference ? ` · Ref: ${payment.transferReference}` : '';

  const order: OrderRecord = {
    orderId,
    orderKey,
    idempotencyKey,
    sessionId,
    createdAt: now,
    updatedAt: now,
    status: isBankTransfer ? 'on-hold' : 'processing',
    paymentMethodTitle: isBankTransfer
      ? `Bank Transfer — ${bankLabel}${accountLabel}`
      : `${payment.brand} •••• ${payment.last4} (Tokenized Card)`,
    items: orderItems,
    totals,
    shipping,
    payment,
    orderNotes: [
      {
        id: `note_${now.toString(36)}_init`,
        author: 'Yara System',
        note: isBankTransfer
          ? `Order #${orderId} placed via ${bankLabel} bank transfer${accountLabel}${refLabel}. Receipt uploaded (${payment.receipt?.filename || 'attached'}) — awaiting admin verification.`
          : `Order #${orderId} payment authorized via ${payment.brand} ending ${payment.last4}. Status set to Processing.`,
        customerVisible: true,
        createdAt: now,
      },
    ],
  };

  state.orders.unshift(order);

  return {
    ok: true,
    idempotentReplay: false,
    order,
  };
}

export function transitionWooOrderStatus(
  state: InventoryLedgerState,
  params: {
    orderId: string;
    nextStatus?: WooOrderStatus;
    note?: string;
    customerVisible?: boolean;
    authorName: string;
    deliverableUrl?: string;
    deliverableLabel?: string;
    now: number;
  }
): { ok: true; order: OrderRecord; stockRestored: boolean } | { ok: false; message: string } {
  const order = state.orders.find((o) => o.orderId === params.orderId);
  if (!order) {
    return { ok: false, message: 'Order not found.' };
  }

  const prevStatus = normalizeWooOrderStatus(order.status);
  const nextStatus = params.nextStatus ? normalizeWooOrderStatus(params.nextStatus) : prevStatus;

  const isPrevInactive = prevStatus === 'cancelled' || prevStatus === 'refunded';
  const isNextInactive = nextStatus === 'cancelled' || nextStatus === 'refunded';
  let stockRestored = false;

  if (!isPrevInactive && isNextInactive) {
    // Restore booked sprint slots back into catalog inventory when order is cancelled or refunded
    for (const item of order.items) {
      const product = state.products[item.productId];
      if (product) {
        product.totalStock = Math.min(99, product.totalStock + item.qty);
        stockRestored = true;
      }
    }
  } else if (isPrevInactive && !isNextInactive) {
    for (const item of order.items) {
      const product = state.products[item.productId];
      if (product) {
        product.totalStock = Math.max(0, product.totalStock - item.qty);
      }
    }
  }

  order.status = nextStatus;
  order.updatedAt = params.now;

  if (params.deliverableUrl && params.deliverableUrl.trim()) {
    const cleanUrl = params.deliverableUrl.trim();
    const cleanLabel = params.deliverableLabel?.trim() || 'Project Deliverable Archive';
    order.items = order.items.map((item, idx) =>
      idx === 0
        ? { ...item, deliverableUrl: cleanUrl, deliverableLabel: cleanLabel }
        : item
    );
  }

  const notes = Array.isArray(order.orderNotes) ? [...order.orderNotes] : [];
  if (params.nextStatus && nextStatus !== prevStatus) {
    notes.unshift({
      id: `note_${params.now.toString(36)}_st`,
      author: params.authorName,
      note: `Order status changed from ${WOO_ORDER_STATUS_META[prevStatus].label} to ${WOO_ORDER_STATUS_META[nextStatus].label}.${
        stockRestored ? ' Reserved slots returned to catalog.' : ''
      }`,
      customerVisible: true,
      createdAt: params.now,
    });
  }

  if (params.note && params.note.trim()) {
    notes.unshift({
      id: `note_${params.now.toString(36)}_msg`,
      author: params.authorName,
      note: params.note.trim(),
      customerVisible: params.customerVisible !== false,
      createdAt: params.now,
    });
  }

  order.orderNotes = notes;
  return { ok: true, order, stockRestored };
}

export function restockCatalogToInitial(state: InventoryLedgerState): ProductCatalogEntry[] {
  const updated: ProductCatalogEntry[] = [];
  for (const product of Object.values(state.products)) {
    if (product.totalStock < product.initialStock) {
      product.totalStock = product.initialStock;
      updated.push(product);
    }
  }
  return updated;
}
