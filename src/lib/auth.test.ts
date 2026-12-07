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

test('validateCustomerSignupInput enforces confirmPassword and phone for SMS/WhatsApp verification', () => {
  const emptyConfirm = validateCustomerSignupInput({
    fullName: 'Hanna Girma',
    email: 'hanna@yara.et',
    password: 'strongpassword1',
    confirmPassword: '',
  });
  assert.ok(emptyConfirm.confirmPassword);

  const mismatch = validateCustomerSignupInput({
    fullName: 'Hanna Girma',
    email: 'hanna@yara.et',
    password: 'strongpassword1',
    confirmPassword: 'differentpassword',
  });
  assert.equal(mismatch.confirmPassword, 'Passwords do not match.');

  const missingPhoneSms = validateCustomerSignupInput({
    fullName: 'Hanna Girma',
    email: 'hanna@yara.et',
    password: 'strongpassword1',
    confirmPassword: 'strongpassword1',
    verificationMethod: 'sms',
  });
  assert.ok(missingPhoneSms.phone);

  const missingPhoneWa = validateCustomerSignupInput({
    fullName: 'Hanna Girma',
    email: 'hanna@yara.et',
    password: 'strongpassword1',
    confirmPassword: 'strongpassword1',
    verificationMethod: 'whatsapp',
  });
  assert.ok(missingPhoneWa.phone);

  assert.deepEqual(
    validateCustomerSignupInput({
      fullName: 'Hanna Girma',
      email: 'hanna@yara.et',
      phone: '+251902452700',
      password: 'strongpassword1',
      confirmPassword: 'strongpassword1',
      verificationMethod: 'whatsapp',
    }),
    {}
  );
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
      name: 'Multi-Vendor Ecommerce App',
      category: 'Ecommerce Applications',
      sku: 'YRA-ECO-09',
      edition: 'Sprint 10',
      priceEtb: 19500,
      slots: 5,
      tagline: 'Custom storefront application in ETB',
      description: 'Built and deployed custom ecommerce storefront with Chapa and Telebirr.',
      leadTime: '7-10 days delivery',
    }),
    {}
  );

  const badService = validateNewServiceInput({
    name: 'Ab',
    category: 'Web Applications',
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

  const invalidCategory = validateNewServiceInput({
    name: 'Legacy Product',
    category: 'Unknown Category' as never,
    sku: 'YRA-TST-01',
    priceEtb: 15000,
    slots: 2,
    tagline: 'Valid tagline for testing',
    description: 'Valid detailed description for category validation check.',
  });
  assert.ok(invalidCategory.category);
});
