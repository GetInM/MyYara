import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('authStore prevents admin emails from signing up, logging in, or starting guest chats as a customer', async () => {
  const originalCwd = process.cwd();
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yara-auth-test-'));

  try {
    process.chdir(tmpRoot);
    const { authStore } = await import('./auth');

    assert.equal(authStore.isReservedAdminEmail('abdulazizalemu0@gmail.com'), true);
    assert.equal(authStore.isReservedAdminEmail('  ABDULAZIZALEMU0@GMAIL.COM '), true);
    assert.equal(authStore.isReservedAdminEmail('client@example.com'), false);

    const signupReserved = await authStore.signupCustomer(
      {
        fullName: 'Abdulaziz Alemu',
        email: 'abdulazizalemu0@gmail.com',
        password: 'strongpassword123',
      },
      'http://localhost:3000'
    );
    assert.equal(signupReserved.ok, false);
    if (!signupReserved.ok) {
      assert.equal(signupReserved.status, 403);
    }

    const guestReserved = authStore.startGuestSession({
      fullName: 'Abdulaziz',
      email: 'abdulazizalemu0@gmail.com',
    });
    assert.equal(guestReserved.ok, false);
    if (!guestReserved.ok) {
      assert.equal(guestReserved.status, 403);
    }

    const magicReserved = await authStore.requestMagicLink(
      'abdulazizalemu0@gmail.com',
      'http://localhost:3000'
    );
    assert.equal(magicReserved.ok, false);
    if (!magicReserved.ok) {
      assert.equal(magicReserved.status, 403);
    }

    const loginReserved = authStore.loginCustomer({
      email: 'abdulazizalemu0@gmail.com',
      password: 'anypassword123',
    });
    assert.equal(loginReserved.ok, false);
    if (!loginReserved.ok) {
      assert.equal(loginReserved.status, 403);
    }

    const claimOutcome = authStore.claimAdmin({
      fullName: 'Studio Owner',
      email: 'owner@yara.et',
      password: 'ownerpass123',
    });
    assert.equal(claimOutcome.ok, true);
    assert.equal(authStore.isReservedAdminEmail('owner@yara.et'), true);

    const claimedSignupAsCustomer = await authStore.signupCustomer(
      {
        fullName: 'Studio Owner',
        email: 'owner@yara.et',
        password: 'ownerpass123',
      },
      'http://localhost:3000'
    );
    assert.equal(claimedSignupAsCustomer.ok, false);
    if (!claimedSignupAsCustomer.ok) {
      assert.equal(claimedSignupAsCustomer.status, 403);
    }

    const claimedGuestAsCustomer = authStore.startGuestSession({
      fullName: 'Studio Owner',
      email: 'owner@yara.et',
    });
    assert.equal(claimedGuestAsCustomer.ok, false);
    if (!claimedGuestAsCustomer.ok) {
      assert.equal(claimedGuestAsCustomer.status, 403);
    }

    // Unified login routes claimed admin strictly to admin role
    const unifiedAdmin = authStore.loginUnified({
      email: 'owner@yara.et',
      password: 'ownerpass123',
    });
    assert.equal(unifiedAdmin.ok, true);
    if (unifiedAdmin.ok) {
      assert.equal(unifiedAdmin.user.role, 'admin');
    }

    // Customer signup requires email verification before accessing the site
    const customerSignup = await authStore.signupCustomer(
      {
        fullName: 'Sara Tesfaye',
        email: 'sara@example.com',
        password: 'customerpass123',
      },
      'http://localhost:3000'
    );
    assert.equal(customerSignup.ok, true);
    if (customerSignup.ok) {
      assert.equal(customerSignup.verificationRequired, true);
      assert.equal(customerSignup.user.emailVerified, false);
    }

    // Wrong password on unverified account still returns 401 (no account status leak)
    const wrongPassUnverified = authStore.loginUnified({
      email: 'sara@example.com',
      password: 'wrongpassword',
    });
    assert.equal(wrongPassUnverified.ok, false);
    if (!wrongPassUnverified.ok) {
      assert.equal(wrongPassUnverified.status, 401);
    }

    // Correct password on unverified account is blocked with 403 EMAIL_NOT_VERIFIED
    const blockedUnverified = authStore.loginUnified({
      email: 'sara@example.com',
      password: 'customerpass123',
    });
    assert.equal(blockedUnverified.ok, false);
    if (!blockedUnverified.ok) {
      assert.equal(blockedUnverified.status, 403);
      assert.equal(blockedUnverified.code, 'EMAIL_NOT_VERIFIED');
    }

    // Extract verification token from outbox and verify email
    const { emailService } = await import('./email');
    const verificationEntry = emailService
      .getAdminOutbox()
      .find((entry) => entry.to === 'sara@example.com' && entry.kind === 'verification');
    assert.ok(verificationEntry?.actionUrl, 'Expected verification email in outbox');
    const rawVerifyToken = new URL(verificationEntry.actionUrl!).searchParams.get('verify');
    assert.ok(rawVerifyToken, 'Expected verify query token in actionUrl');

    const verified = authStore.verifyEmailToken(rawVerifyToken);
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.user.emailVerified, true);
      assert.ok(verified.token.length > 10);
    }

    // Unified login now succeeds for verified customer
    const unifiedCustomer = authStore.loginUnified({
      email: 'sara@example.com',
      password: 'customerpass123',
    });
    assert.equal(unifiedCustomer.ok, true);
    if (unifiedCustomer.ok) {
      assert.equal(unifiedCustomer.user.role, 'customer');
      assert.equal(unifiedCustomer.user.emailVerified, true);
    }

    // Signup rejects mismatched confirmPassword
    const mismatchSignup = await authStore.signupCustomer(
      {
        fullName: 'Hanna Girma',
        email: 'hanna@example.com',
        phone: '+251911223344',
        password: 'customerpass123',
        confirmPassword: 'wrongconfirm123',
        verificationMethod: 'whatsapp',
      },
      'http://localhost:3000'
    );
    assert.equal(mismatchSignup.ok, false);
    if (!mismatchSignup.ok) {
      assert.equal(mismatchSignup.status, 400);
      assert.equal(mismatchSignup.errors?.confirmPassword, 'Passwords do not match.');
    }

    // Signup with WhatsApp OTP requires 6-digit code and blocks login until verified
    const waSignup = await authStore.signupCustomer(
      {
        fullName: 'Hanna Girma',
        email: 'hanna@example.com',
        phone: '+251 911 223 344',
        password: 'customerpass123',
        confirmPassword: 'customerpass123',
        verificationMethod: 'whatsapp',
      },
      'http://localhost:3000'
    );
    assert.equal(waSignup.ok, true);
    if (waSignup.ok) {
      assert.equal(waSignup.verificationRequired, true);
      assert.equal(waSignup.verificationMethod, 'whatsapp');
      assert.equal(waSignup.user.emailVerified, false);
    }

    // Login before OTP verification returns 403 EMAIL_NOT_VERIFIED with whatsapp method
    const waBlocked = authStore.loginCustomer({
      email: 'hanna@example.com',
      password: 'customerpass123',
    });
    assert.equal(waBlocked.ok, false);
    if (!waBlocked.ok) {
      assert.equal(waBlocked.status, 403);
      assert.equal(waBlocked.code, 'EMAIL_NOT_VERIFIED');
      assert.equal(waBlocked.verificationMethod, 'whatsapp');
    }

    // 5 wrong OTP attempts lock out and clear the current OTP
    for (let attempt = 1; attempt <= 4; attempt++) {
      const badOtp = authStore.verifyOtpCode({ email: 'hanna@example.com', code: '000001' });
      assert.equal(badOtp.ok, false);
      if (!badOtp.ok) assert.equal(badOtp.status, 400);
    }
    const lockoutOtp = authStore.verifyOtpCode({ email: 'hanna@example.com', code: '000001' });
    assert.equal(lockoutOtp.ok, false);
    if (!lockoutOtp.ok) assert.equal(lockoutOtp.status, 429);

    // Resend via SMS generates a fresh 6-digit OTP
    const resendSms = await authStore.requestVerificationCode({
      email: 'hanna@example.com',
      method: 'sms',
      phone: '+251911223344',
      baseUrl: 'http://localhost:3000',
    });
    assert.equal(resendSms.ok, true);

    const smsEntry = emailService
      .getAdminOutbox()
      .find((entry) => entry.kind === 'sms_verification' && entry.to.includes('hanna@example.com'));
    assert.ok(smsEntry, 'Expected SMS OTP entry in outbox');
    const codeMatch = smsEntry!.text.match(/\b(\d{6})\b/);
    assert.ok(codeMatch?.[1], 'Expected 6-digit code in SMS outbox text');

    const otpVerified = authStore.verifyOtpCode({
      email: 'hanna@example.com',
      code: codeMatch![1],
    });
    assert.equal(otpVerified.ok, true);
    if (otpVerified.ok) {
      assert.equal(otpVerified.user.emailVerified, true);
      assert.ok(otpVerified.token.length > 10);
    }
  } finally {
    process.chdir(originalCwd);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
