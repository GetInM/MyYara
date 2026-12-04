import type { ProductCategory } from './types';

export type UserRole = 'customer' | 'admin';

export interface PublicUser {
  id: string;
  role: UserRole;
  fullName: string;
  email: string;
  phone?: string;
  company?: string;
  isGuest?: boolean;
  emailVerified?: boolean;
  createdAt: number;
}

export interface CustomerSignupInput {
  fullName: string;
  email: string;
  phone?: string;
  company?: string;
  password: string;
}

export interface GuestChatInput {
  fullName: string;
  email: string;
}

export interface NewServiceInput {
  name: string;
  category: ProductCategory;
  sku: string;
  edition: string;
  priceEtb: number;
  slots: number;
  tagline: string;
  description: string;
  leadTime: string;
}

const VALID_CATEGORIES: ReadonlySet<string> = new Set<ProductCategory>([
  'Software & Web Apps',
  'Browser Extensions & Plugins',
  'APIs, Cloud & Integrations',
  'AI Systems & Automations',
  'UI/UX & Productivity Systems',
  'Maintenance & Retainers',
]);

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
}

export function validateCustomerSignupInput(
  input: Partial<CustomerSignupInput>
): Record<string, string> {
  const errors: Record<string, string> = {};

  const fullName = (input.fullName ?? '').trim();
  if (fullName.length < 2 || fullName.length > 80) {
    errors.fullName = 'Please enter your full name (2–80 characters).';
  }

  const email = (input.email ?? '').trim().toLowerCase();
  if (!isValidEmailFormat(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  const phone = (input.phone ?? '').trim();
  if (phone && !/^[+\d\s()-]{7,20}$/.test(phone)) {
    errors.phone = 'Enter a valid phone number (e.g. +251902452700).';
  }

  const company = (input.company ?? '').trim();
  if (company.length > 80) {
    errors.company = 'Company name must be 80 characters or fewer.';
  }

  const password = input.password ?? '';
  if (password.length < 8 || password.length > 128) {
    errors.password = 'Password must be between 8 and 128 characters.';
  }

  return errors;
}

export function validateGuestChatInput(
  input: Partial<GuestChatInput>
): Record<string, string> {
  const errors: Record<string, string> = {};

  const fullName = (input.fullName ?? '').trim();
  if (fullName.length < 2 || fullName.length > 80) {
    errors.fullName = 'Please enter your name (2–80 characters).';
  }

  const email = (input.email ?? '').trim().toLowerCase();
  if (!isValidEmailFormat(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  return errors;
}

export function validateLoginInput(input: {
  email?: string;
  password?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const email = (input.email ?? '').trim().toLowerCase();
  if (!isValidEmailFormat(email)) {
    errors.email = 'Please enter your registered email address.';
  }
  const password = input.password ?? '';
  if (password.length < 1) {
    errors.password = 'Please enter your password.';
  }
  return errors;
}

export function validateMagicLinkInput(input: {
  email?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const email = (input.email ?? '').trim().toLowerCase();
  if (!isValidEmailFormat(email)) {
    errors.email = 'Please enter a valid email address.';
  }
  return errors;
}

export function validatePasswordResetConfirmInput(input: {
  token?: string;
  newPassword?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!(input.token ?? '').trim()) {
    errors.token = 'Reset token is required.';
  }
  const pw = input.newPassword ?? '';
  if (pw.length < 8 || pw.length > 128) {
    errors.newPassword = 'New password must be between 8 and 128 characters.';
  }
  return errors;
}

export function validateAdminClaimInput(input: {
  fullName?: string;
  email?: string;
  password?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const fullName = (input.fullName ?? '').trim();
  if (fullName.length < 2 || fullName.length > 80) {
    errors.fullName = 'Enter the admin display name (2–80 characters).';
  }
  const email = (input.email ?? '').trim().toLowerCase();
  if (!isValidEmailFormat(email)) {
    errors.email = 'Enter a valid admin email address.';
  }
  const password = input.password ?? '';
  if (password.length < 8 || password.length > 128) {
    errors.password = 'Admin password must be between 8 and 128 characters.';
  }
  return errors;
}

export function validateNewServiceInput(
  input: Partial<NewServiceInput>
): Record<string, string> {
  const errors: Record<string, string> = {};

  const name = (input.name ?? '').trim();
  if (name.length < 3 || name.length > 90) {
    errors.name = 'Service/product name must be 3–90 characters.';
  }

  if (!input.category || !VALID_CATEGORIES.has(input.category)) {
    errors.category = 'Select a valid service category.';
  }

  const sku = (input.sku ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,24}$/.test(sku)) {
    errors.sku = 'SKU must be 4–24 uppercase letters, numbers, or dashes.';
  }

  const priceEtb = Number(input.priceEtb);
  if (!Number.isFinite(priceEtb) || priceEtb < 500 || priceEtb > 5000000) {
    errors.priceEtb = 'Price must be between ETB 500 and ETB 5,000,000.';
  }

  const slots = Number(input.slots);
  if (!Number.isInteger(slots) || slots < 1 || slots > 99) {
    errors.slots = 'Initial sprint slots must be a whole number (1–99).';
  }

  const tagline = (input.tagline ?? '').trim();
  if (tagline.length < 8 || tagline.length > 160) {
    errors.tagline = 'Tagline must be 8–160 characters.';
  }

  const description = (input.description ?? '').trim();
  if (description.length < 15 || description.length > 800) {
    errors.description = 'Description must be 15–800 characters.';
  }

  return errors;
}
