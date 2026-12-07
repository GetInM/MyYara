import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { inventoryStore } from './src/server/store';
import { authStore } from './src/server/auth';
import { emailService } from './src/server/email';
import { messagingStore } from './src/server/messaging';
import { realtimeHub } from './src/server/realtime';
import { validateNewServiceInput, type PublicUser } from './src/lib/auth';
import {
  validateContactInquiry,
  type ContactInquiryRecord,
  type ContactInquiryStatus,
} from './src/lib/contact';
import {
  MAX_ATTACHMENT_BYTES,
  SlidingWindowRateLimiter,
  type ConversationStatus,
} from './src/lib/messaging';
import type {
  ProductCatalogEntry,
  ProductCategory,
  WooDownloadItem,
  WooOrderStatus,
  WooServiceType,
  WooSortOption,
} from './src/lib/types';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const INQUIRIES_FILE = path.resolve(DATA_DIR, 'inquiries.json');

const authRateLimiter = new SlidingWindowRateLimiter(20, 60_000);
const messageRateLimiter = new SlidingWindowRateLimiter(25, 60_000);
const uploadRateLimiter = new SlidingWindowRateLimiter(12, 60_000);

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 1,
  },
});

function readInquiries(): ContactInquiryRecord[] {
  try {
    if (INQUIRIES_FILE.startsWith(DATA_DIR + path.sep) && fs.existsSync(INQUIRIES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(INQUIRIES_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fall back to empty inquiries
  }
  return [];
}

function writeInquiries(inquiries: ContactInquiryRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = path.resolve(DATA_DIR, `inquiries.${process.pid}.tmp`);
    if (!tmpPath.startsWith(DATA_DIR + path.sep) || !INQUIRIES_FILE.startsWith(DATA_DIR + path.sep)) {
      return;
    }
    fs.writeFileSync(tmpPath, JSON.stringify(inquiries, null, 2), 'utf-8');
    fs.renameSync(tmpPath, INQUIRIES_FILE);
  } catch {
    // Non-fatal persistence safeguard
  }
}

function getClientIp(req: express.Request): string {
  const fwd = req.header('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || req.ip || 'unknown';
}

function getBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  return `${proto}://${host}`;
}

function getAuthenticatedUser(req: express.Request): PublicUser | null {
  return authStore.verifyBearerToken(req.header('authorization'));
}

function requireAnyAuth(
  req: express.Request,
  res: express.Response
): PublicUser | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ code: 'UNAUTHORIZED', message: 'Authentication required.' });
    return null;
  }
  return user;
}

function requireCustomer(
  req: express.Request,
  res: express.Response
): PublicUser | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ code: 'UNAUTHORIZED', message: 'Please sign in or start a guest chat first.' });
    return null;
  }
  if (user.role !== 'customer') {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Customer account required.' });
    return null;
  }
  if (!user.isGuest && !user.emailVerified) {
    res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Please verify your email address before accessing your account.',
    });
    return null;
  }
  return user;
}

function requireAdmin(
  req: express.Request,
  res: express.Response
): PublicUser | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ code: 'UNAUTHORIZED', message: 'Admin authentication required.' });
    return null;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Admin privileges required.' });
    return null;
  }
  return user;
}

function rejectActiveRole(
  req: express.Request,
  res: express.Response,
  blockedRole: 'admin' | 'customer',
  message: string
): boolean {
  const user = getAuthenticatedUser(req);
  if (user && user.role === blockedRole) {
    res.status(403).json({ code: 'FORBIDDEN', message });
    return true;
  }
  return false;
}

function requireFullAccount(
  req: express.Request,
  res: express.Response
): PublicUser | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Please sign in as a Customer or Admin first.',
    });
    return null;
  }
  if (user.role === 'customer' && user.isGuest) {
    res.status(403).json({
      code: 'FORBIDDEN',
      message: 'Guests can message admin without logging in, but must sign in or sign up as a Customer to access catalog, bookings, and checkout.',
    });
    return null;
  }
  if (user.role === 'customer' && !user.emailVerified) {
    res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Please verify your email address before accessing the site.',
    });
    return null;
  }
  return user;
}

function getSessionId(req: express.Request): string {
  const headerVal = req.header('x-session-id');
  const queryVal = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
  const candidate = (headerVal || queryVal || '').trim();
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(candidate)) {
    return candidate;
  }
  return 'anonymous-session';
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  realtimeHub.attach(httpServer);

  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/presence/admin', (_req, res) => {
    res.json({
      online: realtimeHub.isAdminOnline(),
      liveMailConfigured: emailService.isLiveMailConfigured(),
    });
  });

  app.get('/api/catalog', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    res.json(inventoryStore.getSnapshot(sessionId));
  });

  app.get('/api/inventory/stream', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    inventoryStore.addSubscriber(res, sessionId);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      inventoryStore.removeSubscriber(res);
    });
  });

  app.put('/api/cart/items/:productId', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const { productId } = req.params;
    const rawQty = req.body?.qty;

    if (typeof rawQty !== 'number' || !Number.isInteger(rawQty)) {
      res.status(400).json({
        code: 'INVALID_QUANTITY',
        message: 'Quantity must be an integer.',
      });
      return;
    }

    const { result, snapshot } = inventoryStore.reserveItem(sessionId, productId, rawQty);
    if (!result.ok) {
      const status = result.code === 'PRODUCT_NOT_FOUND' ? 404 : result.code === 'INSUFFICIENT_STOCK' ? 409 : 400;
      res.status(status).json({
        code: result.code,
        message: result.message,
        maxAllowedForSession: result.maxAllowedForSession,
        snapshot,
      });
      return;
    }

    res.json({
      ok: true,
      qty: result.qty,
      snapshot,
    });
  });

  app.delete('/api/cart', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const snapshot = inventoryStore.clearCart(sessionId);
    res.json({ ok: true, snapshot });
  });

  app.post('/api/payments/tokenize', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const { cardholderName, cardNumber, expMonth, expYear, cvc } = req.body ?? {};
    const result = inventoryStore.tokenizePayment(sessionId, {
      cardholderName,
      cardNumber,
      expMonth,
      expYear,
      cvc,
    });

    if (!result.ok) {
      res.status(400).json({
        code: 'PAYMENT_VALIDATION_FAILED',
        message: 'Card verification failed. Check the highlighted fields.',
        errors: result.errors,
      });
      return;
    }

    res.status(201).json(result);
  });

  app.post('/api/payments/receipt', (req, res) => {
    const authUser = requireFullAccount(req, res);
    if (!authUser) return;

    const rate = uploadRateLimiter.check(`rcpt:${authUser.id}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many receipt uploads. Please wait a moment.' });
      return;
    }

    uploadMiddleware.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Receipt exceeds the 5 MB limit.'
            : 'Invalid receipt upload.';
        res.status(400).json({ message: msg });
        return;
      }

      if (!req.file) {
        res.status(400).json({ message: 'Select a JPG, PNG, or PDF receipt (up to 5 MB).' });
        return;
      }

      const saved = inventoryStore.savePaymentReceipt({
        user: authUser,
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalFilename: req.file.originalname,
      });

      if (!saved.ok) {
        res.status(saved.status).json({ message: saved.message });
        return;
      }

      res.status(201).json({ ok: true, receipt: saved.receipt });
    });
  });

  app.get('/api/payments/receipt/:receiptId', (req, res) => {
    const authUser = requireFullAccount(req, res);
    if (!authUser) return;
    const found = inventoryStore.getPaymentReceiptFileForUser(req.params.receiptId, authUser);
    if (!found.ok) {
      res.status(found.status).json({ message: found.message });
      return;
    }
    res.setHeader('Content-Type', found.meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${found.meta.filename.replace(/"/g, '')}"`
    );
    res.sendFile(found.filePath, { dotfiles: 'allow' });
  });

  app.post('/api/checkout', (req, res) => {
    const authUser = requireFullAccount(req, res);
    if (!authUser) return;
    const sessionId = getSessionId(req);
    const { paymentMethod, paymentToken, bankTransfer, idempotencyKey, shipping } = req.body ?? {};

    const result = inventoryStore.processCheckout({
      sessionId,
      paymentMethod: paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'card',
      paymentToken: typeof paymentToken === 'string' ? paymentToken : '',
      bankTransfer: bankTransfer && typeof bankTransfer === 'object' ? bankTransfer : undefined,
      idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : '',
      shipping: shipping && typeof shipping === 'object' ? shipping : {},
      customerEmail: authUser.role === 'customer' ? authUser.email : undefined,
      authUserId: authUser.id,
    });

    if (!result.ok) {
      res.status(result.status).json({
        code: result.code,
        message: result.message,
        fieldErrors: result.fieldErrors,
        snapshot: inventoryStore.getSnapshot(sessionId),
      });
      return;
    }

    res.status(result.status).json({
      ok: true,
      order: result.order,
      snapshot: result.snapshot,
    });
  });

  app.get('/api/orders', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    res.json(inventoryStore.getOrdersForSession(sessionId));
  });

  // ============================================================================
  // WooCommerce Store API Routes (/api/store/*)
  // ============================================================================
  app.get('/api/store/products', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? (req.query.category.trim() as 'All' | ProductCategory)
        : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const minPriceCents =
      typeof req.query.minPrice === 'string' && req.query.minPrice.trim()
        ? Math.round(Number(req.query.minPrice) * 100)
        : undefined;
    const maxPriceCents =
      typeof req.query.maxPrice === 'string' && req.query.maxPrice.trim()
        ? Math.round(Number(req.query.maxPrice) * 100)
        : undefined;
    const inStockOnly = req.query.stockStatus === 'instock';
    const orderby = (
      typeof req.query.orderby === 'string' ? req.query.orderby : 'menu_order'
    ) as WooSortOption;
    const rawType = typeof req.query.serviceType === 'string' ? req.query.serviceType.trim() : 'All';
    const serviceType: 'All' | WooServiceType =
      rawType === 'booking' ||
      rawType === 'digital' ||
      rawType === 'subscription' ||
      rawType === 'integration'
        ? rawType
        : 'All';

    const outcome = inventoryStore.queryStoreProducts(sessionId, {
      category,
      serviceType,
      search,
      minPriceCents: Number.isFinite(minPriceCents) ? minPriceCents : undefined,
      maxPriceCents: Number.isFinite(maxPriceCents) ? maxPriceCents : undefined,
      inStockOnly,
      orderby,
    });
    res.json({ ok: true, ...outcome });
  });

  app.get('/api/store/products/:slugOrId', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const found = inventoryStore.getProductBySlugOrId(sessionId, req.params.slugOrId);
    if (!found) {
      res.status(404).json({ code: 'PRODUCT_NOT_FOUND', message: 'Service product not found.' });
      return;
    }
    res.json({ ok: true, ...found });
  });

  app.get('/api/store/cart', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const snapshot = inventoryStore.getSnapshot(sessionId);
    res.json({ ok: true, cart: snapshot.cart, snapshot });
  });

  app.post('/api/store/cart/add-item', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
    const qty = typeof req.body?.quantity === 'number' ? req.body.quantity : req.body?.qty;
    if (!productId || typeof qty !== 'number' || !Number.isInteger(qty)) {
      res.status(400).json({ code: 'INVALID_REQUEST', message: 'Valid productId and integer quantity are required.' });
      return;
    }
    const { result, snapshot } = inventoryStore.reserveItem(sessionId, productId, qty);
    if (!result.ok) {
      const status = result.code === 'PRODUCT_NOT_FOUND' ? 404 : result.code === 'INSUFFICIENT_STOCK' ? 409 : 400;
      res.status(status).json({
        code: result.code,
        message: result.message,
        maxAllowedForSession: result.maxAllowedForSession,
        snapshot,
      });
      return;
    }
    const product = snapshot.products.find((p) => p.id === productId);
    res.json({
      ok: true,
      qty: result.qty,
      notice: product
        ? {
            id: `notice_${Date.now()}`,
            type: 'success',
            text: `"${product.name}" reserved in your cart (${result.qty} ${result.qty === 1 ? 'slot' : 'slots'}).`,
            actionLabel: 'View cart',
            actionTarget: 'cart',
          }
        : undefined,
      snapshot,
    });
  });

  app.post('/api/store/cart/apply-coupon', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const outcome = inventoryStore.applyCoupon(sessionId, code);
    if (!outcome.ok) {
      res.status(400).json({ code: 'INVALID_COUPON', message: outcome.message, snapshot: outcome.snapshot });
      return;
    }
    res.json({ ok: true, message: outcome.message, snapshot: outcome.snapshot });
  });

  app.delete('/api/store/cart/remove-coupon', (req, res) => {
    const account = requireFullAccount(req, res);
    if (!account) return;
    const sessionId = getSessionId(req);
    const snapshot = inventoryStore.removeCoupon(sessionId);
    res.json({ ok: true, message: 'Coupon removed.', snapshot });
  });

  app.post('/api/store/checkout', (req, res) => {
    const authUser = requireFullAccount(req, res);
    if (!authUser) return;
    const sessionId = getSessionId(req);
    const { paymentMethod, paymentToken, bankTransfer, idempotencyKey, billing, shipping } =
      req.body ?? {};
    const resolvedBilling = billing && typeof billing === 'object' ? billing : shipping;

    const result = inventoryStore.processCheckout({
      sessionId,
      paymentMethod: paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'card',
      paymentToken: typeof paymentToken === 'string' ? paymentToken : '',
      bankTransfer: bankTransfer && typeof bankTransfer === 'object' ? bankTransfer : undefined,
      idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : '',
      shipping: resolvedBilling && typeof resolvedBilling === 'object' ? resolvedBilling : {},
      customerEmail: authUser.role === 'customer' ? authUser.email : undefined,
      authUserId: authUser.id,
    });

    if (!result.ok) {
      res.status(result.status).json({
        code: result.code,
        message: result.message,
        fieldErrors: result.fieldErrors,
        snapshot: inventoryStore.getSnapshot(sessionId),
      });
      return;
    }

    res.status(result.status).json({
      ok: true,
      order: result.order,
      snapshot: result.snapshot,
    });
  });

  app.post('/api/contact', (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;
    const {
      name,
      email,
      topic,
      message,
      category,
      serviceId,
      serviceName,
      askingPriceEtb,
    } = req.body ?? {};
    if (typeof email === 'string' && authStore.isReservedAdminEmail(email)) {
      res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Administrator email addresses cannot submit customer inquiries.',
      });
      return;
    }
    const errors = validateContactInquiry({ name, email, topic, message });
    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        code: 'CONTACT_VALIDATION_FAILED',
        message: 'Please review the highlighted fields before sending.',
        errors,
      });
      return;
    }

    const existing = readInquiries();
    const inquiry: ContactInquiryRecord = {
      inquiryId: `INQ-${1000 + existing.length + 1}`,
      createdAt: Date.now(),
      status: 'new',
      name: String(name).trim(),
      email: String(email).trim(),
      topic: String(topic).trim(),
      message: String(message).trim(),
      category: typeof category === 'string' && category.trim() ? category.trim() : undefined,
      serviceId: typeof serviceId === 'string' && serviceId.trim() ? serviceId.trim() : undefined,
      serviceName: typeof serviceName === 'string' && serviceName.trim() ? serviceName.trim() : undefined,
      askingPriceEtb:
        typeof askingPriceEtb === 'string' && askingPriceEtb.trim() ? askingPriceEtb.trim() : undefined,
    };

    writeInquiries([inquiry, ...existing]);
    res.status(201).json({ ok: true, inquiry });
  });

  // ============================================================================
  // Customer Auth, Magic Link, Email Verification, Password Reset & Guest Chat
  // ============================================================================
  app.post('/api/auth/signup', async (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'admin',
        'Signed-in administrators cannot sign up as a customer.'
      )
    ) {
      return;
    }
    const rate = authRateLimiter.check(`auth:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many requests. Please try again in a minute.' });
      return;
    }
    const { fullName, email, phone, company, password, confirmPassword, verificationMethod } =
      req.body ?? {};
    const outcome = await authStore.signupCustomer(
      { fullName, email, phone, company, password, confirmPassword, verificationMethod },
      getBaseUrl(req)
    );
    if (!outcome.ok) {
      res.status(outcome.status).json({
        code: 'SIGNUP_FAILED',
        message: outcome.message,
        errors: outcome.errors,
      });
      return;
    }
    messagingStore.syncCustomerMetadata(outcome.user);
    res.status(201).json({
      ok: true,
      user: outcome.user,
      verificationRequired: true,
      verificationMethod: outcome.verificationMethod,
      channelConfigured: outcome.channelConfigured,
      liveMailConfigured: outcome.liveMailConfigured,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'admin',
        'Signed-in administrators cannot sign in as a customer.'
      )
    ) {
      return;
    }
    const rate = authRateLimiter.check(`auth:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many sign-in attempts. Wait a moment and try again.' });
      return;
    }
    const { email, password } = req.body ?? {};
    const outcome = authStore.loginCustomer({ email, password });
    if (!outcome.ok) {
      res.status(outcome.status).json({
        code: outcome.code ?? 'LOGIN_FAILED',
        message: outcome.message,
        errors: outcome.errors,
        ...(outcome.code === 'EMAIL_NOT_VERIFIED'
          ? {
              verificationMethod: outcome.verificationMethod ?? 'email',
              hasPhone: Boolean(outcome.phone),
              phone: outcome.phone,
              channelConfigured: emailService.isChannelConfigured(
                outcome.verificationMethod ?? 'email'
              ),
              liveMailConfigured: emailService.isLiveMailConfigured(),
            }
          : {}),
      });
      return;
    }
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/auth/signin', (req, res) => {
    const rate = authRateLimiter.check(`auth:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many sign-in attempts. Wait a moment and try again.' });
      return;
    }
    const { email, password } = req.body ?? {};
    const emailStr = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const isAdminEmail = authStore.isReservedAdminEmail(emailStr);

    if (isAdminEmail) {
      if (
        rejectActiveRole(
          req,
          res,
          'customer',
          'Customer accounts cannot sign in to the Admin portal.'
        )
      ) {
        return;
      }
      const status = authStore.getAdminStatus();
      if (!status.envConfigured && !status.adminClaimed) {
        res.status(403).json({
          code: 'ADMIN_SETUP_REQUIRED',
          message: 'Admin account has not been set up yet. Set your admin password below.',
        });
        return;
      }
      const outcome = authStore.loginAdmin({ email: emailStr, password });
      if (!outcome.ok) {
        res.status(outcome.status).json({
          code: 'LOGIN_FAILED',
          message: outcome.message,
        });
        return;
      }
      res.json({ ok: true, user: outcome.user, token: outcome.token });
      return;
    }

    if (
      rejectActiveRole(
        req,
        res,
        'admin',
        'Signed-in administrators cannot sign in as a customer.'
      )
    ) {
      return;
    }
    const outcome = authStore.loginCustomer({ email: emailStr, password });
    if (!outcome.ok) {
      res.status(outcome.status).json({
        code: outcome.code ?? 'LOGIN_FAILED',
        message: outcome.message,
        errors: outcome.errors,
        ...(outcome.code === 'EMAIL_NOT_VERIFIED'
          ? {
              verificationMethod: outcome.verificationMethod ?? 'email',
              hasPhone: Boolean(outcome.phone),
              phone: outcome.phone,
              channelConfigured: emailService.isChannelConfigured(
                outcome.verificationMethod ?? 'email'
              ),
              liveMailConfigured: emailService.isLiveMailConfigured(),
            }
          : {}),
      });
      return;
    }
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/auth/guest', (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'admin',
        'Signed-in administrators cannot start a customer guest chat.'
      )
    ) {
      return;
    }
    const rate = authRateLimiter.check(`auth:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many guest chat requests. Please wait a minute.' });
      return;
    }
    const { fullName, email } = req.body ?? {};
    const outcome = authStore.startGuestSession({ fullName, email });
    if (!outcome.ok) {
      res.status(outcome.status).json({
        code: 'GUEST_AUTH_FAILED',
        message: outcome.message,
        errors: outcome.errors,
      });
      return;
    }
    messagingStore.syncCustomerMetadata(outcome.user);
    res.status(201).json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/auth/magic-link', async (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'admin',
        'Signed-in administrators cannot use customer magic-link sign-in.'
      )
    ) {
      return;
    }
    const rate = authRateLimiter.check(`magic:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many magic link requests. Please wait a minute.' });
      return;
    }
    const outcome = await authStore.requestMagicLink(req.body?.email, getBaseUrl(req));
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message, errors: outcome.errors });
      return;
    }
    res.json({
      ok: true,
      message: outcome.message,
      liveMailConfigured: emailService.isLiveMailConfigured(),
    });
  });

  app.post('/api/auth/magic-link/redeem', (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'admin',
        'Signed-in administrators cannot redeem customer magic links.'
      )
    ) {
      return;
    }
    const outcome = authStore.redeemMagicLink(String(req.body?.token ?? ''));
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }
    messagingStore.syncCustomerMetadata(outcome.user);
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/auth/verify-email', (req, res) => {
    const rate = authRateLimiter.check(`verify:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many verification attempts. Please wait a minute.' });
      return;
    }
    const outcome = authStore.verifyEmailToken(String(req.body?.token ?? ''));
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }
    messagingStore.syncCustomerMetadata(outcome.user);
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const rate = authRateLimiter.check(`verify-otp:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many verification attempts. Please wait a minute.' });
      return;
    }
    const outcome = authStore.verifyOtpCode({
      email: typeof req.body?.email === 'string' ? req.body.email : undefined,
      code: typeof req.body?.code === 'string' ? req.body.code : undefined,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }
    messagingStore.syncCustomerMetadata(outcome.user);
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/auth/verify-email/resend', async (req, res) => {
    const rate = authRateLimiter.check(`verify-resend:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many requests. Please try again in a minute.' });
      return;
    }
    const requestedMethod =
      req.body?.method === 'sms' || req.body?.method === 'whatsapp' ? req.body.method : 'email';
    const requestedPhone = typeof req.body?.phone === 'string' ? req.body.phone : undefined;
    const authed = getAuthenticatedUser(req);
    const targetEmail =
      authed && authed.role === 'customer' && !authed.isGuest
        ? authed.email
        : typeof req.body?.email === 'string'
          ? req.body.email
          : undefined;
    const outcome = await authStore.requestVerificationCode({
      email: targetEmail,
      method: requestedMethod,
      phone: requestedPhone,
      baseUrl: getBaseUrl(req),
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message, errors: outcome.errors });
      return;
    }
    res.json({
      ok: true,
      method: outcome.method,
      channelConfigured: outcome.channelConfigured,
      message: outcome.message,
      liveMailConfigured: emailService.isLiveMailConfigured(),
    });
  });

  app.post('/api/auth/verify-email/preview', (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;
    const updated = authStore.verifyAuthenticatedCustomerInPreview(customer.id);
    if (!updated) {
      res.status(403).json({
        message: 'Direct preview verification is unavailable when live email delivery is configured or for guest sessions.',
      });
      return;
    }
    messagingStore.syncCustomerMetadata(updated);
    res.json({ ok: true, user: updated });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const rate = authRateLimiter.check(`reset:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many reset requests. Please wait a minute.' });
      return;
    }
    const outcome = await authStore.requestPasswordReset(req.body?.email, getBaseUrl(req));
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message, errors: outcome.errors });
      return;
    }
    res.json({
      ok: true,
      message: outcome.message,
      liveMailConfigured: emailService.isLiveMailConfigured(),
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const { token, newPassword } = req.body ?? {};
    const outcome = authStore.confirmPasswordReset({ token, newPassword });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message, errors: outcome.errors });
      return;
    }
    messagingStore.syncCustomerMetadata(outcome.user);
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ code: 'UNAUTHORIZED', message: 'Not authenticated.' });
      return;
    }
    res.json({ ok: true, user });
  });

  // ============================================================================
  // Customer /account Overview, Conversations, Attachments & Notifications
  // ============================================================================
  app.get('/api/customer/overview', (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;
    const bookings = inventoryStore.getOrdersForCustomer(customer.email);
    const inquiries = readInquiries().filter(
      (inq) => inq.email.toLowerCase() === customer.email.toLowerCase()
    );
    const conversations = messagingStore.listConversationsForCustomer(customer.id);
    const notifications = messagingStore.listNotifications('customer', customer.id);

    const downloads: WooDownloadItem[] = customer.isGuest
      ? []
      : [...inventoryStore.getCustomerDownloads(customer.email)];

    if (!customer.isGuest) {
      for (const item of conversations) {
        const thread = messagingStore.getThreadForCustomer(item.conversation.id, customer.id);
        if (!thread) continue;
        for (const msg of thread.messages) {
          if (msg.privateDownload?.url) {
            downloads.push({
              id: `dl_msg_${msg.id}`,
              source: 'conversation',
              title: msg.privateDownload.title || 'Admin Deliverable',
              url: msg.privateDownload.url,
              note: msg.privateDownload.note,
              grantedAt: msg.createdAt,
            });
          }
        }
      }
      downloads.sort((a, b) => b.grantedAt - a.grantedAt);
    }

    res.json({
      ok: true,
      customer,
      bookings,
      downloads,
      inquiries,
      conversations,
      unreadMessages: messagingStore.getCustomerUnreadTotal(customer.id),
      notifications,
      adminOnline: realtimeHub.isAdminOnline(),
      liveMailConfigured: emailService.isLiveMailConfigured(),
    });
  });

  app.get('/api/conversations', (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;
    res.json({
      ok: true,
      conversations: messagingStore.listConversationsForCustomer(customer.id),
      unreadMessages: messagingStore.getCustomerUnreadTotal(customer.id),
      notifications: messagingStore.listNotifications('customer', customer.id),
      adminOnline: realtimeHub.isAdminOnline(),
    });
  });

  app.post('/api/conversations', async (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;

    const rate = messageRateLimiter.check(`conv:${customer.id}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many new conversations. Please wait a moment.' });
      return;
    }

    const { subject, productId, initialText, attachmentIds, forceNew } = req.body ?? {};
    const outcome = messagingStore.createOrFindConversation({
      customer,
      subject: typeof subject === 'string' ? subject : undefined,
      productId: typeof productId === 'string' && productId.trim() ? productId.trim() : undefined,
      initialText: typeof initialText === 'string' ? initialText : undefined,
      attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : undefined,
      forceNew: Boolean(forceNew),
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }

    if (outcome.created || outcome.initialMessage) {
      await realtimeHub.handlePostMessageDispatch({
        conversation: outcome.thread.conversation,
        message: outcome.initialMessage,
        isNewConversation: outcome.created,
        baseUrl: getBaseUrl(req),
      });
    }

    res.status(outcome.created ? 201 : 200).json({
      ok: true,
      created: outcome.created,
      thread: outcome.thread,
    });
  });

  app.get('/api/conversations/:conversationId', (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;
    const thread = messagingStore.getThreadForCustomer(req.params.conversationId, customer.id);
    if (!thread) {
      res.status(404).json({ message: 'Conversation not found.' });
      return;
    }
    res.json({
      ok: true,
      thread,
      adminOnline: realtimeHub.isAdminOnline(),
    });
  });

  app.post('/api/conversations/:conversationId/messages', async (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;

    const rate = messageRateLimiter.check(`msg:${customer.id}`);
    if (!rate.allowed) {
      res.status(429).json({
        message: 'You are sending messages too quickly. Please wait a few seconds.',
      });
      return;
    }

    const { text, attachmentIds } = req.body ?? {};
    const outcome = messagingStore.addMessage({
      conversationId: req.params.conversationId,
      senderRole: 'customer',
      senderName: customer.fullName,
      senderCustomerId: customer.id,
      text: typeof text === 'string' ? text : '',
      attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : undefined,
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }

    await realtimeHub.handlePostMessageDispatch({
      conversation: outcome.conversation,
      message: outcome.message,
      isNewConversation: false,
      baseUrl: getBaseUrl(req),
    });

    res.status(201).json({
      ok: true,
      message: outcome.message,
      conversation: outcome.conversation,
    });
  });

  app.post('/api/conversations/:conversationId/read', (req, res) => {
    const customer = requireCustomer(req, res);
    if (!customer) return;
    const outcome = messagingStore.markConversationRead({
      conversationId: req.params.conversationId,
      readerRole: 'customer',
      customerId: customer.id,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: 'Unable to mark conversation read.' });
      return;
    }
    realtimeHub.broadcastReadReceipt(
      req.params.conversationId,
      'customer',
      outcome.readAt,
      outcome.conversation
    );
    res.json({ ok: true, readAt: outcome.readAt, conversation: outcome.conversation });
  });

  // Protected Attachment Upload & Download (Customer own conversation or Admin)
  app.post('/api/attachments', (req, res) => {
    const user = requireAnyAuth(req, res);
    if (!user) return;

    const rate = uploadRateLimiter.check(`up:${user.id}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many file uploads. Please wait a moment.' });
      return;
    }

    uploadMiddleware.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Attachment exceeds the 5 MB limit.'
            : 'Invalid file upload.';
        res.status(400).json({ message: msg });
        return;
      }

      const conversationId =
        typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';
      if (!conversationId) {
        res.status(400).json({ message: 'conversationId is required for attachment upload.' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ message: 'Select a JPG, PNG, or PDF file (up to 5 MB).' });
        return;
      }

      const saved = messagingStore.saveAttachment({
        conversationId,
        user,
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalFilename: req.file.originalname,
      });

      if (!saved.ok) {
        res.status(saved.status).json({ message: saved.message });
        return;
      }

      res.status(201).json({ ok: true, attachment: saved.attachment });
    });
  });

  app.get('/api/attachments/:attachmentId', (req, res) => {
    const user = requireAnyAuth(req, res);
    if (!user) return;
    const found = messagingStore.getAttachmentFileForUser(req.params.attachmentId, user);
    if (!found.ok) {
      res.status(found.status).json({ message: found.message });
      return;
    }
    res.setHeader('Content-Type', found.meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${found.meta.filename.replace(/"/g, '')}"`
    );
    res.sendFile(found.filePath, { dotfiles: 'allow' });
  });

  app.get('/api/notifications', (req, res) => {
    const user = requireAnyAuth(req, res);
    if (!user) return;
    const recipientId = user.role === 'admin' ? 'admin' : user.id;
    res.json({
      ok: true,
      notifications: messagingStore.listNotifications(user.role, recipientId),
    });
  });

  app.post('/api/notifications/read', (req, res) => {
    const user = requireAnyAuth(req, res);
    if (!user) return;
    const recipientId = user.role === 'admin' ? 'admin' : user.id;
    messagingStore.markNotificationsRead(user.role, recipientId);
    res.json({ ok: true });
  });

  // ============================================================================
  // Admin Auth & Protected Inbox / Management Routes
  // ============================================================================
  app.get('/api/admin/status', (_req, res) => {
    res.json(authStore.getAdminStatus());
  });

  app.post('/api/admin/claim', (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'customer',
        'Customer accounts cannot claim administrator access.'
      )
    ) {
      return;
    }
    const { fullName, email, password } = req.body ?? {};
    const outcome = authStore.claimAdmin({ fullName, email, password });
    if (!outcome.ok) {
      res.status(outcome.status).json({
        code: 'ADMIN_CLAIM_FAILED',
        message: outcome.message,
        errors: outcome.errors,
      });
      return;
    }
    res.status(201).json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.post('/api/admin/login', (req, res) => {
    if (
      rejectActiveRole(
        req,
        res,
        'customer',
        'Customer accounts cannot sign in to the Admin portal.'
      )
    ) {
      return;
    }
    const rate = authRateLimiter.check(`admlogin:${getClientIp(req)}`);
    if (!rate.allowed) {
      res.status(429).json({ message: 'Too many login attempts. Please wait a minute.' });
      return;
    }
    const { email, password } = req.body ?? {};
    const outcome = authStore.loginAdmin({ email, password });
    if (!outcome.ok) {
      res.status(outcome.status).json({
        code: 'ADMIN_LOGIN_FAILED',
        message: outcome.message,
      });
      return;
    }
    res.json({ ok: true, user: outcome.user, token: outcome.token });
  });

  app.get('/api/admin/overview', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const sessionId = getSessionId(req);
    const snapshot = inventoryStore.getSnapshot(sessionId);
    const orders = inventoryStore.getAllOrders();
    const inquiries = readInquiries();
    const customers = authStore.listCustomersPublic();
    const conversations = messagingStore.listConversationsForAdmin();
    const notifications = messagingStore.listNotifications('admin', 'admin');
    const quickReplies = messagingStore.listQuickReplies();
    const emailOutbox = emailService.getAdminOutbox();
    const analytics = inventoryStore.getWooAnalyticsSummary(sessionId);
    res.json({
      ok: true,
      admin,
      services: snapshot.products,
      orders,
      analytics,
      inquiries,
      customers,
      conversations,
      unreadMessages: messagingStore.getAdminUnreadTotal(),
      notifications,
      quickReplies,
      onlineCustomerIds: realtimeHub.getOnlineCustomerIds(),
      emailOutbox,
      liveMailConfigured: emailService.isLiveMailConfigured(),
    });
  });

  app.patch('/api/admin/orders/:orderId', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const sessionId = getSessionId(req);
    const { status, note, deliverableUrl, deliverableLabel } = req.body ?? {};
    const validStatuses: WooOrderStatus[] = [
      'pending',
      'processing',
      'on-hold',
      'completed',
      'cancelled',
      'refunded',
    ];
    if (status !== undefined && !validStatuses.includes(status)) {
      res.status(400).json({ message: 'Invalid Yara order status.' });
      return;
    }

    const result = inventoryStore.updateOrderAdmin({
      orderId: req.params.orderId,
      status,
      note: typeof note === 'string' ? note : undefined,
      deliverableUrl: typeof deliverableUrl === 'string' ? deliverableUrl : undefined,
      deliverableLabel: typeof deliverableLabel === 'string' ? deliverableLabel : undefined,
      authorName: admin.fullName,
      sessionId,
    });

    if (!result.ok) {
      res.status(404).json({ message: result.message });
      return;
    }

    res.json({
      ok: true,
      order: result.order,
      snapshot: result.snapshot,
      analytics: inventoryStore.getWooAnalyticsSummary(sessionId),
    });
  });

  app.get('/api/admin/conversations', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const unreadOnly = req.query.unreadOnly === 'true';
    const productId = typeof req.query.productId === 'string' ? req.query.productId : '';
    res.json({
      ok: true,
      conversations: messagingStore.listConversationsForAdmin({
        search,
        status,
        unreadOnly,
        productId,
      }),
      unreadMessages: messagingStore.getAdminUnreadTotal(),
      onlineCustomerIds: realtimeHub.getOnlineCustomerIds(),
      notifications: messagingStore.listNotifications('admin', 'admin'),
    });
  });

  app.get('/api/admin/conversations/:conversationId', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const thread = messagingStore.getThreadForAdmin(req.params.conversationId);
    if (!thread) {
      res.status(404).json({ message: 'Conversation not found.' });
      return;
    }
    res.json({
      ok: true,
      thread,
      customerOnline: realtimeHub.isCustomerOnline(thread.conversation.customerId),
    });
  });

  app.post('/api/admin/conversations/:conversationId/messages', async (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const { text, attachmentIds, attachProductId, privateDownload } = req.body ?? {};
    const outcome = messagingStore.addMessage({
      conversationId: req.params.conversationId,
      senderRole: 'admin',
      senderName: admin.fullName,
      text: typeof text === 'string' ? text : '',
      attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : undefined,
      attachProductId:
        typeof attachProductId === 'string' && attachProductId.trim()
          ? attachProductId.trim()
          : undefined,
      privateDownload:
        privateDownload && typeof privateDownload === 'object' ? privateDownload : undefined,
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }

    await realtimeHub.handlePostMessageDispatch({
      conversation: outcome.conversation,
      message: outcome.message,
      isNewConversation: false,
      baseUrl: getBaseUrl(req),
    });

    res.status(201).json({
      ok: true,
      message: outcome.message,
      conversation: outcome.conversation,
      linkedProducts: outcome.linkedProducts,
    });
  });

  app.post('/api/admin/conversations/:conversationId/read', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const outcome = messagingStore.markConversationRead({
      conversationId: req.params.conversationId,
      readerRole: 'admin',
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: 'Conversation not found.' });
      return;
    }
    realtimeHub.broadcastReadReceipt(
      req.params.conversationId,
      'admin',
      outcome.readAt,
      outcome.conversation
    );
    res.json({ ok: true, readAt: outcome.readAt, conversation: outcome.conversation });
  });

  app.patch('/api/admin/conversations/:conversationId', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const { status, attachProductId } = req.body ?? {};
    const validStatuses: ConversationStatus[] = ['open', 'pending', 'resolved'];
    if (status !== undefined && !validStatuses.includes(status)) {
      res.status(400).json({ message: 'Invalid conversation status.' });
      return;
    }
    const outcome = messagingStore.updateConversationAdmin({
      conversationId: req.params.conversationId,
      status,
      attachProductId: typeof attachProductId === 'string' ? attachProductId : undefined,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }
    realtimeHub.broadcastConversationUpdate(outcome.conversation);
    res.json({
      ok: true,
      conversation: outcome.conversation,
      linkedProducts: outcome.linkedProducts,
    });
  });

  app.post('/api/admin/conversations/:conversationId/notes', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const outcome = messagingStore.addInternalNote({
      conversationId: req.params.conversationId,
      authorName: admin.fullName,
      text: String(req.body?.text ?? ''),
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ message: outcome.message });
      return;
    }
    res.status(201).json({ ok: true, note: outcome.note });
  });

  app.get('/api/admin/quick-replies', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    res.json({ ok: true, quickReplies: messagingStore.listQuickReplies() });
  });

  app.post('/api/admin/quick-replies', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const outcome = messagingStore.addQuickReply(req.body ?? {});
    if (!outcome.ok) {
      res.status(400).json({ message: outcome.message });
      return;
    }
    res.status(201).json({ ok: true, template: outcome.template });
  });

  app.delete('/api/admin/quick-replies/:id', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const deleted = messagingStore.deleteQuickReply(req.params.id);
    if (!deleted) {
      res.status(404).json({ message: 'Quick reply template not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/emails', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    res.json({
      ok: true,
      liveMailConfigured: emailService.isLiveMailConfigured(),
      emails: emailService.getAdminOutbox(),
    });
  });

  app.post('/api/admin/services', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const sessionId = getSessionId(req);
    const body = req.body ?? {};
    const errors = validateNewServiceInput(body);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        code: 'SERVICE_VALIDATION_FAILED',
        message: 'Please review the highlighted service listing fields.',
        errors,
      });
      return;
    }

    const sku = String(body.sku).trim().toUpperCase();
    const id = `${sku.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`;
    const slots = Number(body.slots);
    const priceCents = Math.round(Number(body.priceEtb) * 100);
    const leadTime =
      typeof body.leadTime === 'string' && body.leadTime.trim()
        ? body.leadTime.trim()
        : '7–14 days delivery';
    const edition =
      typeof body.edition === 'string' && body.edition.trim()
        ? body.edition.trim()
        : 'Listed Offer';

    const entry: ProductCatalogEntry = {
      id,
      sku,
      name: String(body.name).trim(),
      category: body.category as ProductCategory,
      edition,
      priceCents,
      initialStock: slots,
      totalStock: slots,
      imageUrl: null,
      tagline: String(body.tagline).trim(),
      description: String(body.description).trim(),
      leadTime,
      specs: [
        { label: 'Category', value: String(body.category) },
        { label: 'Turnaround', value: leadTime },
        { label: 'Pricing', value: `ETB ${Number(body.priceEtb).toLocaleString('en-US')}` },
        { label: 'Managed By', value: admin.fullName },
      ],
    };

    const result = inventoryStore.addServiceListing(entry, sessionId);
    if (!result.ok) {
      res.status(409).json({ code: 'DUPLICATE_SKU', message: result.message });
      return;
    }
    res.status(201).json(result);
  });

  app.patch('/api/admin/services/:productId', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const sessionId = getSessionId(req);
    const { productId } = req.params;
    const { priceEtb, regularPriceEtb, totalStock, name, tagline, leadTime } = req.body ?? {};
    const patch: {
      priceCents?: number;
      regularPriceCents?: number;
      totalStock?: number;
      name?: string;
      tagline?: string;
      leadTime?: string;
    } = {};
    if (priceEtb !== undefined) {
      const numeric = Number(priceEtb);
      if (!Number.isFinite(numeric) || numeric < 500 || numeric > 5000000) {
        res.status(400).json({ message: 'Price must be between ETB 500 and ETB 5,000,000.' });
        return;
      }
      patch.priceCents = Math.round(numeric * 100);
    }
    if (regularPriceEtb !== undefined && regularPriceEtb !== '') {
      const numericReg = Number(regularPriceEtb);
      if (Number.isFinite(numericReg) && numericReg >= 500) {
        patch.regularPriceCents = Math.round(numericReg * 100);
      }
    }
    if (totalStock !== undefined) {
      const slots = Number(totalStock);
      if (!Number.isInteger(slots) || slots < 0 || slots > 99) {
        res.status(400).json({ message: 'Slots must be an integer between 0 and 99.' });
        return;
      }
      patch.totalStock = slots;
    }
    if (typeof name === 'string' && name.trim().length >= 3) {
      patch.name = name.trim();
    }
    if (typeof tagline === 'string' && tagline.trim().length >= 6) {
      patch.tagline = tagline.trim();
    }
    if (typeof leadTime === 'string' && leadTime.trim()) {
      patch.leadTime = leadTime.trim();
    }

    const result = inventoryStore.updateServiceListing(productId, patch, sessionId);
    if (!result.ok) {
      res.status(404).json({ message: result.message });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/restock', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const sessionId = getSessionId(req);
    const outcome = inventoryStore.restockAll(sessionId);
    res.json({ ok: true, ...outcome });
  });

  app.post('/api/inventory/restock', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const sessionId = getSessionId(req);
    const outcome = inventoryStore.restockAll(sessionId);
    res.json({ ok: true, ...outcome });
  });

  app.patch('/api/admin/inquiries/:inquiryId', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const { inquiryId } = req.params;
    const { status } = req.body ?? {};
    const allowed: ContactInquiryStatus[] = ['new', 'reviewed', 'approved'];
    if (!allowed.includes(status)) {
      res.status(400).json({ message: 'Invalid inquiry status.' });
      return;
    }
    const list = readInquiries();
    const idx = list.findIndex((i) => i.inquiryId === inquiryId);
    if (idx === -1) {
      res.status(404).json({ message: 'Inquiry not found.' });
      return;
    }
    list[idx] = { ...list[idx], status };
    writeInquiries(list);
    res.json({ ok: true, inquiry: list[idx] });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Yara Technologies server + Socket.IO running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
