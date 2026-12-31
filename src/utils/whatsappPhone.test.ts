import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppOtpMessage,
  formatWhatsAppDisplay,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  toWhatsAppOtpTokenKey,
} from './whatsappPhone';

test('normalizeWhatsAppNumber converts Indonesian formats to 62-prefixed digits', () => {
  assert.equal(normalizeWhatsAppNumber('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('62081234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('81234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('006281234567890'), '6281234567890');
});

test('isValidWhatsAppNumber accepts valid numbers and rejects short or empty input', () => {
  assert.equal(isValidWhatsAppNumber('081234567890'), true);
  assert.equal(isValidWhatsAppNumber('+62 811-2233-4455'), true);
  assert.equal(isValidWhatsAppNumber('0812'), false);
  assert.equal(isValidWhatsAppNumber(''), false);
  assert.equal(isValidWhatsAppNumber('123456789012345678'), false);
});

test('formatWhatsAppDisplay formats Indonesian numbers cleanly', () => {
  assert.equal(formatWhatsAppDisplay('081234567890'), '+62 812-3456-7890');
  assert.equal(formatWhatsAppDisplay('6591234567'), '+6591234567');
});

test('toWhatsAppOtpTokenKey produces deterministic email-like binding key', () => {
  assert.equal(
    toWhatsAppOtpTokenKey('0812-3456-7890'),
    toWhatsAppOtpTokenKey('+62 812 3456 7890')
  );
  assert.equal(toWhatsAppOtpTokenKey('081234567890'), 'wa_6281234567890@phone.mynotify');
});

test('buildWhatsAppOtpMessage includes user name, OTP code, and expiry minutes', () => {
  const msg = buildWhatsAppOtpMessage({ name: 'Budi', code: '482913', expiresMinutes: 10 });
  assert.match(msg, /Budi/);
  assert.match(msg, /482913/);
  assert.match(msg, /10 menit/);
});
