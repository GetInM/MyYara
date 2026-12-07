import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import {
  RESERVATION_TTL_MS,
  buildCartForSession,
  clearSessionCart,
  commitOrderAtomically,
  getProductPublicView,
  normalizeWooOrderStatus,
  queryAndSortProducts,
  reapExpiredReservations,
  reserveProductForSession,
  restockCatalogToInitial,
  slugifyProductName,
  transitionWooOrderStatus,
  validateCouponCode,
} from '../lib/inventory';
import {
  detectCardBrand,
  maskCardLast4,
  sanitizeDigits,
  validateCardInput,
  validateShippingDetails,
} from '../lib/payment';
import type { PublicUser } from '../lib/auth';
import { detectAllowedFileSignature } from '../lib/messaging';
import {
  COMPANY_BANK_ACCOUNTS,
  PRODUCT_CATEGORIES,
  type BankTransferChannel,
  type CatalogSnapshotResponse,
  type InventoryLedgerState,
  type OrderRecord,
  type PaymentReceiptMeta,
  type PaymentSummary,
  type ProductCatalogEntry,
  type ProductCategory,
  type ProductPublicView,
  type ShippingDetails,
  type WooAnalyticsSummary,
  type WooDownloadItem,
  type WooOrderStatus,
  type WooSortOption,
} from '../lib/types';

interface StoredReceiptRecord {
  receiptId: string;
  ownerUserId: string;
  ownerEmail: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
}

interface StoredPaymentToken {
  tokenId: string;
  sessionId: string;
  brand: string;
  last4: string;
  expMonth: string;
  expYear: string;
  cardholderName: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

const ALL_CATEGORIES: ProductCategory[] = [...PRODUCT_CATEGORIES];

const VALID_CATEGORY_SET = new Set<string>(ALL_CATEGORIES);

const LEGACY_SEED_IDS = new Set<string>([
  'chrome-extension-build',
  'ide-cms-plugin',
  'payment-api-integration',
  'cloud-backend-architecture',
  'ai-rag-workflow-suite',
  'design-system-workspace',
  'monthly-sla-retainer',
]);

function normalizeProductCategory(value: unknown): ProductCategory {
  if (typeof value === 'string' && VALID_CATEGORY_SET.has(value)) {
    return value as ProductCategory;
  }
  return 'Web Applications';
}

const SEED_PRODUCTS: ProductCatalogEntry[] = [
  {
    id: 'saas-platform-dev',
    slug: 'custom-micro-saas-web-application',
    sku: 'YRA-WEB-01',
    name: 'Custom Micro-SaaS Web Application',
    category: 'Web Applications',
    edition: 'Sprint 04',
    priceCents: 8500000, // ETB 85,000
    regularPriceCents: 9500000,
    initialStock: 4,
    totalStock: 4,
    imageUrl: '/src/assets/images/product_dev_tools_1796360625877.jpg',
    tagline: 'Full-stack React, TypeScript & SQL web app with role auth, billing & admin dashboard',
    description:
      'End-to-end engineering of a production-ready multi-tenant web application including role-based access control, automated billing workflows, real-time analytics views, and cloud deployment.',
    leadTime: '3–4 weeks delivery · Dedicated sprint',
    deliverableLabel: 'Web App Architecture Blueprint & Starter Repo Access',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-web-01-starter',
    specs: [
      { label: 'Core Stack', value: 'React, TypeScript, Node.js, PostgreSQL' },
      { label: 'Included Modules', value: 'Auth, RBAC, Billing Hooks & Admin UI' },
      { label: 'Turnaround', value: '21–28 Business Days' },
      { label: 'Post-Launch', value: '30-Day Bug & Deployment Warranty' },
    ],
  },
  {
    id: 'business-portal-app',
    slug: 'enterprise-operations-web-portal',
    sku: 'YRA-WEB-02',
    name: 'Enterprise Operations Web Portal',
    category: 'Web Applications',
    edition: 'Sprint 06',
    priceCents: 4800000, // ETB 48,000
    initialStock: 5,
    totalStock: 5,
    imageUrl: '/src/assets/images/product_productivity_templates_1796360625702.jpg',
    tagline: 'Tailored internal web portal for workflows, invoicing, staff roles & live reporting',
    description:
      'Custom internal web software engineered for service, logistics, or enterprise teams requiring structured approval flows, automated invoicing, role permissions, and exportable financial summaries.',
    leadTime: '2–3 weeks delivery · Team handover',
    deliverableLabel: 'Web Portal Deployment Package & Admin Handbook',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-web-02-portal',
    specs: [
      { label: 'Architecture', value: 'Responsive Web App + REST API + Ledger' },
      { label: 'Capabilities', value: 'Workflows, Invoicing & Role Permissions' },
      { label: 'Turnaround', value: '14–21 Business Days' },
      { label: 'Training', value: 'Live Team Onboarding Session Included' },
    ],
  },
  {
    id: 'cross-platform-mobile-app',
    slug: 'android-and-ios-business-mobile-app',
    sku: 'YRA-MOB-01',
    name: 'Android & iOS Business Mobile App',
    category: 'Mobile Applications',
    edition: 'Sprint 03',
    priceCents: 7200000, // ETB 72,000
    regularPriceCents: 8000000,
    initialStock: 5,
    totalStock: 5,
    imageUrl: null,
    tagline: 'Cross-platform mobile app with push notifications, offline sync & store submission',
    description:
      'Production Android and iOS application featuring secure authentication, offline-first caching, push notifications, clean native navigation, and complete Play Store / App Store release preparation.',
    leadTime: '3–4 weeks delivery · Store ready',
    deliverableLabel: 'Signed Mobile Builds (AAB/IPA) & Source Repository',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-mob-01-suite',
    specs: [
      { label: 'Platforms', value: 'Android & iOS (Cross-Platform Native)' },
      { label: 'Components', value: 'Auth, Push Alerts, Offline Cache & API Sync' },
      { label: 'Turnaround', value: '21–28 Business Days' },
      { label: 'Publishing', value: 'Play Store & App Store Package Prep' },
    ],
  },
  {
    id: 'delivery-field-mobile-app',
    slug: 'on-demand-delivery-and-field-mobile-app',
    sku: 'YRA-MOB-02',
    name: 'On-Demand Delivery & Field Mobile App',
    category: 'Mobile Applications',
    edition: 'Sprint 05',
    priceCents: 5400000, // ETB 54,000
    initialStock: 5,
    totalStock: 5,
    imageUrl: null,
    tagline: 'Customer & rider mobile app with live order status, GPS routing & SMS alerts',
    description:
      'Dedicated mobile platform for dispatch, field agents, or local delivery businesses with real-time order assignment, proof-of-delivery capture, customer notifications, and manager dashboard sync.',
    leadTime: '2–3 weeks delivery · Full source code',
    deliverableLabel: 'Mobile Field Suite Bundle & Deployment Guide',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-mob-02-field',
    specs: [
      { label: 'Apps Included', value: 'Customer App + Driver/Agent App' },
      { label: 'Capabilities', value: 'Live Status, Photo Proof & SMS Alerts' },
      { label: 'Turnaround', value: '14–21 Business Days' },
      { label: 'Documentation', value: 'Setup, API & Maintainer Guide' },
    ],
  },
  {
    id: 'ecommerce-storefront-etb',
    slug: 'full-stack-ecommerce-storefront-etb',
    sku: 'YRA-ECO-01',
    name: 'Full-Stack Ecommerce Storefront (ETB)',
    category: 'Ecommerce Applications',
    edition: 'Sprint 02',
    priceCents: 6200000, // ETB 62,000
    initialStock: 6,
    totalStock: 6,
    imageUrl: '/src/assets/images/product_creative_assets_1796360626546.jpg',
    tagline: 'Online store with Chapa, Telebirr & card checkout, live inventory holds & coupons',
    description:
      'Complete ecommerce application supporting Ethiopian Birr (ETB) pricing, cart reservation locks, coupon engine, customer account portal, order tracking, and webhook-verified payment gateways.',
    leadTime: '2–3 weeks delivery · Payment ready',
    deliverableLabel: 'Ecommerce Platform Package & Payment SDK Setup',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-eco-01-store',
    specs: [
      { label: 'Gateways', value: 'Chapa, Telebirr, Bank Transfer & Cards' },
      { label: 'Core Features', value: 'Catalog, Cart Locks, Coupons & Invoices' },
      { label: 'Turnaround', value: '14–21 Business Days' },
      { label: 'Verification', value: 'Sandbox & End-to-End Checkout Tests' },
    ],
  },
  {
    id: 'multi-vendor-marketplace',
    slug: 'multi-vendor-and-wholesale-ecommerce-app',
    sku: 'YRA-ECO-02',
    name: 'Multi-Vendor & Wholesale Marketplace',
    category: 'Ecommerce Applications',
    edition: 'Sprint 08',
    priceCents: 9500000, // ETB 95,000
    regularPriceCents: 10800000,
    initialStock: 4,
    totalStock: 4,
    imageUrl: null,
    tagline: 'Multi-seller marketplace with vendor dashboards, commissions & automated payouts',
    description:
      'Scalable marketplace application enabling independent merchants or wholesale buyers to manage listings, tiered pricing, fulfillment status, commission tracking, and centralized customer support.',
    leadTime: '4–5 weeks delivery · Cloud ready',
    deliverableLabel: 'Marketplace Core Repo & Vendor Onboarding Pack',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-eco-02-market',
    specs: [
      { label: 'Portals', value: 'Buyer Storefront, Vendor Panel & Admin' },
      { label: 'Settlements', value: 'Commission Rules & Payout Ledgers' },
      { label: 'Turnaround', value: '28–35 Business Days' },
      { label: 'Handoff', value: 'Architecture Diagram & Ops Runbook' },
    ],
  },
  {
    id: 'school-sms-platform',
    slug: 'student-management-system-sms',
    sku: 'YRA-SMS-01',
    name: 'Student Management System (SMS)',
    category: 'SMS (Student Management Systems)',
    edition: 'Release 01',
    priceCents: 6800000, // ETB 68,000
    initialStock: 5,
    totalStock: 5,
    imageUrl: '/src/assets/images/product_educational_course_1796360626007.jpg',
    tagline: 'Complete school & college portal for admissions, attendance, grades & fee billing',
    description:
      'All-in-one Student Management System covering student enrollment, class timetables, daily attendance, gradebooks, automated report cards & transcripts, tuition invoicing in ETB, and parent/teacher portals.',
    leadTime: '2–3 weeks deployment · Custom branding',
    deliverableLabel: 'SMS Web Suite, Database Schema & Staff Training Guide',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-sms-01-suite',
    specs: [
      { label: 'Academic Tools', value: 'Admissions, Attendance, Exams & Transcripts' },
      { label: 'Portals', value: 'Admin, Registrar, Teacher, Student & Parent' },
      { label: 'Finance', value: 'ETB Tuition Billing, Receipts & Arrears' },
      { label: 'Onboarding', value: 'Data Import & Staff Training Included' },
    ],
  },
  {
    id: 'hospital-hms-platform',
    slug: 'hospital-management-system-hms',
    sku: 'YRA-HMS-01',
    name: 'Hospital Management System (HMS)',
    category: 'HMS (Hospital Management Systems)',
    edition: 'Release 01',
    priceCents: 11500000, // ETB 115,000
    initialStock: 3,
    totalStock: 3,
    imageUrl: '/src/assets/images/product_ai_automations_1796360625746.jpg',
    tagline: 'Clinical EMR, appointments, OPD/IPD triage, lab orders, pharmacy & hospital billing',
    description:
      'End-to-end Hospital & Clinic Management System integrating patient registration, electronic medical records (EMR), doctor scheduling, lab & radiology orders, pharmacy stock control, and insurance/cash billing.',
    leadTime: '3–4 weeks deployment · Role-audited',
    deliverableLabel: 'HMS Deployment Bundle & Clinical Role Handbook',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-hms-01-suite',
    specs: [
      { label: 'Clinical Modules', value: 'OPD/IPD, EMR, Triage, Lab & Pharmacy' },
      { label: 'Access Control', value: 'Doctor, Nurse, Lab Tech, Pharmacist & Admin' },
      { label: 'Billing', value: 'Cash, Credit & Insurance Claim Invoices' },
      { label: 'Security', value: 'Audit Logs, Encrypted Backups & RBAC' },
    ],
  },
  {
    id: 'enterprise-hrms-platform',
    slug: 'human-resource-management-system-hrms',
    sku: 'YRA-HRMS-01',
    name: 'Human Resource Management System (HRMS)',
    category: 'HRMS (Human Resource Management System)',
    edition: 'Release 01',
    priceCents: 5800000, // ETB 58,000
    initialStock: 5,
    totalStock: 5,
    imageUrl: null,
    tagline: 'Employee records, attendance, leave approvals, Ethiopian payroll & tax slips',
    description:
      'Modern HRMS built for Ethiopian businesses and institutions covering employee directory, contract documents, shift & biometric attendance sync, leave approval workflows, automated ETB payroll/income-tax/pension calculation, and performance reviews.',
    leadTime: '2 weeks deployment · Payroll ready',
    deliverableLabel: 'HRMS Application Bundle & Payroll Formula Guide',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-hrms-01-suite',
    specs: [
      { label: 'Core HR', value: 'Employee Profiles, Contracts & Org Chart' },
      { label: 'Payroll (ETB)', value: 'Income Tax, Pension, Overtime & Payslips' },
      { label: 'Time & Leave', value: 'Attendance Logs & Multi-Step Approvals' },
      { label: 'Self-Service', value: 'Employee Portal for Leaves & Payslips' },
    ],
  },
];

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LEDGER_FILE = path.resolve(DATA_DIR, 'ledger.json');
const RECEIPTS_DIR = path.resolve(DATA_DIR, 'receipts');
const RECEIPTS_INDEX_FILE = path.resolve(RECEIPTS_DIR, 'index.json');

function sanitizeReceiptDisplayName(original: string, ext: string): string {
  const base = path
    .basename(original || `receipt.${ext}`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
  if (!base || base === '.' || base === '..') return `receipt.${ext}`;
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

function createInitialState(): InventoryLedgerState {
  const products: Record<string, ProductCatalogEntry> = {};
  for (const item of SEED_PRODUCTS) {
    products[item.id] = { ...item, specs: item.specs.map((s) => ({ ...s })) };
  }
  return {
    products,
    reservations: [],
    orders: [],
    sessionCoupons: {},
  };
}

class InventoryStore {
  private state: InventoryLedgerState;
  private paymentTokens = new Map<string, StoredPaymentToken>();
  private receipts = new Map<string, StoredReceiptRecord>();
  private subscribers = new Map<Response, string>();
  private reaperInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.state = this.loadState();
    this.loadReceiptsIndex();
    this.startReaper();
  }

  private loadReceiptsIndex(): void {
    try {
      if (!fs.existsSync(RECEIPTS_INDEX_FILE)) return;
      const raw = fs.readFileSync(RECEIPTS_INDEX_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoredReceiptRecord[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.receiptId === 'string' && /^rcpt_[a-f0-9]{24}$/.test(item.receiptId)) {
            this.receipts.set(item.receiptId, item);
          }
        }
      }
    } catch {
      // Ignore corrupt receipt index on boot
    }
  }

  private persistReceiptsIndex(): void {
    fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
    fs.writeFileSync(
      RECEIPTS_INDEX_FILE,
      JSON.stringify(Array.from(this.receipts.values()), null, 2),
      'utf-8'
    );
  }

  public savePaymentReceipt(params: {
    user: PublicUser;
    buffer: Buffer;
    mimeType: string;
    originalFilename: string;
  }):
    | { ok: true; receipt: PaymentReceiptMeta }
    | { ok: false; status: number; message: string } {
    const check = detectAllowedFileSignature(
      params.buffer,
      params.mimeType,
      params.originalFilename
    );
    if (!check.ok) {
      return { ok: false, status: 400, message: check.message };
    }

    const receiptId = `rcpt_${crypto.randomBytes(12).toString('hex')}`;
    const storedFilename = `${receiptId}.${check.ext}`;
    const resolvedPath = path.resolve(RECEIPTS_DIR, storedFilename);
    if (!resolvedPath.startsWith(RECEIPTS_DIR + path.sep)) {
      return { ok: false, status: 400, message: 'Invalid receipt path.' };
    }

    fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
    fs.writeFileSync(resolvedPath, params.buffer);

    const safeFilename = sanitizeReceiptDisplayName(params.originalFilename, check.ext);
    const uploadedAt = Date.now();
    const record: StoredReceiptRecord = {
      receiptId,
      ownerUserId: params.user.id,
      ownerEmail: params.user.email.toLowerCase(),
      filename: safeFilename,
      storedFilename,
      mimeType: check.mimeType,
      sizeBytes: params.buffer.length,
      uploadedAt,
    };
    this.receipts.set(receiptId, record);
    this.persistReceiptsIndex();

    return {
      ok: true,
      receipt: {
        receiptId,
        filename: safeFilename,
        mimeType: check.mimeType,
        sizeBytes: params.buffer.length,
        uploadedAt,
        url: `/api/payments/receipt/${receiptId}`,
      },
    };
  }

  public getPaymentReceiptFileForUser(
    receiptId: string,
    user: PublicUser
  ):
    | { ok: true; filePath: string; meta: StoredReceiptRecord }
    | { ok: false; status: number; message: string } {
    if (!receiptId || !/^rcpt_[a-f0-9]{24}$/.test(receiptId)) {
      return { ok: false, status: 400, message: 'Invalid receipt identifier.' };
    }
    const meta = this.receipts.get(receiptId);
    if (!meta) {
      return { ok: false, status: 404, message: 'Payment receipt not found.' };
    }
    const isOwner =
      meta.ownerUserId === user.id || meta.ownerEmail === user.email.toLowerCase();
    if (user.role !== 'admin' && !isOwner) {
      return { ok: false, status: 403, message: 'Not authorized to view this payment receipt.' };
    }
    const resolvedPath = path.resolve(RECEIPTS_DIR, meta.storedFilename);
    if (!resolvedPath.startsWith(RECEIPTS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return { ok: false, status: 404, message: 'Receipt file missing on server.' };
    }
    return { ok: true, filePath: resolvedPath, meta };
  }

  private loadState(): InventoryLedgerState {
    try {
      if (fs.existsSync(LEDGER_FILE)) {
        const raw = fs.readFileSync(LEDGER_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as InventoryLedgerState;
        if (parsed && parsed.products && Array.isArray(parsed.reservations) && Array.isArray(parsed.orders)) {
          const base = createInitialState();
          for (const [id, persisted] of Object.entries(parsed.products)) {
            if (base.products[id]) {
              if (typeof persisted.totalStock === 'number') {
                base.products[id].totalStock = Math.max(
                  0,
                  Math.min(persisted.totalStock, base.products[id].initialStock * 5)
                );
              }
              if (typeof persisted.priceCents === 'number' && persisted.priceCents >= 50000) {
                base.products[id].priceCents = persisted.priceCents;
              }
              if (typeof persisted.regularPriceCents === 'number') {
                base.products[id].regularPriceCents = persisted.regularPriceCents;
              }
              if (typeof persisted.name === 'string' && persisted.name.trim()) {
                base.products[id].name = persisted.name;
              }
              if (typeof persisted.tagline === 'string' && persisted.tagline.trim()) {
                base.products[id].tagline = persisted.tagline;
              }
              if (typeof persisted.description === 'string' && persisted.description.trim()) {
                base.products[id].description = persisted.description;
              }
            } else if (
              persisted &&
              persisted.id &&
              !LEGACY_SEED_IDS.has(persisted.id) &&
              persisted.name &&
              persisted.category
            ) {
              base.products[id] = {
                ...persisted,
                category: normalizeProductCategory(persisted.category),
                slug: persisted.slug || slugifyProductName(persisted.name),
              };
            }
          }
          const now = Date.now();
          const orders = parsed.orders.map((o) => ({
            ...o,
            status: normalizeWooOrderStatus(o.status),
            totals: {
              ...o.totals,
              discountCents: o.totals?.discountCents ?? 0,
            },
          }));
          return {
            products: base.products,
            reservations: parsed.reservations.filter((r) => r.expiresAt > now && r.qty > 0),
            orders,
            sessionCoupons: parsed.sessionCoupons && typeof parsed.sessionCoupons === 'object' ? parsed.sessionCoupons : {},
          };
        }
      }
    } catch {
      // Fall back to fresh seeded state if disk read fails
    }
    return createInitialState();
  }

  private persistState(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = path.resolve(DATA_DIR, `ledger.${process.pid}.tmp`);
      if (!tmpPath.startsWith(DATA_DIR + path.sep)) return;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmpPath, LEDGER_FILE);
    } catch {
      // Non-fatal persistence safeguard
    }
  }

  private startReaper(): void {
    if (this.reaperInterval) return;
    this.reaperInterval = setInterval(() => {
      const now = Date.now();
      const { expiredCount } = reapExpiredReservations(this.state, now);
      for (const [tokenId, tok] of this.paymentTokens.entries()) {
        if (tok.expiresAt <= now) {
          this.paymentTokens.delete(tokenId);
        }
      }
      if (expiredCount > 0) {
        this.persistState();
        this.broadcastCatalogUpdate('reservation:expired');
      }
    }, 5000);
    this.reaperInterval.unref();
  }

  public getSnapshot(sessionId: string): CatalogSnapshotResponse {
    const now = Date.now();
    reapExpiredReservations(this.state, now);
    const products = Object.values(this.state.products)
      .map((entry) => getProductPublicView(this.state, entry.id, sessionId, now)!)
      .filter(Boolean);
    const cart = buildCartForSession(this.state, sessionId, now);
    return {
      serverTime: now,
      reservationTtlMs: RESERVATION_TTL_MS,
      products,
      cart,
    };
  }

  public queryStoreProducts(
    sessionId: string,
    filters: {
      category?: 'All' | ProductCategory;
      serviceType?: 'All' | import('../lib/types').WooServiceType;
      search?: string;
      minPriceCents?: number;
      maxPriceCents?: number;
      inStockOnly?: boolean;
      orderby?: WooSortOption;
    }
  ): {
    products: ProductPublicView[];
    categoryCounts: Record<string, number>;
    snapshot: CatalogSnapshotResponse;
  } {
    const snapshot = this.getSnapshot(sessionId);
    const categoryCounts: Record<string, number> = { All: snapshot.products.length };
    for (const cat of ALL_CATEGORIES) {
      categoryCounts[cat] = snapshot.products.filter((p) => p.category === cat).length;
    }
    const products = queryAndSortProducts(snapshot.products, filters);
    return { products, categoryCounts, snapshot };
  }

  public getProductBySlugOrId(
    sessionId: string,
    slugOrId: string
  ): { product: ProductPublicView; related: ProductPublicView[] } | null {
    const snapshot = this.getSnapshot(sessionId);
    const key = slugOrId.trim().toLowerCase();
    const product = snapshot.products.find(
      (p) => p.id.toLowerCase() === key || p.slug.toLowerCase() === key
    );
    if (!product) return null;
    const sameCategory = snapshot.products.filter(
      (p) => p.id !== product.id && p.category === product.category
    );
    const otherProducts = snapshot.products.filter(
      (p) => p.id !== product.id && p.category !== product.category
    );
    return {
      product,
      related: [...sameCategory, ...otherProducts].slice(0, 3),
    };
  }

  public reserveItem(sessionId: string, productId: string, desiredQty: number) {
    const now = Date.now();
    const result = reserveProductForSession(this.state, sessionId, productId, desiredQty, now);
    if (result.ok) {
      this.persistState();
      this.broadcastCatalogUpdate('inventory:updated');
    }
    return {
      result,
      snapshot: this.getSnapshot(sessionId),
    };
  }

  public applyCoupon(
    sessionId: string,
    code: string
  ): { ok: true; message: string; snapshot: CatalogSnapshotResponse } | { ok: false; message: string; snapshot: CatalogSnapshotResponse } {
    const snapshot = this.getSnapshot(sessionId);
    if (snapshot.cart.items.length === 0) {
      return {
        ok: false,
        message: 'Add a service to your cart before applying a coupon code.',
        snapshot,
      };
    }
    const validated = validateCouponCode(code, snapshot.cart.totals.subtotalCents);
    if (!validated.ok) {
      return { ok: false, message: validated.message, snapshot };
    }
    if (!this.state.sessionCoupons) {
      this.state.sessionCoupons = {};
    }
    this.state.sessionCoupons[sessionId] = validated.coupon.code;
    this.persistState();
    return {
      ok: true,
      message: `Coupon "${validated.coupon.code}" applied (${validated.coupon.description}).`,
      snapshot: this.getSnapshot(sessionId),
    };
  }

  public removeCoupon(sessionId: string): CatalogSnapshotResponse {
    if (this.state.sessionCoupons && this.state.sessionCoupons[sessionId]) {
      delete this.state.sessionCoupons[sessionId];
      this.persistState();
    }
    return this.getSnapshot(sessionId);
  }

  public clearCart(sessionId: string): CatalogSnapshotResponse {
    const removed = clearSessionCart(this.state, sessionId);
    if (removed > 0) {
      this.persistState();
      this.broadcastCatalogUpdate('inventory:updated');
    }
    return this.getSnapshot(sessionId);
  }

  public tokenizePayment(
    sessionId: string,
    payload: {
      cardholderName?: string;
      cardNumber?: string;
      expMonth?: string;
      expYear?: string;
      cvc?: string;
    }
  ): { ok: true; tokenId: string; brand: string; last4: string; expiresAt: number } | { ok: false; errors: Record<string, string> } {
    const errors = validateCardInput(payload, new Date());
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    const digits = sanitizeDigits(payload.cardNumber || '');
    const brand = detectCardBrand(digits);
    const last4 = maskCardLast4(digits);
    const now = Date.now();
    const tokenId = `pm_tok_${crypto.randomBytes(12).toString('hex')}`;
    const expiresAt = now + 15 * 60 * 1000;

    this.paymentTokens.set(tokenId, {
      tokenId,
      sessionId,
      brand,
      last4,
      expMonth: String(payload.expMonth).padStart(2, '0'),
      expYear: String(payload.expYear).length === 2 ? `20${payload.expYear}` : String(payload.expYear),
      cardholderName: (payload.cardholderName || '').trim(),
      createdAt: now,
      expiresAt,
      used: false,
    });

    return { ok: true, tokenId, brand, last4, expiresAt };
  }

  public processCheckout(params: {
    sessionId: string;
    paymentMethod?: 'card' | 'bank_transfer';
    paymentToken?: string;
    bankTransfer?: {
      bank?: string;
      reference?: string;
      receiptId?: string;
    };
    idempotencyKey: string;
    shipping: Partial<ShippingDetails>;
    customerEmail?: string;
    authUserId?: string;
  }):
    | { ok: true; status: number; order: OrderRecord; snapshot: CatalogSnapshotResponse }
    | { ok: false; status: number; code: string; message: string; fieldErrors?: Record<string, string> } {
    const {
      sessionId,
      paymentMethod = 'card',
      paymentToken = '',
      bankTransfer,
      idempotencyKey,
      shipping,
      customerEmail,
      authUserId,
    } = params;
    const now = Date.now();

    if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.length < 8) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_IDEMPOTENCY_KEY',
        message: 'Checkout request requires a valid idempotency key.',
      };
    }

    const replayOrder = this.state.orders.find((o) => o.idempotencyKey === idempotencyKey);
    if (replayOrder) {
      return {
        ok: true,
        status: 200,
        order: replayOrder,
        snapshot: this.getSnapshot(sessionId),
      };
    }

    const shippingErrors = validateShippingDetails(shipping);
    if (Object.keys(shippingErrors).length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SHIPPING',
        message: 'Please correct the highlighted billing fields.',
        fieldErrors: shippingErrors,
      };
    }

    let paymentSummary: PaymentSummary;
    let cardTokenToConsume: StoredPaymentToken | null = null;

    if (paymentMethod === 'bank_transfer') {
      const bankRaw = typeof bankTransfer?.bank === 'string' ? bankTransfer.bank.trim() : '';
      const accountInfo = COMPANY_BANK_ACCOUNTS.find((b) => b.channel === bankRaw);
      const bankErrors: Record<string, string> = {};
      if (!accountInfo) {
        bankErrors.bank = 'Select CBE or Telebirr as the transfer account.';
      }
      const receiptId =
        typeof bankTransfer?.receiptId === 'string' ? bankTransfer.receiptId.trim() : '';
      const receiptRecord =
        receiptId && /^rcpt_[a-f0-9]{24}$/.test(receiptId)
          ? this.receipts.get(receiptId)
          : undefined;
      if (!receiptRecord) {
        bankErrors.receipt = 'Please upload your bank transfer receipt (JPG, PNG, or PDF).';
      } else if (
        authUserId &&
        receiptRecord.ownerUserId !== authUserId &&
        (!customerEmail || receiptRecord.ownerEmail !== customerEmail.toLowerCase())
      ) {
        bankErrors.receipt = 'The uploaded receipt does not belong to your account.';
      }
      const reference =
        typeof bankTransfer?.reference === 'string'
          ? bankTransfer.reference.trim().replace(/[^\w\s-]/g, '').slice(0, 64)
          : '';

      if (Object.keys(bankErrors).length > 0 || !accountInfo || !receiptRecord) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_BANK_TRANSFER',
          message: 'Please select a bank account and upload your transfer receipt.',
          fieldErrors: bankErrors,
        };
      }

      paymentSummary = {
        method: 'bank_transfer',
        tokenId: receiptRecord.receiptId,
        brand: accountInfo.channel as BankTransferChannel,
        last4: accountInfo.accountNumber.replace(/\D/g, '').slice(-4),
        expMonth: '--',
        expYear: '----',
        cardholderName: shipping.fullName!.trim(),
        authorizedAt: now,
        bankChannel: accountInfo.channel,
        bankAccountNumber: accountInfo.accountNumber,
        transferReference: reference || undefined,
        receipt: {
          receiptId: receiptRecord.receiptId,
          filename: receiptRecord.filename,
          mimeType: receiptRecord.mimeType,
          sizeBytes: receiptRecord.sizeBytes,
          uploadedAt: receiptRecord.uploadedAt,
          url: `/api/payments/receipt/${receiptRecord.receiptId}`,
        },
      };
    } else {
      const token = this.paymentTokens.get(paymentToken);
      if (!token || token.sessionId !== sessionId || token.used || token.expiresAt <= now) {
        return {
          ok: false,
          status: 402,
          code: 'INVALID_PAYMENT_TOKEN',
          message: 'Payment authorization expired or invalid. Please re-enter your card details.',
        };
      }
      cardTokenToConsume = token;
      paymentSummary = {
        method: 'card',
        tokenId: token.tokenId,
        brand: token.brand,
        last4: token.last4,
        expMonth: token.expMonth,
        expYear: token.expYear,
        cardholderName: token.cardholderName,
        authorizedAt: now,
      };
    }

    const sanitizedShipping: ShippingDetails = {
      fullName: shipping.fullName!.trim(),
      email: shipping.email!.trim(),
      company: shipping.company?.trim() || undefined,
      addressLine1: shipping.addressLine1!.trim(),
      city: shipping.city!.trim(),
      postalCode: shipping.postalCode!.trim(),
      country: shipping.country!.trim(),
      orderNotes: shipping.orderNotes?.trim() || undefined,
    };

    const orderNum = 1040 + this.state.orders.length + 1;
    const orderId = `YARA-${orderNum}`;

    const commit = commitOrderAtomically(this.state, {
      sessionId,
      idempotencyKey,
      orderId,
      shipping: sanitizedShipping,
      payment: paymentSummary,
      now,
    });

    if (!commit.ok) {
      return {
        ok: false,
        status: 409,
        code: commit.code,
        message: commit.message,
      };
    }

    if (sanitizedShipping.orderNotes) {
      commit.order.orderNotes = [
        {
          id: `note_${now.toString(36)}_client`,
          author: sanitizedShipping.fullName,
          note: `Customer order note: ${sanitizedShipping.orderNotes}`,
          customerVisible: true,
          createdAt: now,
        },
        ...(commit.order.orderNotes ?? []),
      ];
    }

    if (cardTokenToConsume) {
      cardTokenToConsume.used = true;
    }
    if (customerEmail) {
      commit.order.customerEmail = customerEmail.toLowerCase();
    } else if (sanitizedShipping.email) {
      commit.order.customerEmail = sanitizedShipping.email.toLowerCase();
    }
    this.persistState();
    this.broadcastCatalogUpdate('order:confirmed', { orderId: commit.order.orderId });

    return {
      ok: true,
      status: 201,
      order: commit.order,
      snapshot: this.getSnapshot(sessionId),
    };
  }

  public updateOrderAdmin(params: {
    orderId: string;
    status?: WooOrderStatus;
    note?: string;
    deliverableUrl?: string;
    deliverableLabel?: string;
    authorName: string;
    sessionId: string;
  }): { ok: true; order: OrderRecord; snapshot: CatalogSnapshotResponse } | { ok: false; message: string } {
    const outcome = transitionWooOrderStatus(this.state, {
      orderId: params.orderId,
      nextStatus: params.status,
      note: params.note,
      customerVisible: true,
      authorName: params.authorName,
      deliverableUrl: params.deliverableUrl,
      deliverableLabel: params.deliverableLabel,
      now: Date.now(),
    });
    if (!outcome.ok) {
      return outcome;
    }
    this.persistState();
    if (outcome.stockRestored) {
      this.broadcastCatalogUpdate('inventory:updated');
    }
    return {
      ok: true,
      order: outcome.order,
      snapshot: this.getSnapshot(params.sessionId),
    };
  }

  public getCustomerDownloads(email: string): WooDownloadItem[] {
    const orders = this.getOrdersForCustomer(email);
    const items: WooDownloadItem[] = [];
    for (const order of orders) {
      const status = normalizeWooOrderStatus(order.status);
      if (status !== 'completed') continue;
      for (const item of order.items) {
        if (item.deliverableUrl) {
          items.push({
            id: `dl_${order.orderId}_${item.productId}`,
            source: 'order',
            title: item.deliverableLabel || `${item.name} Deliverable`,
            url: item.deliverableUrl,
            orderId: order.orderId,
            productName: item.name,
            grantedAt: order.updatedAt ?? order.createdAt,
          });
        }
      }
    }
    return items;
  }

  public getWooAnalyticsSummary(sessionId: string = 'admin-session'): WooAnalyticsSummary {
    const snapshot = this.getSnapshot(sessionId);
    const orders = this.getAllOrders();

    let grossSalesCents = 0;
    let netSalesCents = 0;
    let processingOrders = 0;
    let completedOrders = 0;
    let onHoldOrders = 0;
    let cancelledOrRefundedOrders = 0;

    for (const order of orders) {
      const st = normalizeWooOrderStatus(order.status);
      grossSalesCents += order.totals.totalCents;
      if (st === 'cancelled' || st === 'refunded') {
        cancelledOrRefundedOrders += 1;
      } else {
        netSalesCents += order.totals.totalCents;
      }
      if (st === 'processing' || st === 'pending') processingOrders += 1;
      else if (st === 'completed') completedOrders += 1;
      else if (st === 'on-hold') onHoldOrders += 1;
    }

    const activeOrdersCount = orders.length - cancelledOrRefundedOrders;
    const categoryCounts = {} as Record<ProductCategory, number>;
    for (const cat of ALL_CATEGORIES) {
      categoryCounts[cat] = snapshot.products.filter((p) => p.category === cat).length;
    }

    return {
      grossSalesCents,
      netSalesCents,
      totalOrders: orders.length,
      processingOrders,
      completedOrders,
      onHoldOrders,
      cancelledOrRefundedOrders,
      averageOrderValueCents:
        activeOrdersCount > 0 ? Math.round(netSalesCents / activeOrdersCount) : 0,
      openSlots: snapshot.products.reduce((s, p) => s + p.availableStock, 0),
      totalServices: snapshot.products.length,
      categoryCounts,
    };
  }

  public getOrdersForSession(sessionId: string): {
    myOrders: OrderRecord[];
    recentActivity: Array<{ orderId: string; itemCount: number; totalCents: number; createdAt: number }>;
  } {
    const myOrders = this.state.orders.filter((o) => o.sessionId === sessionId);
    const recentActivity = this.state.orders.slice(0, 12).map((o) => ({
      orderId: o.orderId,
      itemCount: o.items.reduce((sum, item) => sum + item.qty, 0),
      totalCents: o.totals.totalCents,
      createdAt: o.createdAt,
    }));
    return { myOrders, recentActivity };
  }

  public getOrdersForCustomer(email: string): OrderRecord[] {
    const normalized = email.trim().toLowerCase();
    return this.state.orders.filter(
      (o) =>
        o.customerEmail?.toLowerCase() === normalized ||
        o.shipping.email.toLowerCase() === normalized
    );
  }

  public getAllOrders(): OrderRecord[] {
    return [...this.state.orders];
  }

  public getProductSummary(productId: string, sessionId: string = 'anonymous-session') {
    const view = getProductPublicView(this.state, productId, sessionId, Date.now());
    if (!view) return null;
    return {
      id: view.id,
      sku: view.sku,
      name: view.name,
      category: view.category,
      priceCents: view.priceCents,
      imageUrl: view.imageUrl,
      availableStock: view.availableStock,
      tagline: view.tagline,
    };
  }

  public addServiceListing(
    entry: ProductCatalogEntry,
    sessionId: string
  ): { ok: true; product: ProductCatalogEntry; snapshot: CatalogSnapshotResponse } | { ok: false; message: string } {
    if (
      this.state.products[entry.id] ||
      Object.values(this.state.products).some((p) => p.sku.toUpperCase() === entry.sku.toUpperCase())
    ) {
      return { ok: false, message: 'A service or product with that SKU already exists.' };
    }
    this.state.products[entry.id] = {
      ...entry,
      slug: entry.slug || slugifyProductName(entry.name),
    };
    this.persistState();
    this.broadcastCatalogUpdate('inventory:updated');
    return {
      ok: true,
      product: this.state.products[entry.id],
      snapshot: this.getSnapshot(sessionId),
    };
  }

  public updateServiceListing(
    productId: string,
    patch: {
      priceCents?: number;
      regularPriceCents?: number;
      totalStock?: number;
      name?: string;
      tagline?: string;
      leadTime?: string;
      deliverableUrl?: string;
      deliverableLabel?: string;
    },
    sessionId: string
  ): { ok: true; snapshot: CatalogSnapshotResponse } | { ok: false; message: string } {
    const product = this.state.products[productId];
    if (!product) {
      return { ok: false, message: 'Service not found.' };
    }
    if (typeof patch.priceCents === 'number' && Number.isFinite(patch.priceCents) && patch.priceCents >= 50000) {
      product.priceCents = Math.round(patch.priceCents);
    }
    if (
      typeof patch.regularPriceCents === 'number' &&
      Number.isFinite(patch.regularPriceCents) &&
      patch.regularPriceCents >= product.priceCents
    ) {
      product.regularPriceCents = Math.round(patch.regularPriceCents);
    }
    if (typeof patch.totalStock === 'number' && Number.isInteger(patch.totalStock) && patch.totalStock >= 0 && patch.totalStock <= 99) {
      product.totalStock = patch.totalStock;
    }
    if (typeof patch.name === 'string' && patch.name.trim().length >= 3) {
      product.name = patch.name.trim();
      product.slug = slugifyProductName(product.name);
    }
    if (typeof patch.tagline === 'string' && patch.tagline.trim().length >= 6) {
      product.tagline = patch.tagline.trim();
    }
    if (typeof patch.leadTime === 'string' && patch.leadTime.trim()) {
      product.leadTime = patch.leadTime.trim();
    }
    if (typeof patch.deliverableUrl === 'string' && patch.deliverableUrl.trim()) {
      product.deliverableUrl = patch.deliverableUrl.trim();
    }
    if (typeof patch.deliverableLabel === 'string' && patch.deliverableLabel.trim()) {
      product.deliverableLabel = patch.deliverableLabel.trim();
    }
    this.persistState();
    this.broadcastCatalogUpdate('inventory:updated');
    return { ok: true, snapshot: this.getSnapshot(sessionId) };
  }

  public restockAll(sessionId: string): { restockedCount: number; snapshot: CatalogSnapshotResponse } {
    const updated = restockCatalogToInitial(this.state);
    if (updated.length > 0) {
      this.persistState();
      this.broadcastCatalogUpdate('inventory:restocked');
    }
    return {
      restockedCount: updated.length,
      snapshot: this.getSnapshot(sessionId),
    };
  }

  public addSubscriber(res: Response, sessionId: string): void {
    this.subscribers.set(res, sessionId);
    const snapshot = this.getSnapshot(sessionId);
    this.writeSseEvent(res, 'inventory:snapshot', snapshot);
  }

  public removeSubscriber(res: Response): void {
    this.subscribers.delete(res);
  }

  private writeSseEvent(res: Response, eventName: string, payload: unknown): void {
    try {
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.subscribers.delete(res);
    }
  }

  public broadcastCatalogUpdate(eventName: string, extra?: Record<string, unknown>): void {
    for (const [res, subscriberSessionId] of this.subscribers.entries()) {
      const snapshot = this.getSnapshot(subscriberSessionId);
      this.writeSseEvent(res, eventName, { ...snapshot, ...extra });
    }
  }
}

export const inventoryStore = new InventoryStore();
