import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectCardBrand,
  formatCardNumberDisplay,
  luhnCheck,
  validateCardInput,
  validateCvc,
  validateExpiry,
  validateShippingDetails,
} from './payment';

test('luhnCheck validates genuine card checksums and rejects invalid ones', () => {
  assert.equal(luhnCheck('4242 4242 4242 4242'), true);
  assert.equal(luhnCheck('4242 4242 4242 4243'), false);
  assert.equal(luhnCheck('1234'), false);
});

test('detectCardBrand and formatCardNumberDisplay handle major networks', () => {
  assert.equal(detectCardBrand('4242424242424242'), 'Visa');
  assert.equal(detectCardBrand('5555555555554444'), 'Mastercard');
  assert.equal(detectCardBrand('378282246310005'), 'Amex');
  assert.equal(formatCardNumberDisplay('378282246310005'), '3782 822463 10005');
});

test('validateExpiry checks calendar month and current year boundary', () => {
  const refDate = new Date(2026, 11, 3); // Dec 2026
  assert.equal(validateExpiry('12', '2026', refDate).valid, true);
  assert.equal(validateExpiry('11', '2026', refDate).valid, false);
  assert.equal(validateExpiry('01', '27', refDate).valid, true);
  assert.equal(validateExpiry('13', '2028', refDate).valid, false);
});

test('validateCvc enforces 4 digits for Amex and 3-4 for others', () => {
  assert.equal(validateCvc('123', 'Visa'), true);
  assert.equal(validateCvc('123', 'Amex'), false);
  assert.equal(validateCvc('1234', 'Amex'), true);
});

test('validateShippingDetails and validateCardInput return clear field errors', () => {
  const shippingErrors = validateShippingDetails({
    fullName: '',
    email: 'invalid-email',
    addressLine1: '12',
    city: '',
    postalCode: '',
    country: '',
  });
  assert.ok(shippingErrors.fullName);
  assert.ok(shippingErrors.email);
  assert.ok(shippingErrors.addressLine1);
  assert.ok(shippingErrors.city);
  assert.ok(shippingErrors.postalCode);
  assert.ok(shippingErrors.country);

  const cardErrors = validateCardInput(
    {
      cardholderName: 'Ada Lovelace',
      cardNumber: '4242 4242 4242 4242',
      expMonth: '08',
      expYear: '2029',
      cvc: '412',
    },
    new Date(2026, 11, 3)
  );
  assert.deepEqual(cardErrors, {});
});
