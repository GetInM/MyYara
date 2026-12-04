import type {
  CartLineItem,
  CartTotals,
  InventoryLedgerState,
  OrderItemSnapshot,
  OrderRecord,
  PaymentSummary,
  ProductCatalogEntry,
  ProductPublicView,
  ReservationRecord,
  ShippingDetails,
} from './types';

export const RESERVATION_TTL_MS = 10 * 60 * 1000;
export const FREE_SHIPPING_THRESHOLD_CENTS = 2500000; // ETB 25,000
export const STANDARD_SHIPPING_CENTS = 150000; // ETB 1,500 onboarding & setup
export const TAX_RATE = 0.15; // 15% VAT

export function formatCurrency(santim: number): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: santim % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(santim / 100);
  return `ETB ${formatted}`;
}

export function calculateTotals(items: Array<{ priceCents: number; qty: number }>): CartTotals {
  const subtotalCents = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  if (subtotalCents === 0) {
    return {
      subtotalCents: 0,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 0,
      freeShippingThresholdCents: FREE_SHIPPING_THRESHOLD_CENTS,
    };
  }
  const shippingCents = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : STANDARD_SHIPPING_CENTS;
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  return {
    subtotalCents,
    shippingCents,
    taxCents,
    totalCents: subtotalCents + shippingCents + taxCents,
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
    reservedStock,
    availableStock,
    myReservedQty: myReservation ? myReservation.qty : 0,
  };
}

export function buildCartForSession(
  state: InventoryLedgerState,
  sessionId: string,
  now: number
): { items: CartLineItem[]; totals: CartTotals; earliestExpiry: number | null } {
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

  return {
    items,
    totals: calculateTotals(items.map((i) => ({ priceCents: i.priceCents, qty: i.qty }))),
    earliestExpiry,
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

    // Refresh all other active reservations for this session so the cart shares a unified hold window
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

  // Atomic verification pass across every line item before any mutation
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

  // Atomic deduction pass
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
    });
  }

  clearSessionCart(state, sessionId);

  const totals = calculateTotals(
    orderItems.map((item) => ({ priceCents: item.unitPriceCents, qty: item.qty }))
  );

  const order: OrderRecord = {
    orderId,
    idempotencyKey,
    sessionId,
    createdAt: now,
    status: 'confirmed',
    items: orderItems,
    totals,
    shipping,
    payment,
  };

  state.orders.unshift(order);

  return {
    ok: true,
    idempotentReplay: false,
    order,
  };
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
