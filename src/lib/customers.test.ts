import test from 'node:test';
import assert from 'node:assert/strict';
import type { PublicUser } from './auth';
import { buildCustomerSummaries, filterCustomerSummaries } from './customers';
import type { OrderRecord } from './types';

function makeOrder(overrides: Partial<OrderRecord> & { orderId: string; email: string }): OrderRecord {
  const { email, ...rest } = overrides;
  return {
    orderId: rest.orderId,
    sessionId: 'sess_1',
    idempotencyKey: `idem_${rest.orderId}`,
    createdAt: rest.createdAt ?? 1_000,
    status: rest.status ?? 'processing',
    items: rest.items ?? [],
    totals: rest.totals ?? {
      subtotalCents: 1000000,
      discountCents: 0,
      shippingCents: 0,
      taxCents: 150000,
      totalCents: 1150000,
      freeShippingThresholdCents: 2500000,
    },
    shipping: rest.shipping ?? {
      fullName: 'Order Buyer',
      email,
      addressLine1: 'Bole Road',
      city: 'Addis Ababa',
      postalCode: '1000',
      country: 'Ethiopia',
    },
    payment: rest.payment ?? {
      tokenId: 'tok_1',
      brand: 'CBE',
      last4: '2933',
      expMonth: '00',
      expYear: '0000',
      cardholderName: 'Order Buyer',
      authorizedAt: 1_000,
    },
  };
}

test('buildCustomerSummaries computes order counts, statuses, and net spend per customer', () => {
  const customers: PublicUser[] = [
    {
      id: 'c1',
      role: 'customer',
      fullName: 'Hanna Girma',
      email: 'hanna@example.com',
      phone: '+251911000111',
      company: 'Addis Tech',
      emailVerified: true,
      isGuest: false,
      createdAt: 100,
    },
    {
      id: 'c2',
      role: 'customer',
      fullName: 'Dawit Tadesse',
      email: 'dawit@example.com',
      emailVerified: false,
      isGuest: false,
      createdAt: 200,
    },
    {
      id: 'c3',
      role: 'customer',
      fullName: 'Guest Visitor',
      email: 'guest@example.com',
      emailVerified: false,
      isGuest: true,
      createdAt: 300,
    },
  ];

  const orders: OrderRecord[] = [
    makeOrder({ orderId: 'YARA-1', email: 'HANNA@example.com', status: 'completed', createdAt: 500 }),
    makeOrder({ orderId: 'YARA-2', email: 'hanna@example.com', status: 'on-hold', createdAt: 900 }),
    makeOrder({ orderId: 'YARA-3', email: 'hanna@example.com', status: 'cancelled', createdAt: 400 }),
    makeOrder({ orderId: 'YARA-4', email: 'checkout-only@example.com', status: 'processing', createdAt: 700 }),
  ];

  const rows = buildCustomerSummaries(customers, orders);
  assert.equal(rows.length, 4);

  const hanna = rows.find((r) => r.email === 'hanna@example.com')!;
  assert.equal(hanna.orderCount, 3);
  assert.equal(hanna.accountStatus, 'Verified');
  assert.equal(hanna.latestOrderStatus, 'on-hold');
  // Cancelled order excluded from totalSpentCents (2 active * 1,150,000)
  assert.equal(hanna.totalSpentCents, 2300000);

  const dawit = rows.find((r) => r.email === 'dawit@example.com')!;
  assert.equal(dawit.orderCount, 0);
  assert.equal(dawit.accountStatus, 'Unverified');
  assert.equal(dawit.latestOrderStatus, null);

  const guest = rows.find((r) => r.email === 'guest@example.com')!;
  assert.equal(guest.accountStatus, 'Guest');

  const checkoutOnly = rows.find((r) => r.email === 'checkout-only@example.com')!;
  assert.equal(checkoutOnly.orderCount, 1);
  assert.equal(checkoutOnly.latestOrderStatus, 'processing');
});

test('filterCustomerSummaries filters by search query and account/order status', () => {
  const customers: PublicUser[] = [
    {
      id: 'c1',
      role: 'customer',
      fullName: 'Hanna Girma',
      email: 'hanna@example.com',
      company: 'Addis Tech',
      emailVerified: true,
      isGuest: false,
      createdAt: 100,
    },
    {
      id: 'c2',
      role: 'customer',
      fullName: 'Dawit Tadesse',
      email: 'dawit@example.com',
      emailVerified: false,
      isGuest: false,
      createdAt: 200,
    },
  ];
  const orders: OrderRecord[] = [
    makeOrder({ orderId: 'YARA-10', email: 'hanna@example.com', status: 'on-hold', createdAt: 500 }),
  ];

  const rows = buildCustomerSummaries(customers, orders);
  assert.equal(filterCustomerSummaries(rows, 'hanna', 'all').length, 1);
  assert.equal(filterCustomerSummaries(rows, '', 'verified').length, 1);
  assert.equal(filterCustomerSummaries(rows, '', 'unverified').length, 1);
  assert.equal(filterCustomerSummaries(rows, '', 'with-orders').length, 1);
  assert.equal(filterCustomerSummaries(rows, 'nonexistent', 'all').length, 0);
});
