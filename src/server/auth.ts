import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isValidPhoneFormat,
  normalizePhoneForOtp,
  validateAdminClaimInput,
  validateCustomerSignupInput,
  validateGuestChatInput,
  validateLoginInput,
  validateMagicLinkInput,
  validatePasswordResetConfirmInput,
  type PublicUser,
  type VerificationMethod,
} from '../lib/auth';
import { emailService } from './email';

interface StoredCustomer {
  id: string;
  role: 'customer';
  fullName: string;
  email: string;
  phone?: string;
  company?: string;
  isGuest?: boolean;
  emailVerified?: boolean;
  verificationMethod?: VerificationMethod;
  verificationTokenHash?: string;
  verificationExpiresAt?: number;
  verificationOtpHash?: string;
  verificationOtpChannel?: 'sms' | 'whatsapp';
  verificationOtpExpiresAt?: number;
  verificationOtpAttempts?: number;
  magicTokenHash?: string;
  magicExpiresAt?: number;
  resetTokenHash?: string;
  resetExpiresAt?: number;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

interface StoredAdmin {
  id: string;
  role: 'admin';
  fullName: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

interface AuthStoreState {
  customers: StoredCustomer[];
  claimedAdmin: StoredAdmin | null;
}

interface SignedTokenPayload {
  sub: string;
  role: 'customer' | 'admin';
  email: string;
  fullName: string;
  exp: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const USERS_FILE = path.resolve(DATA_DIR, 'users.json');
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SESSION_SECRET;
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  if (!saltHex || !expectedHashHex) return false;
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyConstantTimeString(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function normalizeVerificationMethod(raw?: unknown): VerificationMethod {
  if (raw === 'sms' || raw === 'whatsapp') return raw;
  return 'email';
}

function clearPendingVerifications(customer: StoredCustomer): void {
  customer.verificationTokenHash = undefined;
  customer.verificationExpiresAt = undefined;
  customer.verificationOtpHash = undefined;
  customer.verificationOtpChannel = undefined;
  customer.verificationOtpExpiresAt = undefined;
  customer.verificationOtpAttempts = undefined;
}

function toPublicCustomer(customer: StoredCustomer): PublicUser {
  return {
    id: customer.id,
    role: 'customer',
    fullName: customer.fullName,
    email: customer.email,
    phone: customer.phone,
    company: customer.company,
    isGuest: Boolean(customer.isGuest),
    emailVerified: Boolean(customer.emailVerified),
    verificationMethod: customer.verificationMethod ?? 'email',
    createdAt: customer.createdAt,
  };
}

class AuthStore {
  private state: AuthStoreState;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): AuthStoreState {
    try {
      if (USERS_FILE.startsWith(DATA_DIR + path.sep) && fs.existsSync(USERS_FILE)) {
        const raw = fs.readFileSync(USERS_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as AuthStoreState;
        if (parsed && Array.isArray(parsed.customers)) {
          return {
            customers: parsed.customers,
            claimedAdmin: parsed.claimedAdmin ?? null,
          };
        }
      }
    } catch {
      // Fall back to empty auth store
    }
    return { customers: [], claimedAdmin: null };
  }

  private persistState(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = path.resolve(DATA_DIR, `users.${process.pid}.tmp`);
      if (!tmpPath.startsWith(DATA_DIR + path.sep) || !USERS_FILE.startsWith(DATA_DIR + path.sep)) {
        return;
      }
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmpPath, USERS_FILE);
    } catch {
      // Non-fatal persistence safeguard
    }
  }

  public signToken(user: PublicUser, ttlMs: number = 12 * 60 * 60 * 1000): string {
    const payload: SignedTokenPayload = {
      sub: user.id,
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      exp: Date.now() + ttlMs,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  public verifyBearerToken(authHeader?: string): PublicUser | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf-8');
    const b = Buffer.from(expectedSig, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf-8')
      ) as SignedTokenPayload;
      if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
        return null;
      }
      if (parsed.role === 'customer') {
        const customer = this.state.customers.find(
          (c) => c.id === parsed.sub && c.email === parsed.email
        );
        return customer ? toPublicCustomer(customer) : null;
      }
      if (parsed.role === 'admin') {
        return {
          id: parsed.sub,
          role: 'admin',
          fullName: parsed.fullName,
          email: parsed.email,
          emailVerified: true,
          createdAt: this.state.claimedAdmin?.createdAt ?? Date.now(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  public isReservedAdminEmail(emailInput: string): boolean {
    const normalized = emailInput.trim().toLowerCase();
    if (!normalized) return false;
    const configuredNotify = process.env.ADMIN_NOTIFY_EMAIL?.trim().toLowerCase();
    if (normalized === 'abdulazizalemu0@gmail.com') {
      return true;
    }
    if (configuredNotify && normalized === configuredNotify) {
      return true;
    }
    if (this.state.claimedAdmin && this.state.claimedAdmin.email === normalized) {
      return true;
    }
    return false;
  }

  public getCustomerById(customerId: string): PublicUser | null {
    const c = this.state.customers.find((u) => u.id === customerId);
    return c ? toPublicCustomer(c) : null;
  }

  public async signupCustomer(
    input: {
      fullName?: string;
      email?: string;
      phone?: string;
      company?: string;
      password?: string;
      confirmPassword?: string;
      verificationMethod?: VerificationMethod;
    },
    baseUrl: string
  ): Promise<
    | {
        ok: true;
        user: PublicUser;
        verificationRequired: true;
        verificationMethod: VerificationMethod;
        channelConfigured: boolean;
        liveMailConfigured: boolean;
      }
    | { ok: false; status: number; message: string; errors?: Record<string, string> }
  > {
    const method = normalizeVerificationMethod(input.verificationMethod);
    const errors = validateCustomerSignupInput({ ...input, verificationMethod: method });
    if (Object.keys(errors).length > 0) {
      return {
        ok: false,
        status: 400,
        message: 'Please review the highlighted signup fields.',
        errors,
      };
    }

    const email = input.email!.trim().toLowerCase();
    if (this.isReservedAdminEmail(email)) {
      return {
        ok: false,
        status: 403,
        message: 'Administrator accounts cannot sign up as a customer.',
        errors: { email: 'Reserved administrator email cannot register as a customer.' },
      };
    }

    const existing = this.state.customers.find((c) => c.email === email);
    if (existing && !existing.isGuest) {
      return {
        ok: false,
        status: 409,
        message: 'An account with this email already exists. Please sign in instead.',
        errors: { email: 'Email is already registered.' },
      };
    }

    const normalizedPhone = input.phone?.trim() ? normalizePhoneForOtp(input.phone) : undefined;
    const salt = crypto.randomBytes(16).toString('hex');
    const rawVerifyToken = method === 'email' ? crypto.randomBytes(24).toString('hex') : null;
    const rawOtpCode = method !== 'email' ? generateSixDigitOtp() : null;

    let customer: StoredCustomer;
    if (existing && existing.isGuest) {
      // Upgrade guest customer record smoothly while keeping their conversation history intact
      existing.fullName = input.fullName!.trim();
      existing.phone = normalizedPhone || existing.phone;
      existing.company = input.company?.trim() || existing.company;
      existing.isGuest = false;
      existing.emailVerified = false;
      existing.verificationMethod = method;
      clearPendingVerifications(existing);
      if (rawVerifyToken) {
        existing.verificationTokenHash = hashToken(rawVerifyToken);
        existing.verificationExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
      }
      if (rawOtpCode && (method === 'sms' || method === 'whatsapp')) {
        existing.verificationOtpHash = hashToken(rawOtpCode);
        existing.verificationOtpChannel = method;
        existing.verificationOtpExpiresAt = Date.now() + OTP_TTL_MS;
        existing.verificationOtpAttempts = 0;
      }
      existing.passwordSalt = salt;
      existing.passwordHash = hashPassword(input.password!, salt);
      customer = existing;
    } else {
      customer = {
        id: `cus_${crypto.randomBytes(8).toString('hex')}`,
        role: 'customer',
        fullName: input.fullName!.trim(),
        email,
        phone: normalizedPhone,
        company: input.company?.trim() || undefined,
        isGuest: false,
        emailVerified: false,
        verificationMethod: method,
        verificationTokenHash: rawVerifyToken ? hashToken(rawVerifyToken) : undefined,
        verificationExpiresAt: rawVerifyToken ? Date.now() + 24 * 60 * 60 * 1000 : undefined,
        verificationOtpHash: rawOtpCode ? hashToken(rawOtpCode) : undefined,
        verificationOtpChannel:
          rawOtpCode && (method === 'sms' || method === 'whatsapp') ? method : undefined,
        verificationOtpExpiresAt: rawOtpCode ? Date.now() + OTP_TTL_MS : undefined,
        verificationOtpAttempts: rawOtpCode ? 0 : undefined,
        passwordSalt: salt,
        passwordHash: hashPassword(input.password!, salt),
        createdAt: Date.now(),
      };
      this.state.customers.unshift(customer);
    }

    this.persistState();

    if (method === 'email' && rawVerifyToken) {
      await emailService.sendEmailVerification({
        to: customer.email,
        fullName: customer.fullName,
        verifyUrl: `${baseUrl}/account?verify=${encodeURIComponent(rawVerifyToken)}`,
      });
    } else if ((method === 'sms' || method === 'whatsapp') && rawOtpCode && customer.phone) {
      await emailService.sendOtpVerification({
        channel: method,
        toPhone: customer.phone,
        customerEmail: customer.email,
        fullName: customer.fullName,
        code: rawOtpCode,
      });
    }

    const publicUser = toPublicCustomer(customer);
    return {
      ok: true,
      user: publicUser,
      verificationRequired: true,
      verificationMethod: method,
      channelConfigured: emailService.isChannelConfigured(method),
      liveMailConfigured: emailService.isLiveMailConfigured(),
    };
  }

  public startGuestSession(input: {
    fullName?: string;
    email?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string; errors?: Record<string, string> } {
    const errors = validateGuestChatInput(input);
    if (Object.keys(errors).length > 0) {
      return {
        ok: false,
        status: 400,
        message: 'Please provide your name and email to start a guest chat.',
        errors,
      };
    }

    const email = input.email!.trim().toLowerCase();
    if (this.isReservedAdminEmail(email)) {
      return {
        ok: false,
        status: 403,
        message: 'Administrator accounts cannot start a customer guest chat.',
        errors: { email: 'Reserved administrator email cannot message as a customer.' },
      };
    }

    const existing = this.state.customers.find((c) => c.email === email);
    if (existing && !existing.isGuest) {
      return {
        ok: false,
        status: 409,
        message:
          'This email belongs to a registered customer account. Please sign in or request a magic link to protect your conversation history.',
        errors: { email: 'Registered account exists — sign in or use magic link.' },
      };
    }

    let guest: StoredCustomer;
    if (existing && existing.isGuest) {
      existing.fullName = input.fullName!.trim();
      guest = existing;
    } else {
      guest = {
        id: `cus_g_${crypto.randomBytes(8).toString('hex')}`,
        role: 'customer',
        fullName: input.fullName!.trim(),
        email,
        isGuest: true,
        emailVerified: false,
        passwordSalt: '',
        passwordHash: '',
        createdAt: Date.now(),
      };
      this.state.customers.unshift(guest);
    }

    this.persistState();
    const publicUser = toPublicCustomer(guest);
    return {
      ok: true,
      user: publicUser,
      token: this.signToken(publicUser, 24 * 60 * 60 * 1000),
    };
  }

  public loginCustomer(input: {
    email?: string;
    password?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | {
        ok: false;
        status: number;
        code?: 'EMAIL_NOT_VERIFIED';
        message: string;
        errors?: Record<string, string>;
        verificationMethod?: VerificationMethod;
        phone?: string;
      } {
    const errors = validateLoginInput(input);
    if (Object.keys(errors).length > 0) {
      return {
        ok: false,
        status: 400,
        message: 'Please enter a valid email and password.',
        errors,
      };
    }

    const email = input.email!.trim().toLowerCase();
    if (this.isReservedAdminEmail(email)) {
      return {
        ok: false,
        status: 403,
        message: 'Administrator accounts must sign in through the Admin portal, not as a customer.',
      };
    }

    const customer = this.state.customers.find((c) => c.email === email);
    if (!customer) {
      return { ok: false, status: 401, message: 'Invalid email or password.' };
    }
    if (customer.isGuest && !customer.passwordHash) {
      return {
        ok: false,
        status: 401,
        message: 'This email started a guest chat. Sign up with a password or use an email magic link.',
      };
    }
    if (!verifyPassword(input.password!, customer.passwordSalt, customer.passwordHash)) {
      return {
        ok: false,
        status: 401,
        message: 'Invalid email or password.',
      };
    }

    if (!customer.isGuest && !customer.emailVerified) {
      const preferredMethod = customer.verificationMethod ?? 'email';
      const channelHint =
        preferredMethod === 'whatsapp'
          ? 'Enter the 6-digit code sent via WhatsApp or choose another verification method below.'
          : preferredMethod === 'sms'
            ? 'Enter the 6-digit code sent via SMS or choose another verification method below.'
            : 'Check your inbox for the verification link or verify via SMS/WhatsApp below.';
      return {
        ok: false,
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message: `Please verify your account before signing in. ${channelHint}`,
        verificationMethod: preferredMethod,
        phone: customer.phone,
      };
    }

    const publicUser = toPublicCustomer(customer);
    return {
      ok: true,
      user: publicUser,
      token: this.signToken(publicUser),
    };
  }

  public loginUnified(input: {
    email?: string;
    password?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | {
        ok: false;
        status: number;
        code?: 'EMAIL_NOT_VERIFIED';
        message: string;
        errors?: Record<string, string>;
        needsAdminClaim?: boolean;
        verificationMethod?: VerificationMethod;
        phone?: string;
      } {
    const errors = validateLoginInput(input);
    if (Object.keys(errors).length > 0) {
      return {
        ok: false,
        status: 400,
        message: 'Please enter a valid email and password.',
        errors,
      };
    }

    const email = input.email!.trim().toLowerCase();
    if (this.isReservedAdminEmail(email)) {
      const status = this.getAdminStatus();
      if (!status.envConfigured && !status.adminClaimed) {
        return {
          ok: false,
          status: 403,
          needsAdminClaim: true,
          message: 'Admin account has not been set up yet. Complete first-run admin setup below.',
        };
      }
      return this.loginAdmin({ email, password: input.password });
    }

    return this.loginCustomer({ email, password: input.password });
  }

  public async requestMagicLink(
    emailInput: string | undefined,
    baseUrl: string
  ): Promise<
    | { ok: true; message: string }
    | { ok: false; status: number; message: string; errors?: Record<string, string> }
  > {
    const errors = validateMagicLinkInput({ email: emailInput });
    if (Object.keys(errors).length > 0) {
      return { ok: false, status: 400, message: 'Enter a valid email address.', errors };
    }
    const email = emailInput!.trim().toLowerCase();
    if (this.isReservedAdminEmail(email)) {
      return {
        ok: false,
        status: 403,
        message: 'Administrator accounts cannot use customer magic-link sign-in.',
        errors: { email: 'Reserved administrator email cannot sign in as a customer.' },
      };
    }

    let customer = this.state.customers.find((c) => c.email === email);
    if (!customer) {
      const localName = email.split('@')[0].replace(/[._-]+/g, ' ').trim() || 'Customer';
      customer = {
        id: `cus_${crypto.randomBytes(8).toString('hex')}`,
        role: 'customer',
        fullName: localName.slice(0, 60),
        email,
        isGuest: false,
        emailVerified: false,
        passwordSalt: '',
        passwordHash: '',
        createdAt: Date.now(),
      };
      this.state.customers.unshift(customer);
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    customer.magicTokenHash = hashToken(rawToken);
    customer.magicExpiresAt = Date.now() + 15 * 60 * 1000;
    this.persistState();

    await emailService.sendMagicLink({
      to: customer.email,
      fullName: customer.fullName,
      magicUrl: `${baseUrl}/account?magic=${encodeURIComponent(rawToken)}`,
    });

    return {
      ok: true,
      message: 'If this email is valid, a sign-in magic link has been dispatched.',
    };
  }

  public redeemMagicLink(rawToken: string):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string } {
    const clean = rawToken.trim();
    if (!clean) {
      return { ok: false, status: 400, message: 'Magic link token is missing.' };
    }
    const digest = hashToken(clean);
    const now = Date.now();
    const customer = this.state.customers.find(
      (c) =>
        c.magicTokenHash &&
        c.magicExpiresAt &&
        c.magicExpiresAt > now &&
        verifyConstantTimeString(digest, c.magicTokenHash)
    );
    if (!customer) {
      return { ok: false, status: 401, message: 'This magic link is invalid or has expired.' };
    }
    if (this.isReservedAdminEmail(customer.email)) {
      return { ok: false, status: 403, message: 'Administrator accounts cannot sign in as a customer.' };
    }
    customer.magicTokenHash = undefined;
    customer.magicExpiresAt = undefined;
    customer.isGuest = false;
    customer.emailVerified = true;
    clearPendingVerifications(customer);
    this.persistState();

    const publicUser = toPublicCustomer(customer);
    return { ok: true, user: publicUser, token: this.signToken(publicUser) };
  }

  public async requestEmailVerification(
    customerId: string,
    baseUrl: string
  ): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
    const customer = this.state.customers.find((c) => c.id === customerId);
    if (!customer) {
      return { ok: false, message: 'Customer account not found.' };
    }
    if (customer.emailVerified) {
      return { ok: true, message: 'Your account is already verified.' };
    }
    const rawToken = crypto.randomBytes(24).toString('hex');
    customer.verificationMethod = 'email';
    customer.verificationTokenHash = hashToken(rawToken);
    customer.verificationExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
    this.persistState();

    await emailService.sendEmailVerification({
      to: customer.email,
      fullName: customer.fullName,
      verifyUrl: `${baseUrl}/account?verify=${encodeURIComponent(rawToken)}`,
    });

    return { ok: true, message: 'Verification email dispatched.' };
  }

  public async requestVerificationCode(input: {
    email?: string;
    method?: VerificationMethod;
    phone?: string;
    baseUrl: string;
  }): Promise<
    | { ok: true; message: string; method: VerificationMethod; channelConfigured: boolean }
    | { ok: false; status: number; message: string; errors?: Record<string, string> }
  > {
    const errors = validateMagicLinkInput({ email: input.email });
    if (Object.keys(errors).length > 0) {
      return { ok: false, status: 400, message: 'Enter a valid email address.', errors };
    }

    const method = normalizeVerificationMethod(input.method);
    const providedPhoneRaw = input.phone?.trim() ?? '';
    if (method !== 'email' && providedPhoneRaw && !isValidPhoneFormat(providedPhoneRaw)) {
      return {
        ok: false,
        status: 400,
        message: 'Enter a valid phone number with country code (e.g. +251902452700).',
        errors: { phone: 'Enter a valid phone number with country code (e.g. +251902452700).' },
      };
    }

    const email = input.email!.trim().toLowerCase();
    const customer = this.state.customers.find((c) => c.email === email && !c.isGuest);

    if (customer && !customer.emailVerified && !this.isReservedAdminEmail(email)) {
      customer.verificationMethod = method;
      if (method === 'email') {
        const rawToken = crypto.randomBytes(24).toString('hex');
        customer.verificationTokenHash = hashToken(rawToken);
        customer.verificationExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
        this.persistState();

        await emailService.sendEmailVerification({
          to: customer.email,
          fullName: customer.fullName,
          verifyUrl: `${input.baseUrl}/account?verify=${encodeURIComponent(rawToken)}`,
        });
      } else {
        const targetPhone = providedPhoneRaw
          ? normalizePhoneForOtp(providedPhoneRaw)
          : customer.phone
            ? normalizePhoneForOtp(customer.phone)
            : '';
        if (targetPhone && isValidPhoneFormat(targetPhone)) {
          customer.phone = targetPhone;
          const rawOtp = generateSixDigitOtp();
          customer.verificationOtpHash = hashToken(rawOtp);
          customer.verificationOtpChannel = method;
          customer.verificationOtpExpiresAt = Date.now() + OTP_TTL_MS;
          customer.verificationOtpAttempts = 0;
          this.persistState();

          await emailService.sendOtpVerification({
            channel: method,
            toPhone: targetPhone,
            customerEmail: customer.email,
            fullName: customer.fullName,
            code: rawOtp,
          });
        }
      }
    }

    const genericLabel =
      method === 'whatsapp'
        ? 'WhatsApp verification code'
        : method === 'sms'
          ? 'SMS verification code'
          : 'verification link';

    return {
      ok: true,
      method,
      channelConfigured: emailService.isChannelConfigured(method),
      message: `If an unverified account matches that email, a new ${genericLabel} has been sent.`,
    };
  }

  public async requestEmailVerificationByEmail(
    emailInput: string | undefined,
    baseUrl: string
  ): Promise<
    | { ok: true; message: string }
    | { ok: false; status: number; message: string; errors?: Record<string, string> }
  > {
    const result = await this.requestVerificationCode({
      email: emailInput,
      method: 'email',
      baseUrl,
    });
    if (!result.ok) return result;
    return { ok: true, message: result.message };
  }

  public verifyEmailToken(rawToken: string):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string } {
    const clean = rawToken.trim();
    if (!clean) {
      return { ok: false, status: 400, message: 'Verification token is missing.' };
    }
    const digest = hashToken(clean);
    const now = Date.now();
    const customer = this.state.customers.find(
      (c) =>
        c.verificationTokenHash &&
        c.verificationExpiresAt &&
        c.verificationExpiresAt > now &&
        verifyConstantTimeString(digest, c.verificationTokenHash)
    );
    if (!customer) {
      return { ok: false, status: 400, message: 'Verification link is invalid or expired.' };
    }
    customer.emailVerified = true;
    clearPendingVerifications(customer);
    this.persistState();
    const publicUser = toPublicCustomer(customer);
    return { ok: true, user: publicUser, token: this.signToken(publicUser) };
  }

  public verifyOtpCode(input: {
    email?: string;
    code?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string } {
    const emailErrors = validateMagicLinkInput({ email: input.email });
    if (Object.keys(emailErrors).length > 0) {
      return { ok: false, status: 400, message: 'Enter a valid email address.' };
    }
    const cleanCode = (input.code ?? '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      return { ok: false, status: 400, message: 'Enter the 6-digit verification code.' };
    }

    const email = input.email!.trim().toLowerCase();
    const customer = this.state.customers.find(
      (c) => c.email === email && !c.isGuest && !c.emailVerified
    );
    if (!customer || !customer.verificationOtpHash) {
      return { ok: false, status: 400, message: 'Invalid or expired verification code.' };
    }

    if (!customer.verificationOtpExpiresAt || customer.verificationOtpExpiresAt <= Date.now()) {
      customer.verificationOtpHash = undefined;
      customer.verificationOtpChannel = undefined;
      customer.verificationOtpExpiresAt = undefined;
      customer.verificationOtpAttempts = undefined;
      this.persistState();
      return {
        ok: false,
        status: 400,
        message: 'Verification code expired. Please request a new code.',
      };
    }

    const attempts = customer.verificationOtpAttempts ?? 0;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      customer.verificationOtpHash = undefined;
      customer.verificationOtpChannel = undefined;
      customer.verificationOtpExpiresAt = undefined;
      customer.verificationOtpAttempts = undefined;
      this.persistState();
      return {
        ok: false,
        status: 429,
        message: 'Too many failed attempts. Please request a new verification code.',
      };
    }

    const digest = hashToken(cleanCode);
    if (!verifyConstantTimeString(digest, customer.verificationOtpHash)) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        customer.verificationOtpHash = undefined;
        customer.verificationOtpChannel = undefined;
        customer.verificationOtpExpiresAt = undefined;
        customer.verificationOtpAttempts = undefined;
        this.persistState();
        return {
          ok: false,
          status: 429,
          message: 'Too many failed attempts. Please request a new verification code.',
        };
      }
      customer.verificationOtpAttempts = nextAttempts;
      this.persistState();
      return { ok: false, status: 400, message: 'Invalid verification code.' };
    }

    customer.emailVerified = true;
    clearPendingVerifications(customer);
    this.persistState();
    const publicUser = toPublicCustomer(customer);
    return { ok: true, user: publicUser, token: this.signToken(publicUser) };
  }

  public verifyAuthenticatedCustomerInPreview(customerId: string): PublicUser | null {
    if (emailService.isLiveMailConfigured()) return null;
    const customer = this.state.customers.find((c) => c.id === customerId);
    if (!customer || customer.isGuest) return null;
    customer.emailVerified = true;
    clearPendingVerifications(customer);
    this.persistState();
    return toPublicCustomer(customer);
  }

  public async requestPasswordReset(
    emailInput: string | undefined,
    baseUrl: string
  ): Promise<
    | { ok: true; message: string }
    | { ok: false; status: number; message: string; errors?: Record<string, string> }
  > {
    const errors = validateMagicLinkInput({ email: emailInput });
    if (Object.keys(errors).length > 0) {
      return { ok: false, status: 400, message: 'Enter a valid email address.', errors };
    }
    const email = emailInput!.trim().toLowerCase();
    if (this.isReservedAdminEmail(email)) {
      return {
        ok: true,
        message: 'If an account matches that email, a password reset link has been sent.',
      };
    }
    const customer = this.state.customers.find((c) => c.email === email);
    if (customer) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      customer.resetTokenHash = hashToken(rawToken);
      customer.resetExpiresAt = Date.now() + 30 * 60 * 1000;
      this.persistState();
      await emailService.sendPasswordReset({
        to: customer.email,
        fullName: customer.fullName,
        resetUrl: `${baseUrl}/account?reset=${encodeURIComponent(rawToken)}`,
      });
    }
    return {
      ok: true,
      message: 'If an account matches that email, a password reset link has been sent.',
    };
  }

  public confirmPasswordReset(input: {
    token?: string;
    newPassword?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string; errors?: Record<string, string> } {
    const errors = validatePasswordResetConfirmInput(input);
    if (Object.keys(errors).length > 0) {
      return { ok: false, status: 400, message: 'Please review the reset fields.', errors };
    }
    const digest = hashToken(input.token!.trim());
    const now = Date.now();
    const customer = this.state.customers.find(
      (c) =>
        c.resetTokenHash &&
        c.resetExpiresAt &&
        c.resetExpiresAt > now &&
        verifyConstantTimeString(digest, c.resetTokenHash)
    );
    if (!customer) {
      return { ok: false, status: 400, message: 'Password reset link is invalid or expired.' };
    }
    const salt = crypto.randomBytes(16).toString('hex');
    customer.passwordSalt = salt;
    customer.passwordHash = hashPassword(input.newPassword!, salt);
    customer.resetTokenHash = undefined;
    customer.resetExpiresAt = undefined;
    customer.isGuest = false;
    customer.emailVerified = true;
    clearPendingVerifications(customer);
    this.persistState();

    const publicUser = toPublicCustomer(customer);
    return { ok: true, user: publicUser, token: this.signToken(publicUser) };
  }

  public getAdminStatus(): { envConfigured: boolean; adminClaimed: boolean } {
    return {
      envConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      adminClaimed: Boolean(this.state.claimedAdmin),
    };
  }

  public claimAdmin(input: {
    fullName?: string;
    email?: string;
    password?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string; errors?: Record<string, string> } {
    if (process.env.ADMIN_PASSCODE?.trim() || this.state.claimedAdmin) {
      return {
        ok: false,
        status: 403,
        message: 'Admin access is already configured. Please sign in with the admin passcode.',
      };
    }

    const errors = validateAdminClaimInput(input);
    if (Object.keys(errors).length > 0) {
      return {
        ok: false,
        status: 400,
        message: 'Please review the admin setup fields.',
        errors,
      };
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const admin: StoredAdmin = {
      id: `adm_${crypto.randomBytes(6).toString('hex')}`,
      role: 'admin',
      fullName: input.fullName!.trim(),
      email: input.email!.trim().toLowerCase(),
      passwordSalt: salt,
      passwordHash: hashPassword(input.password!, salt),
      createdAt: Date.now(),
    };

    this.state.claimedAdmin = admin;
    this.persistState();

    const publicAdmin: PublicUser = {
      id: admin.id,
      role: 'admin',
      fullName: admin.fullName,
      email: admin.email,
      emailVerified: true,
      createdAt: admin.createdAt,
    };

    return {
      ok: true,
      user: publicAdmin,
      token: this.signToken(publicAdmin),
    };
  }

  public loginAdmin(input: {
    password?: string;
    email?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; message: string } {
    const candidate = input.password ?? '';
    if (!candidate) {
      return { ok: false, status: 400, message: 'Please enter the admin passcode.' };
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!verifyConstantTimeString(candidate, envPasscode)) {
        return { ok: false, status: 401, message: 'Invalid admin passcode.' };
      }
      const user: PublicUser = {
        id: 'adm_env',
        role: 'admin',
        fullName: 'Abdulaziz Alemu (Admin)',
        email: 'abdulazizalemu0@gmail.com',
        emailVerified: true,
        createdAt: Date.now(),
      };
      return { ok: true, user, token: this.signToken(user) };
    }

    if (!this.state.claimedAdmin) {
      return {
        ok: false,
        status: 403,
        message: 'Admin account has not been claimed yet. Complete first-run setup below.',
      };
    }

    const emailFilter = input.email?.trim().toLowerCase();
    if (emailFilter && emailFilter !== this.state.claimedAdmin.email) {
      return { ok: false, status: 401, message: 'Invalid admin credentials.' };
    }

    const valid = verifyPassword(
      candidate,
      this.state.claimedAdmin.passwordSalt,
      this.state.claimedAdmin.passwordHash
    );
    if (!valid) {
      return { ok: false, status: 401, message: 'Invalid admin credentials.' };
    }

    const user: PublicUser = {
      id: this.state.claimedAdmin.id,
      role: 'admin',
      fullName: this.state.claimedAdmin.fullName,
      email: this.state.claimedAdmin.email,
      emailVerified: true,
      createdAt: this.state.claimedAdmin.createdAt,
    };
    return { ok: true, user, token: this.signToken(user) };
  }

  public listCustomersPublic(): PublicUser[] {
    return this.state.customers.map(toPublicCustomer);
  }
}

export const authStore = new AuthStore();
