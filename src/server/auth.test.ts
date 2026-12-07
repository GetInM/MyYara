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

    // Unified login routes registered customer strictly to customer role
    const customerSignup = await authStore.signupCustomer(
      {
        fullName: 'Sara Tesfaye',
        email: 'sara@example.com',
        password: 'customerpass123',
      },
      'http://localhost:3000'
    );
    assert.equal(customerSignup.ok, true);
    const unifiedCustomer = authStore.loginUnified({
      email: 'sara@example.com',
      password: 'customerpass123',
    });
    assert.equal(unifiedCustomer.ok, true);
    if (unifiedCustomer.ok) {
      assert.equal(unifiedCustomer.user.role, 'customer');
    }
  } finally {
    process.chdir(originalCwd);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
