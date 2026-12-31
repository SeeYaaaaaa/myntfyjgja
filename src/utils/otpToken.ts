import crypto from 'node:crypto';

export const OTP_EXPIRY_MS = 10 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeOtpEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidOtpEmail(raw: string): boolean {
  const email = normalizeOtpEmail(raw);
  return email.length > 3 && email.length <= 254 && EMAIL_REGEX.test(email);
}

export function isValidOtpCode(raw: string): boolean {
  return /^\d{6}$/.test(String(raw || '').trim());
}

export function generateSecureOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtpPayload(email: string, code: string, nonce: string): string {
  return crypto
    .createHash('sha256')
    .update(`${email}:${code}:${nonce}`)
    .digest('hex');
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSignedOtpToken(params: {
  email: string;
  code: string;
  secret: string;
  nowMs?: number;
  ttlMs?: number;
}): { token: string; expiresAt: number } {
  const email = normalizeOtpEmail(params.email);
  const code = String(params.code || '').trim();
  const nowMs = params.nowMs ?? Date.now();
  const expiresAt = nowMs + (params.ttlMs ?? OTP_EXPIRY_MS);
  const nonce = crypto.randomBytes(12).toString('hex');
  const otpHash = hashOtpPayload(email, code, nonce);

  const payload = JSON.stringify({
    e: email,
    h: otpHash,
    n: nonce,
    exp: expiresAt,
  });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, params.secret);
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

export function verifySignedOtpToken(params: {
  email: string;
  code: string;
  token: string;
  secret: string;
  nowMs?: number;
}): { ok: true } | { ok: false; reason: 'invalid' | 'expired' | 'mismatch' } {
  const email = normalizeOtpEmail(params.email);
  const code = String(params.code || '').trim();
  const token = String(params.token || '').trim();
  const nowMs = params.nowMs ?? Date.now();

  if (!isValidOtpEmail(email) || !isValidOtpCode(code) || !params.secret) {
    return { ok: false, reason: 'invalid' };
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: 'invalid' };
  }

  const [payloadB64, providedSig] = parts;
  const expectedSig = signPayload(payloadB64, params.secret);
  if (!safeEqualStrings(providedSig, expectedSig)) {
    return { ok: false, reason: 'invalid' };
  }

  let parsed: { e?: unknown; h?: unknown; n?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      e?: unknown;
      h?: unknown;
      n?: unknown;
      exp?: unknown;
    };
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  if (
    typeof parsed.e !== 'string' ||
    typeof parsed.h !== 'string' ||
    typeof parsed.n !== 'string' ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, reason: 'invalid' };
  }

  if (nowMs > parsed.exp) {
    return { ok: false, reason: 'expired' };
  }

  if (!safeEqualStrings(parsed.e, email)) {
    return { ok: false, reason: 'mismatch' };
  }

  const candidateHash = hashOtpPayload(email, code, parsed.n);
  if (!safeEqualStrings(candidateHash, parsed.h)) {
    return { ok: false, reason: 'mismatch' };
  }

  return { ok: true };
}

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildOtpEmailHtml(params: {
  name: string;
  code: string;
  expiresMinutes?: number;
}): string {
  const safeName = escapeHtml(params.name.trim() || 'Pengguna');
  const safeCode = escapeHtml(params.code);
  const mins = params.expiresMinutes ?? 10;

  return `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#f8fafc; padding:24px; color:#0f172a;">
    <div style="max-width:460px; margin:0 auto; background:#ffffff; border-radius:20px; padding:28px; border:1px solid #e2e8f0;">
      <div style="font-size:18px; font-weight:800; color:#dc2626; margin-bottom:4px;">MyNotify</div>
      <div style="font-size:11px; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.08em; margin-bottom:20px;">Lionparcel Jogjakarta</div>
      <p style="font-size:14px; margin:0 0 12px;">Halo <strong>${safeName}</strong>,</p>
      <p style="font-size:14px; line-height:1.5; margin:0 0 20px; color:#334155;">Gunakan kode OTP berikut untuk memverifikasi pendaftaran akun MyNotify Anda:</p>
      <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:14px; padding:18px; text-align:center; margin-bottom:20px;">
        <span style="font-size:32px; font-weight:800; letter-spacing:0.3em; color:#dc2626;">${safeCode}</span>
      </div>
      <p style="font-size:12px; color:#64748b; line-height:1.5; margin:0;">Kode ini berlaku selama <strong>${mins} menit</strong>. Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak merasa mendaftar, abaikan email ini.</p>
    </div>
  </div>`.trim();
}
