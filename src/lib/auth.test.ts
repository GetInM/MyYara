import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAdminClaimInput,
  validateCustomerSignupInput,
  validateGuestChatInput,
  validateLoginInput,
  validateMagicLinkInput,
  validateNewServiceInput,
  validatePasswordResetConfirmInput,
} from './auth';

test('validateCustomerSignupInput validates fields and rejects weak passwords', () => {
  assert.deepEqual(
    validateCustomerSignupInput({
      fullName: 'Sara Tadesse',
      email: 'sara@example.com',
      phone: '+251911223344',
      company: 'Addis FinTech',
      password: 'strongpassword1',
    }),
    {}
  );

  const bad = validateCustomerSignupInput({
    fullName: 'S',
    email: 'not-an-email',
    phone: 'abc',
    password: 'short',
  });
  assert.ok(bad.fullName);
  assert.ok(bad.email);
  assert.ok(bad.phone);
  assert.ok(bad.password);
});

test('validateGuestChatInput, magic link, and password reset validators enforce valid inputs', () => {
  assert.deepEqual(
    validateGuestChatInput({ fullName: 'Dawit Bekele', email: 'dawit@yara.et' }),
    {}
  );
  const badGuest = validateGuestChatInput({ fullName: 'D', email: 'bad' });
  assert.ok(badGuest.fullName);
  assert.ok(badGuest.email);

  assert.deepEqual(validateMagicLinkInput({ email: 'client@yara.et' }), {});
  assert.ok(validateMagicLinkInput({ email: 'nope' }).email);

  assert.deepEqual(
    validatePasswordResetConfirmInput({ token: 'abc123', newPassword: 'newpassword99' }),
    {}
  );
  const badReset = validatePasswordResetConfirmInput({ token: '', newPassword: '123' });
  assert.ok(badReset.token);
  assert.ok(badReset.newPassword);
});

test('validateLoginInput and validateAdminClaimInput validate required credentials', () => {
  assert.deepEqual(
    validateLoginInput({ email: 'client@yara.et', password: 'mypassword' }),
    {}
  );
  const badLogin = validateLoginInput({ email: 'bad', password: '' });
  assert.ok(badLogin.email);
  assert.ok(badLogin.password);

  assert.deepEqual(
    validateAdminClaimInput({
      fullName: 'Abdulaziz Alemu',
      email: 'abdulazizalemu0@gmail.com',
      password: 'adminpass123',
    }),
    {}
  );
});

test('validateNewServiceInput checks ETB pricing, category, and slot count', () => {
  assert.deepEqual(
    validateNewServiceInput({
      name: 'Shopify Checkout Extension',
      category: 'Browser Extensions & Plugins',
      sku: 'YRA-EXT-09',
      edition: 'Sprint 10',
      priceEtb: 19500,
      slots: 5,
      tagline: 'Custom Shopify checkout UI extension in ETB',
      description: 'Built and deployed custom checkout blocks with telemetry and validation.',
      leadTime: '7-10 days delivery',
    }),
    {}
  );

  const badService = validateNewServiceInput({
    name: 'Ab',
    category: 'Software & Web Apps',
    sku: 'bad sku!',
    priceEtb: 100,
    slots: 0,
    tagline: 'Too',
    description: 'Short',
  });
  assert.ok(badService.name);
  assert.ok(badService.sku);
  assert.ok(badService.priceEtb);
  assert.ok(badService.slots);
  assert.ok(badService.tagline);
  assert.ok(badService.description);
});
