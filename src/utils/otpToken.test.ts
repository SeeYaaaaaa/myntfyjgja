import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOtpEmailHtml,
  createSignedOtpToken,
  generateSecureOtpCode,
  isValidOtpCode,
  isValidOtpEmail,
  verifySignedOtpToken,
} from './otpToken.ts';

const TEST_SECRET = 'test-signing-secret-123456';

test('generateSecureOtpCode produces 6 numeric digits', () => {
  for (let i = 0; i < 20; i++) {
    const code = generateSecureOtpCode();
    assert.equal(isValidOtpCode(code), true, `Expected valid 6-digit OTP, got ${code}`);
  }
});

test('signed OTP token verifies matching email and code before expiry', () => {
  const now = 1_700_000_000_000;
  const { token, expiresAt } = createSignedOtpToken({
    email: 'Budi@Gmail.com',
    code: '482910',
    secret: TEST_SECRET,
    nowMs: now,
    ttlMs: 60_000,
  });
  assert.equal(expiresAt, now + 60_000);
  const res = verifySignedOtpToken({
    email: 'budi@gmail.com',
    code: '482910',
    token,
    secret: TEST_SECRET,
    nowMs: now + 30_000,
  });
  assert.deepEqual(res, { ok: true });
});

test('signed OTP token rejects wrong code, wrong email, expiry, and tampering', () => {
  const now = 1_700_000_000_000;
  const { token } = createSignedOtpToken({
    email: 'user@example.com',
    code: '123456',
    secret: TEST_SECRET,
    nowMs: now,
    ttlMs: 10_000,
  });

  assert.deepEqual(
    verifySignedOtpToken({
      email: 'user@example.com',
      code: '654321',
      token,
      secret: TEST_SECRET,
      nowMs: now + 1000,
    }),
    { ok: false, reason: 'mismatch' }
  );

  assert.deepEqual(
    verifySignedOtpToken({
      email: 'other@example.com',
      code: '123456',
      token,
      secret: TEST_SECRET,
      nowMs: now + 1000,
    }),
    { ok: false, reason: 'mismatch' }
  );

  assert.deepEqual(
    verifySignedOtpToken({
      email: 'user@example.com',
      code: '123456',
      token,
      secret: TEST_SECRET,
      nowMs: now + 15_000,
    }),
    { ok: false, reason: 'expired' }
  );

  assert.deepEqual(
    verifySignedOtpToken({
      email: 'user@example.com',
      code: '123456',
      token: `${token}x`,
      secret: TEST_SECRET,
      nowMs: now + 1000,
    }),
    { ok: false, reason: 'invalid' }
  );

  assert.deepEqual(
    verifySignedOtpToken({
      email: 'user@example.com',
      code: '123456',
      token: 'malformed',
      secret: TEST_SECRET,
      nowMs: now + 1000,
    }),
    { ok: false, reason: 'invalid' }
  );
});

test('isValidOtpEmail validates standard emails cleanly', () => {
  assert.equal(isValidOtpEmail('agungsamudroo@gmail.com'), true);
  assert.equal(isValidOtpEmail('not-an-email'), false);
  assert.equal(isValidOtpEmail(''), false);
});

test('buildOtpEmailHtml escapes untrusted HTML in name and includes OTP code', () => {
  const html = buildOtpEmailHtml({
    name: '<script>alert(1)</script>Budi',
    code: '908172',
    expiresMinutes: 10,
  });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('&lt;script&gt;'), true);
  assert.equal(html.includes('908172'), true);
});
