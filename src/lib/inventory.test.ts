import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESERVATION_TTL_MS,
  buildCartForSession,
  calculateTotals,
  commitOrderAtomically,
  deriveWooServiceType,
  formatCurrency,
  getProductPublicView,
  queryAndSortProducts,
  reapExpiredReservations,
  reserveProductForSession,
  restockCatalogToInitial,
  transitionWooOrderStatus,
  validateCouponCode,
} from './inventory';
import type { InventoryLedgerState } from './types';

function makeTestState(): InventoryLedgerState {
  return {
    products: {
      lamp: {
        id: 'lamp',
        sku: 'YRA-WEB-01',
        name: 'Custom Micro-SaaS Web Application',
        category: 'Web Applications',
        edition: 'Sprint 04',
        priceCents: 2000000, // ETB 20,000
        initialStock: 3,
        totalStock: 3,
        imageUrl: null,
        tagline: 'Full-stack TypeScript SaaS platform',
        description: 'Custom SaaS engineering.',
        leadTime: '3-4 weeks delivery',
        specs: [],
      },
      clock: {
        id: 'clock',
        sku: 'YRA-MOB-01',
        name: 'Android & iOS Business Mobile App',
        category: 'Mobile Applications',
        edition: 'Sprint 02',
        priceCents: 1000000, // ETB 10,000
        initialStock: 2,
        totalStock: 2,
        imageUrl: null,
        tagline: 'Manifest V3 extension engineering',
        description: 'Browser extension service.',
        leadTime: '10-14 days delivery',
        specs: [],
      },
    },
    reservations: [],
    orders: [],
  };
}

test('reserves stock for a session and prevents concurrent overselling', () => {
  const state = makeTestState();
  const now = 1_000_000;

  // Buyer A reserves 2 of 3 lamps
  const resA = reserveProductForSession(state, 'buyer-a', 'lamp', 2, now);
  assert.equal(resA.ok, true);
  if (resA.ok) {
    assert.equal(resA.qty, 2);
    assert.equal(resA.availableStock, 1);
  }

  // Buyer B tries to reserve 2 lamps when only 1 remains -> rejected!
  const resBAttempt1 = reserveProductForSession(state, 'buyer-b', 'lamp', 2, now + 100);
  assert.equal(resBAttempt1.ok, false);
  if (!resBAttempt1.ok) {
    assert.equal(resBAttempt1.code, 'INSUFFICIENT_STOCK');
    assert.equal(resBAttempt1.maxAllowedForSession, 1);
  }

  // Buyer B reserves the remaining 1 lamp -> succeeds, availableStock becomes 0
  const resBAttempt2 = reserveProductForSession(state, 'buyer-b', 'lamp', 1, now + 200);
  assert.equal(resBAttempt2.ok, true);
  if (resBAttempt2.ok) {
    assert.equal(resBAttempt2.availableStock, 0);
  }

  // Buyer C cannot reserve any lamps
  const resC = reserveProductForSession(state, 'buyer-c', 'lamp', 1, now + 300);
  assert.equal(resC.ok, false);

  const view = getProductPublicView(state, 'lamp', 'buyer-c', now + 300)!;
  assert.equal(view.totalStock, 3);
  assert.equal(view.reservedStock, 3);
  assert.equal(view.availableStock, 0);
});

test('expired reservations are reaped and inventory returns to pool', () => {
  const state = makeTestState();
  const now = 5_000_000;

  reserveProductForSession(state, 'buyer-a', 'clock', 2, now);
  assert.equal(getProductPublicView(state, 'clock', 'buyer-b', now + 1000)?.availableStock, 0);

  // Advance past TTL
  const expiredAt = now + RESERVATION_TTL_MS + 1;
  const reaped = reapExpiredReservations(state, expiredAt);
  assert.equal(reaped.expiredCount, 1);
  assert.deepEqual(reaped.affectedProductIds, ['clock']);

  const viewAfter = getProductPublicView(state, 'clock', 'buyer-b', expiredAt)!;
  assert.equal(viewAfter.reservedStock, 0);
  assert.equal(viewAfter.availableStock, 2);
});

test('atomic checkout deducts physical stock, calculates server totals, and supports idempotent replay', () => {
  const state = makeTestState();
  const now = 2_000_000;

  reserveProductForSession(state, 'buyer-a', 'lamp', 1, now);
  reserveProductForSession(state, 'buyer-a', 'clock', 1, now);

  const shipping = {
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    addressLine1: '100 Studio Way',
    city: 'London',
    postalCode: 'SW1A 1AA',
    country: 'UK',
  };
  const payment = {
    tokenId: 'pm_tok_abc123',
    brand: 'Visa',
    last4: '4242',
    expMonth: '12',
    expYear: '2029',
    cardholderName: 'Ada Lovelace',
    authorizedAt: now + 500,
  };

  const commit1 = commitOrderAtomically(state, {
    sessionId: 'buyer-a',
    idempotencyKey: 'idem-001',
    orderId: 'YARA-1001',
    shipping,
    payment,
    now: now + 500,
  });

  assert.equal(commit1.ok, true);
  if (commit1.ok) {
    assert.equal(commit1.idempotentReplay, false);
    assert.equal(commit1.order.status, 'processing');
    assert.equal(commit1.order.totals.subtotalCents, 3000000); // ETB 30,000
    assert.equal(commit1.order.totals.shippingCents, 0); // complimentary onboarding >= ETB 25,000
    assert.equal(commit1.order.totals.taxCents, 450000); // 15% VAT on ETB 30,000
    assert.equal(commit1.order.totals.totalCents, 3450000); // ETB 34,500
  }

  // Physical stock permanently deducted
  assert.equal(state.products.lamp.totalStock, 2);
  assert.equal(state.products.clock.totalStock, 1);
  assert.equal(buildCartForSession(state, 'buyer-a', now + 600).items.length, 0);

  // Idempotent retry returns same order without double-deducting stock
  const commitReplay = commitOrderAtomically(state, {
    sessionId: 'buyer-a',
    idempotencyKey: 'idem-001',
    orderId: 'YARA-9999',
    shipping,
    payment,
    now: now + 700,
  });

  assert.equal(commitReplay.ok, true);
  if (commitReplay.ok) {
    assert.equal(commitReplay.idempotentReplay, true);
    assert.equal(commitReplay.order.orderId, 'YARA-1001');
  }
  assert.equal(state.products.lamp.totalStock, 2);
  assert.equal(state.products.clock.totalStock, 1);
});

test('WooCommerce coupons apply server discounts and order cancel restores slots', () => {
  const validCoupon = validateCouponCode('yara10', 2000000);
  assert.equal(validCoupon.ok, true);
  const invalidCoupon = validateCouponCode('BOGUS', 2000000);
  assert.equal(invalidCoupon.ok, false);

  const totals = calculateTotals([{ priceCents: 2000000, qty: 1 }], 'YARA10');
  assert.equal(totals.discountCents, 200000);
  assert.equal(totals.couponCode, 'YARA10');

  const state = makeTestState();
  const now = 3_000_000;
  reserveProductForSession(state, 'cust-1', 'clock', 1, now);
  const res = commitOrderAtomically(state, {
    sessionId: 'cust-1',
    idempotencyKey: 'idem-woo-1',
    orderId: 'YARA-1041',
    shipping: {
      fullName: 'Hanna Girma',
      email: 'hanna@example.com',
      addressLine1: 'Bole Road',
      city: 'Addis Ababa',
      postalCode: '1000',
      country: 'Ethiopia',
    },
    payment: {
      tokenId: 'pm_tok_999',
      brand: 'Visa',
      last4: '4242',
      expMonth: '09',
      expYear: '2029',
      cardholderName: 'Hanna Girma',
      authorizedAt: now,
    },
    now,
  });
  assert.equal(res.ok, true);
  assert.equal(state.products.clock.totalStock, 1);

  const cancelled = transitionWooOrderStatus(state, {
    orderId: 'YARA-1041',
    nextStatus: 'cancelled',
    note: 'Client rescheduled sprint window.',
    authorName: 'Abdulaziz Alemu',
    now: now + 5000,
  });
  assert.equal(cancelled.ok, true);
  if (cancelled.ok) {
    assert.equal(cancelled.order.status, 'cancelled');
    assert.equal(cancelled.stockRestored, true);
    assert.equal(state.products.clock.totalStock, 2);
  }
});

test('WooCommerce product archive filter & sort work cleanly', () => {
  const state = makeTestState();
  const now = 1_000_000;
  const views = Object.keys(state.products).map((id) =>
    getProductPublicView(state, id, 's1', now)!
  );
  const asc = queryAndSortProducts(views, { orderby: 'price' });
  assert.equal(asc[0].id, 'clock');
  const filtered = queryAndSortProducts(views, {
    category: 'Web Applications',
    maxPriceCents: 2500000,
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'lamp');
});

test('restock restores depleted products back to initial batch quantity', () => {
  const state = makeTestState();
  state.products.lamp.totalStock = 0;
  const restored = restockCatalogToInitial(state);
  assert.equal(restored.length, 1);
  assert.equal(state.products.lamp.totalStock, 3);
});

test('formatCurrency formats Ethiopian Birr cleanly', () => {
  assert.equal(formatCurrency(2800000), 'ETB 28,000');
  assert.equal(formatCurrency(1850050), 'ETB 18,500.50');
});

test('deriveWooServiceType classifies categories and filters archive by serviceType', () => {
  assert.equal(deriveWooServiceType('Web Applications'), 'booking');
  assert.equal(deriveWooServiceType('Mobile Applications'), 'digital');
  assert.equal(deriveWooServiceType('Ecommerce Applications'), 'integration');
  assert.equal(deriveWooServiceType('SMS (Student Management Systems)'), 'subscription');
  assert.equal(deriveWooServiceType('HMS (Hospital Management Systems)'), 'subscription');
  assert.equal(deriveWooServiceType('HRMS (Human Resource Management System)'), 'subscription');

  const state = makeTestState();
  const views = Object.keys(state.products).map((id) =>
    getProductPublicView(state, id, 's1', 1_000_000)!
  );
  const bookings = queryAndSortProducts(views, { serviceType: 'booking' });
  assert.equal(bookings.length, 1);
  assert.equal(bookings[0].id, 'lamp');

  const digital = queryAndSortProducts(views, { serviceType: 'digital' });
  assert.equal(digital.length, 1);
  assert.equal(digital[0].id, 'clock');
});

test('bank transfer checkout commits order in on-hold status with bank account details', () => {
  const state = makeTestState();
  const now = 4_000_000;
  reserveProductForSession(state, 'buyer-cbe', 'lamp', 1, now);

  const res = commitOrderAtomically(state, {
    sessionId: 'buyer-cbe',
    idempotencyKey: 'idem-cbe-1',
    orderId: 'YARA-2001',
    shipping: {
      fullName: 'Selamawit Bekele',
      email: 'selam@example.com',
      addressLine1: 'Bole Medhanialem',
      city: 'Addis Ababa',
      postalCode: '1000',
      country: 'Ethiopia',
    },
    payment: {
      method: 'bank_transfer',
      tokenId: 'bank_cbe_rcpt_123',
      brand: 'CBE',
      last4: '2933',
      expMonth: '00',
      expYear: '0000',
      cardholderName: 'Selamawit Bekele',
      authorizedAt: now,
      bankChannel: 'CBE',
      bankAccountNumber: '1000355122933',
      transferReference: 'FT26120TEST',
    },
    now,
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.order.status, 'on-hold');
    assert.match(res.order.paymentMethodTitle ?? '', /CBE/);
    assert.match(res.order.paymentMethodTitle ?? '', /1000355122933/);
  }
  assert.equal(state.products.lamp.totalStock, 2);
});
