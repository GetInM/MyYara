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
import type {
  CatalogSnapshotResponse,
  InventoryLedgerState,
  OrderRecord,
  PaymentSummary,
  ProductCatalogEntry,
  ProductCategory,
  ProductPublicView,
  ShippingDetails,
  WooAnalyticsSummary,
  WooDownloadItem,
  WooOrderStatus,
  WooSortOption,
} from '../lib/types';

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

const ALL_CATEGORIES: ProductCategory[] = [
  'Software & Web Apps',
  'Browser Extensions & Plugins',
  'APIs, Cloud & Integrations',
  'AI Systems & Automations',
  'UI/UX & Productivity Systems',
  'Maintenance & Retainers',
];

const SEED_PRODUCTS: ProductCatalogEntry[] = [
  {
    id: 'saas-platform-dev',
    slug: 'custom-micro-saas-platform-build',
    sku: 'YRA-SW-01',
    name: 'Custom Micro-SaaS Platform Build',
    category: 'Software & Web Apps',
    edition: 'Sprint 04',
    priceCents: 8500000, // ETB 85,000
    regularPriceCents: 9500000,
    initialStock: 4,
    totalStock: 4,
    imageUrl: '/src/assets/images/product_dev_tools_1796360625877.jpg',
    tagline: 'Full-stack React, TypeScript & SQL SaaS with role auth, billing & admin dashboard',
    description:
      'End-to-end engineering of a production-ready multi-tenant SaaS application including role-based access control, automated billing workflows, real-time analytics views, and cloud deployment.',
    leadTime: '3–4 weeks delivery · Dedicated sprint',
    deliverableLabel: 'SaaS Architecture Blueprint & Starter Repo Access',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-sw-01-starter',
    specs: [
      { label: 'Core Stack', value: 'React, TypeScript, Node.js, PostgreSQL' },
      { label: 'Included Modules', value: 'Auth, RBAC, Billing Hooks & Admin UI' },
      { label: 'Turnaround', value: '21–28 Business Days' },
      { label: 'Post-Launch', value: '30-Day Bug & Deployment Warranty' },
    ],
  },
  {
    id: 'business-portal-app',
    slug: 'inventory-and-client-portal-web-app',
    sku: 'YRA-SW-02',
    name: 'Inventory & Client Portal Web App',
    category: 'Software & Web Apps',
    edition: 'Sprint 06',
    priceCents: 4800000, // ETB 48,000
    initialStock: 5,
    totalStock: 5,
    imageUrl: '/src/assets/images/product_productivity_templates_1796360625702.jpg',
    tagline: 'Tailored operations portal for stock control, invoicing, staff roles & reporting',
    description:
      'Custom internal business software engineered for retail, logistics, or service teams requiring real-time inventory locking, automated order invoicing, and exportable financial summaries.',
    leadTime: '2–3 weeks delivery · Team handover',
    deliverableLabel: 'Client Portal Deployment Package & Admin Handbook',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-sw-02-portal',
    specs: [
      { label: 'Architecture', value: 'Responsive Web App + REST API + Ledger' },
      { label: 'Capabilities', value: 'Stock Locks, Invoicing & Role Permissions' },
      { label: 'Turnaround', value: '14–21 Business Days' },
      { label: 'Training', value: 'Live Team Onboarding Session Included' },
    ],
  },
  {
    id: 'chrome-extension-build',
    slug: 'custom-chrome-and-edge-extension-mv3',
    sku: 'YRA-EXT-01',
    name: 'Custom Chrome & Edge Extension (MV3)',
    category: 'Browser Extensions & Plugins',
    edition: 'Sprint 03',
    priceCents: 2800000, // ETB 28,000
    regularPriceCents: 3200000,
    initialStock: 6,
    totalStock: 6,
    imageUrl: null,
    tagline: 'Manifest V3 browser extension with side panel UI, background sync & store setup',
    description:
      'Lightweight browser extension built on Manifest V3 featuring DOM automation content scripts, side-panel or popup workspace, encrypted local storage, OAuth login, and Web Store submission readiness.',
    leadTime: '10–14 days delivery · Store ready',
    deliverableLabel: 'Signed MV3 Extension Zip & Chrome Web Store Manifest',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-ext-01-mv3',
    specs: [
      { label: 'Standard', value: 'Manifest V3 (Chrome, Edge, Brave, Firefox)' },
      { label: 'Components', value: 'Side Panel, Content Scripts & Service Worker' },
      { label: 'Turnaround', value: '10–14 Business Days' },
      { label: 'Publishing', value: 'Chrome Web Store Package & Review Prep' },
    ],
  },
  {
    id: 'ide-cms-plugin',
    slug: 'vs-code-figma-or-cms-plugin',
    sku: 'YRA-EXT-02',
    name: 'VS Code, Figma or CMS Plugin',
    category: 'Browser Extensions & Plugins',
    edition: 'Sprint 05',
    priceCents: 2200000, // ETB 22,000
    initialStock: 5,
    totalStock: 5,
    imageUrl: null,
    tagline: 'Custom workflow extension for VS Code, Figma, WordPress, or Shopify storefronts',
    description:
      'Targeted plugin development extending your engineering editor, design tool, or CMS with bespoke command palettes, live external API panels, automated linting, or custom storefront widgets.',
    leadTime: '7–10 days delivery · Full source code',
    deliverableLabel: 'Compiled Plugin VSIX/Zip & Maintainer Guide',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-ext-02-plugin',
    specs: [
      { label: 'Supported Hosts', value: 'VS Code, Figma, WordPress, Shopify' },
      { label: 'Deliverables', value: 'Signed Extension Bundle + Source Repo' },
      { label: 'Turnaround', value: '7–10 Business Days' },
      { label: 'Documentation', value: 'Setup, API & Maintainer Guide' },
    ],
  },
  {
    id: 'payment-api-integration',
    slug: 'payment-and-webhook-api-integration',
    sku: 'YRA-API-01',
    name: 'Payment & Webhook API Integration',
    category: 'APIs, Cloud & Integrations',
    edition: 'Sprint 02',
    priceCents: 2400000, // ETB 24,000
    initialStock: 6,
    totalStock: 6,
    imageUrl: null,
    tagline: 'Secure payment checkout integration with idempotency, verification & ledger sync',
    description:
      'Production integration of online payment gateways (card tokenization, Telebirr, Chapa, or bank transfer callbacks) with cryptographic webhook verification, idempotency protection, and receipts.',
    leadTime: '7–10 days delivery · Sandbox verified',
    deliverableLabel: 'Gateway SDK Wrapper & Webhook Postman Collection',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-api-01-gateway',
    specs: [
      { label: 'Gateways', value: 'Card Tokenization, Chapa, Telebirr & Webhooks' },
      { label: 'Reliability', value: 'Idempotency Keys & Signature Checks' },
      { label: 'Turnaround', value: '7–10 Business Days' },
      { label: 'Verification', value: 'Automated End-to-End Test Suite' },
    ],
  },
  {
    id: 'cloud-backend-architecture',
    slug: 'scalable-backend-and-cloud-setup',
    sku: 'YRA-API-02',
    name: 'Scalable Backend & Cloud Setup',
    category: 'APIs, Cloud & Integrations',
    edition: 'Sprint 08',
    priceCents: 3800000, // ETB 38,000
    regularPriceCents: 4200000,
    initialStock: 4,
    totalStock: 4,
    imageUrl: '/src/assets/images/product_educational_course_1796360626007.jpg',
    tagline: 'Containerized REST/GraphQL API server, automated backups, SSL & CI/CD pipeline',
    description:
      'Fault-tolerant backend API service featuring rate limiting, structured observability, automated encrypted database backups, Docker containerization, and zero-downtime cloud deployments.',
    leadTime: '10–14 days delivery · CI/CD included',
    deliverableLabel: 'Docker Compose, Terraform & CI/CD Runbook Bundle',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-api-02-cloud',
    specs: [
      { label: 'Runtime', value: 'Node.js / TypeScript / Docker Containers' },
      { label: 'Infrastructure', value: 'TLS Routing, CI/CD & Scheduled Backups' },
      { label: 'Turnaround', value: '10–14 Business Days' },
      { label: 'Handoff', value: 'Architecture Diagram & Ops Runbook' },
    ],
  },
  {
    id: 'ai-rag-workflow-suite',
    slug: 'custom-ai-assistant-and-workflow-automation',
    sku: 'YRA-AI-01',
    name: 'Custom AI Assistant & Workflow Automation',
    category: 'AI Systems & Automations',
    edition: 'Sprint 07',
    priceCents: 3500000, // ETB 35,000
    initialStock: 4,
    totalStock: 4,
    imageUrl: '/src/assets/images/product_ai_automations_1796360625746.jpg',
    tagline: 'Document-grounded AI Q&A assistant wired to CRM, email & operational pipelines',
    description:
      'Practical AI assistant grounded in your internal PDFs, manuals, and product catalog, paired with automated workflow triggers for customer support drafting, lead triage, and data extraction.',
    leadTime: '2 weeks delivery · Guardrailed prompts',
    deliverableLabel: 'RAG Pipeline Config & Prompt Schema Pack',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-ai-01-rag',
    specs: [
      { label: 'AI Capabilities', value: 'Document Retrieval (RAG) + Structured JSON' },
      { label: 'Automations', value: 'Email, Webhook, Slack & Sheet Pipelines' },
      { label: 'Turnaround', value: '14 Business Days' },
      { label: 'Safeguards', value: 'Rate Limits, Token Caps & Audit Logs' },
    ],
  },
  {
    id: 'design-system-workspace',
    slug: 'product-ui-ux-system-and-creative-kit',
    sku: 'YRA-UI-01',
    name: 'Product UI/UX System & Creative Kit',
    category: 'UI/UX & Productivity Systems',
    edition: 'Sprint 09',
    priceCents: 1850000, // ETB 18,500
    initialStock: 7,
    totalStock: 7,
    imageUrl: '/src/assets/images/product_creative_assets_1796360626546.jpg',
    tagline: 'Figma design system, responsive storefront screens, brand tokens & Notion ops kit',
    description:
      'Cohesive visual identity and reusable Figma component library built for web and mobile products, bundled with clickable prototypes, typography scales, and an organized Notion delivery workspace.',
    leadTime: '7–12 days delivery · Figma + Assets',
    deliverableLabel: 'Figma Design System Tokens & Component Library',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-ui-01-kit',
    specs: [
      { label: 'Design System', value: 'Figma Tokens, Grids & 20+ Components' },
      { label: 'Deliverables', value: 'Interactive Prototype, Brand Kit & Notion Ops' },
      { label: 'Turnaround', value: '7–12 Business Days' },
      { label: 'Accessibility', value: 'WCAG AA Contrast & Responsive Specs' },
    ],
  },
  {
    id: 'monthly-sla-retainer',
    slug: 'monthly-engineering-retainer-and-sla',
    sku: 'YRA-SLA-01',
    name: 'Monthly Engineering Retainer & SLA',
    category: 'Maintenance & Retainers',
    edition: 'Tier 01',
    priceCents: 3200000, // ETB 32,000
    initialStock: 3,
    totalStock: 3,
    imageUrl: null,
    tagline: '20 priority engineering hours, security patching, monitoring & team advisory',
    description:
      'Dedicated monthly engineering allocation providing fast bug resolution, dependency and security upgrades, performance tuning, uptime checks, and direct developer consultation.',
    leadTime: 'Active immediately · Monthly slot',
    deliverableLabel: 'Dedicated SLA Portal & Priority Onboarding Brief',
    deliverableUrl: 'https://yaratech.et/deliverables/yara-sla-01-onboarding',
    specs: [
      { label: 'Allocation', value: '20 Priority Engineering Hours / Month' },
      { label: 'Response Time', value: 'Under 4 Business Hours SLA' },
      { label: 'Scope', value: 'Bug Fixes, Security Patches & Feature Sprints' },
      { label: 'Communication', value: 'Direct Developer Phone & Email Channel' },
    ],
  },
];

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LEDGER_FILE = path.resolve(DATA_DIR, 'ledger.json');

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
  private subscribers = new Map<Response, string>();
  private reaperInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.state = this.loadState();
    this.startReaper();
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
            } else if (persisted && persisted.id && persisted.name && persisted.category) {
              base.products[id] = {
                ...persisted,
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
    paymentToken: string;
    idempotencyKey: string;
    shipping: Partial<ShippingDetails>;
    customerEmail?: string;
  }):
    | { ok: true; status: number; order: OrderRecord; snapshot: CatalogSnapshotResponse }
    | { ok: false; status: number; code: string; message: string; fieldErrors?: Record<string, string> } {
    const { sessionId, paymentToken, idempotencyKey, shipping, customerEmail } = params;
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

    const token = this.paymentTokens.get(paymentToken);
    if (!token || token.sessionId !== sessionId || token.used || token.expiresAt <= now) {
      return {
        ok: false,
        status: 402,
        code: 'INVALID_PAYMENT_TOKEN',
        message: 'Payment authorization expired or invalid. Please re-enter your card details.',
      };
    }

    const paymentSummary: PaymentSummary = {
      tokenId: token.tokenId,
      brand: token.brand,
      last4: token.last4,
      expMonth: token.expMonth,
      expYear: token.expYear,
      cardholderName: token.cardholderName,
      authorizedAt: now,
    };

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

    token.used = true;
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
