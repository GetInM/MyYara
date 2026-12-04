import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ATTACHMENT_BYTES,
  SlidingWindowRateLimiter,
  detectAllowedFileSignature,
  sanitizeMessageText,
  validateSafeDownloadUrl,
} from './messaging';

test('sanitizeMessageText strips unsafe tags and control chars while keeping emojis', () => {
  const clean = sanitizeMessageText('Hello <script>alert(1)</script> team 👋\r\nPrice quote?\u0000');
  assert.equal(clean, 'Hello alert(1) team 👋\nPrice quote?');
});

test('validateSafeDownloadUrl permits https and relative URLs and blocks javascript/data schemes', () => {
  assert.equal(validateSafeDownloadUrl('https://files.yara.et/pack.zip').ok, true);
  assert.equal(validateSafeDownloadUrl('/api/attachments/att_123').ok, true);
  assert.equal(validateSafeDownloadUrl('javascript:alert(1)').ok, false);
  assert.equal(validateSafeDownloadUrl('data:text/html,<h1>x</h1>').ok, false);
  assert.equal(validateSafeDownloadUrl('//evil.example/file').ok, false);
});

test('detectAllowedFileSignature enforces JPG/PNG/PDF magic bytes and 5 MB limit', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const pngResult = detectAllowedFileSignature(pngHeader, 'image/png', 'mockup.png');
  assert.equal(pngResult.ok, true);

  const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  assert.equal(detectAllowedFileSignature(jpegHeader, 'image/jpeg', 'photo.jpg').ok, true);

  const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  assert.equal(detectAllowedFileSignature(pdfHeader, 'application/pdf', 'spec.pdf').ok, true);

  // Disguised HTML inside .png should fail
  const fakePng = new TextEncoder().encode('<html>not a png</html>');
  assert.equal(detectAllowedFileSignature(fakePng, 'image/png', 'evil.png').ok, false);

  // Oversized file fails
  const oversized = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
  oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(detectAllowedFileSignature(oversized, 'image/png', 'huge.png').ok, false);
});

test('SlidingWindowRateLimiter blocks bursts above threshold within window', () => {
  const limiter = new SlidingWindowRateLimiter(3, 10_000);
  assert.equal(limiter.check('cus_1', 1000).allowed, true);
  assert.equal(limiter.check('cus_1', 2000).allowed, true);
  assert.equal(limiter.check('cus_1', 3000).allowed, true);
  const blocked = limiter.check('cus_1', 4000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  // After window expires, requests are allowed again
  assert.equal(limiter.check('cus_1', 12_000).allowed, true);
});
