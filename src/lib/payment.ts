import type { ShippingDetails } from './types';

export type CardBrand = 'Visa' | 'Mastercard' | 'Amex' | 'Discover' | 'Card';

export function sanitizeDigits(input: string): string {
  return input.replace(/\D/g, '');
}

export function formatCardNumberDisplay(input: string): string {
  const digits = sanitizeDigits(input).slice(0, 19);
  const brand = detectCardBrand(digits);
  if (brand === 'Amex') {
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function detectCardBrand(digitsInput: string): CardBrand {
  const digits = sanitizeDigits(digitsInput);
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'Discover';
  return 'Card';
}

export function luhnCheck(cardNumberInput: string): boolean {
  const digits = sanitizeDigits(cardNumberInput);
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) return false;

    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export function validateExpiry(
  expMonthStr: string,
  expYearStr: string,
  now: Date = new Date()
): { valid: boolean; reason?: string } {
  const monthDigits = sanitizeDigits(expMonthStr);
  const yearDigits = sanitizeDigits(expYearStr);

  if (!monthDigits || !yearDigits) {
    return { valid: false, reason: 'Expiration month and year are required.' };
  }

  const month = Number(monthDigits);
  let year = Number(yearDigits);
  if (yearDigits.length === 2) {
    year += 2000;
  }

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { valid: false, reason: 'Expiration month must be between 01 and 12.' };
  }

  if (!Number.isInteger(year) || year < 2000 || year > 2099) {
    return { valid: false, reason: 'Enter a valid 2-digit or 4-digit expiration year.' };
  }

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return { valid: false, reason: 'This card has expired.' };
  }

  return { valid: true };
}

export function validateCvc(cvcInput: string, brand: CardBrand): boolean {
  const digits = sanitizeDigits(cvcInput);
  if (brand === 'Amex') {
    return digits.length === 4;
  }
  return digits.length === 3 || digits.length === 4;
}

export function maskCardLast4(cardNumberInput: string): string {
  const digits = sanitizeDigits(cardNumberInput);
  return digits.slice(-4);
}

export function validateShippingDetails(shipping: Partial<ShippingDetails>): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!shipping.fullName || shipping.fullName.trim().length < 2) {
    errors.fullName = 'Full name is required.';
  }

  const email = (shipping.email || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address for receipt delivery.';
  }

  if (!shipping.addressLine1 || shipping.addressLine1.trim().length < 5) {
    errors.addressLine1 = 'Street address is required.';
  }

  if (!shipping.city || shipping.city.trim().length < 2) {
    errors.city = 'City is required.';
  }

  if (!shipping.postalCode || shipping.postalCode.trim().length < 3) {
    errors.postalCode = 'Postal / ZIP code is required.';
  }

  if (!shipping.country || shipping.country.trim().length < 2) {
    errors.country = 'Country is required.';
  }

  return errors;
}

export interface CardInput {
  cardholderName: string;
  cardNumber: string;
  expMonth: string;
  expYear: string;
  cvc: string;
}

export function validateCardInput(input: Partial<CardInput>, now: Date = new Date()): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!input.cardholderName || input.cardholderName.trim().length < 2) {
    errors.cardholderName = 'Name on card is required.';
  }

  const digits = sanitizeDigits(input.cardNumber || '');
  if (!digits) {
    errors.cardNumber = 'Card number is required.';
  } else if (!luhnCheck(digits)) {
    errors.cardNumber = 'Card number failed checksum verification.';
  }

  const expiryResult = validateExpiry(input.expMonth || '', input.expYear || '', now);
  if (!expiryResult.valid) {
    errors.expiry = expiryResult.reason || 'Invalid expiration date.';
  }

  const brand = detectCardBrand(digits);
  if (!validateCvc(input.cvc || '', brand)) {
    errors.cvc = brand === 'Amex' ? 'Amex requires a 4-digit security code.' : 'Enter a 3 or 4-digit security code.';
  }

  return errors;
}
