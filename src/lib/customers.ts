import type { PublicUser } from './auth';
import { normalizeWooOrderStatus } from './inventory';
import type { OrderRecord, WooOrderStatus } from './types';

export type CustomerAccountStatus = 'Verified' | 'Unverified' | 'Guest';

export type CustomerStatusFilter =
  | 'all'
  | 'verified'
  | 'unverified'
  | 'guest'
  | 'with-orders';

export interface CustomerSummaryRow {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  company?: string;
  isGuest: boolean;
  emailVerified: boolean;
  accountStatus: CustomerAccountStatus;
  createdAt: number;
  orderCount: number;
  totalSpentCents: number;
  latestOrderStatus: WooOrderStatus | null;
  latestOrderAt: number | null;
  orders: OrderRecord[];
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function buildCustomerSummaries(
  customers: PublicUser[],
  orders: OrderRecord[]
): CustomerSummaryRow[] {
  const ordersByEmail = new Map<string, OrderRecord[]>();
  for (const order of orders) {
    const emailKey = normalizeEmail(order.shipping?.email ?? '');
    if (!emailKey) continue;
    const list = ordersByEmail.get(emailKey) ?? [];
    list.push(order);
    ordersByEmail.set(emailKey, list);
  }

  for (const list of ordersByEmail.values()) {
    list.sort((a, b) => b.createdAt - a.createdAt);
  }

  const seenEmails = new Set<string>();
  const rows: CustomerSummaryRow[] = [];

  for (const c of customers) {
    const emailKey = normalizeEmail(c.email);
    seenEmails.add(emailKey);
    const matchedOrders = ordersByEmail.get(emailKey) ?? [];
    const totalSpentCents = matchedOrders.reduce((sum, o) => {
      const st = normalizeWooOrderStatus(o.status);
      return st === 'cancelled' || st === 'refunded' ? sum : sum + o.totals.totalCents;
    }, 0);
    const latestOrder = matchedOrders[0] ?? null;
    const accountStatus: CustomerAccountStatus = c.isGuest
      ? 'Guest'
      : c.emailVerified
      ? 'Verified'
      : 'Unverified';

    rows.push({
      id: c.id,
      fullName: c.fullName,
      email: c.email,
      phone: c.phone,
      company: c.company,
      isGuest: Boolean(c.isGuest),
      emailVerified: Boolean(c.emailVerified),
      accountStatus,
      createdAt: c.createdAt,
      orderCount: matchedOrders.length,
      totalSpentCents,
      latestOrderStatus: latestOrder ? normalizeWooOrderStatus(latestOrder.status) : null,
      latestOrderAt: latestOrder ? latestOrder.createdAt : null,
      orders: matchedOrders,
    });
  }

  // Include any order-only customer emails not present in registered accounts
  for (const [emailKey, matchedOrders] of ordersByEmail.entries()) {
    if (seenEmails.has(emailKey) || matchedOrders.length === 0) continue;
    const latestOrder = matchedOrders[0];
    const earliestOrder = matchedOrders[matchedOrders.length - 1];
    const totalSpentCents = matchedOrders.reduce((sum, o) => {
      const st = normalizeWooOrderStatus(o.status);
      return st === 'cancelled' || st === 'refunded' ? sum : sum + o.totals.totalCents;
    }, 0);

    rows.push({
      id: `order-customer:${emailKey}`,
      fullName: latestOrder.shipping.fullName,
      email: latestOrder.shipping.email,
      company: latestOrder.shipping.company,
      isGuest: true,
      emailVerified: false,
      accountStatus: 'Guest',
      createdAt: earliestOrder.createdAt,
      orderCount: matchedOrders.length,
      totalSpentCents,
      latestOrderStatus: normalizeWooOrderStatus(latestOrder.status),
      latestOrderAt: latestOrder.createdAt,
      orders: matchedOrders,
    });
  }

  rows.sort((a, b) => {
    if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
    return b.createdAt - a.createdAt;
  });

  return rows;
}

export function filterCustomerSummaries(
  rows: CustomerSummaryRow[],
  query: string,
  statusFilter: CustomerStatusFilter
): CustomerSummaryRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (statusFilter === 'verified' && row.accountStatus !== 'Verified') return false;
    if (statusFilter === 'unverified' && row.accountStatus !== 'Unverified') return false;
    if (statusFilter === 'guest' && row.accountStatus !== 'Guest') return false;
    if (statusFilter === 'with-orders' && row.orderCount === 0) return false;

    if (!q) return true;
    return (
      row.fullName.toLowerCase().includes(q) ||
      row.email.toLowerCase().includes(q) ||
      (row.company ?? '').toLowerCase().includes(q) ||
      (row.phone ?? '').toLowerCase().includes(q)
    );
  });
}
