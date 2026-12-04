import test from 'node:test';
import assert from 'node:assert/strict';
import { validateContactInquiry } from './contact';

test('validateContactInquiry accepts valid inquiry fields', () => {
  const errors = validateContactInquiry({
    name: 'Dawit Bekele',
    email: 'dawit@example.com',
    topic: 'Software & Custom Boilerplates',
    message: 'Interested in team licensing for NextPulse Micro-SaaS Boilerplate.',
  });
  assert.deepEqual(errors, {});
});

test('validateContactInquiry rejects missing or malformed fields', () => {
  const errors = validateContactInquiry({
    name: 'A',
    email: 'invalid-email',
    topic: '',
    message: 'Short',
  });
  assert.ok(errors.name);
  assert.ok(errors.email);
  assert.ok(errors.topic);
  assert.ok(errors.message);
});
