import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildOtpEmailHtml,
  createSignedOtpToken,
  generateSecureOtpCode,
  isValidOtpCode,
  isValidOtpEmail,
  normalizeOtpEmail,
  verifySignedOtpToken,
} from '../src/utils/otpToken.js';

type VercelRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

type VercelResponse = ServerResponse & {
  status?: (code: number) => VercelResponse;
  json?: (payload: unknown) => void;
};

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const nextRes = res.status(statusCode);
    if (typeof nextRes.json === 'function') {
      nextRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readBodyJson(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > 32 * 1024) break;
    chunks.push(buf);
  }
  try {
    const raw = Buffer.concat(chunks).toString('utf8');
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Gunakan metode POST.' });
    return;
  }

  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const signingSecret = (process.env.OTP_SIGNING_SECRET || resendApiKey).trim();
  const fromEmail = (process.env.OTP_FROM_EMAIL || 'MyNotify <onboarding@resend.dev>').trim();

  if (!resendApiKey || !signingSecret) {
    sendJson(res, 503, {
      code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      error: 'Layanan pengiriman email OTP (RESEND_API_KEY) belum dikonfigurasi di server.',
    });
    return;
  }

  const body = await readBodyJson(req);
  const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
  const email = normalizeOtpEmail(typeof body.email === 'string' ? body.email : '');

  if (!isValidOtpEmail(email)) {
    sendJson(res, 400, { error: 'Format alamat email tidak valid.' });
    return;
  }

  if (action === 'send') {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const code = generateSecureOtpCode();
    const { token, expiresAt } = createSignedOtpToken({
      email,
      code,
      secret: signingSecret,
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [email],
          subject: `Kode OTP MyNotify: ${code}`,
          html: buildOtpEmailHtml({ name, code, expiresMinutes: 10 }),
        }),
      });

      if (!response.ok) {
        let detail = '';
        try {
          const errJson = (await response.json()) as { message?: string };
          detail = errJson?.message || '';
        } catch {
          detail = '';
        }
        const lowerDetail = detail.toLowerCase();
        const isSandboxBlock =
          response.status === 403 &&
          (lowerDetail.includes('testing emails') || lowerDetail.includes('verify a domain'));
        sendJson(res, isSandboxBlock ? 403 : 502, {
          code: isSandboxBlock ? 'EMAIL_DOMAIN_NOT_VERIFIED' : 'EMAIL_SEND_FAILED',
          error: isSandboxBlock
            ? 'Pengirim Resend masih mode sandbox (onboarding@resend.dev), sehingga hanya bisa mengirim ke email pemilik akun Resend. Verifikasi domain di Resend atau gunakan link verifikasi email Firebase yang gratis untuk semua email.'
            : detail
              ? `Gagal mengirim email OTP: ${detail}`
              : `Server email menolak pengiriman OTP (status ${response.status}).`,
        });
        return;
      }

      sendJson(res, 200, {
        sent: true,
        otpToken: token,
        expiresAt,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Waktu pengiriman email OTP habis (10 detik). Coba lagi.'
          : err instanceof Error
            ? err.message
            : 'Gagal menghubungi server email OTP.';
      sendJson(res, 502, {
        code: 'EMAIL_SEND_FAILED',
        error: msg,
      });
    } finally {
      clearTimeout(timeout);
    }
    return;
  }

  if (action === 'verify') {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const otpToken = typeof body.otpToken === 'string' ? body.otpToken.trim() : '';

    if (!isValidOtpCode(code)) {
      sendJson(res, 400, { error: 'Masukkan 6 digit kode OTP yang valid.' });
      return;
    }

    const verified = verifySignedOtpToken({
      email,
      code,
      token: otpToken,
      secret: signingSecret,
    });

    if (!verified.ok) {
      const msg =
        verified.reason === 'expired'
          ? 'Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode baru.'
          : verified.reason === 'mismatch'
            ? 'Kode OTP tidak cocok. Periksa kembali email Anda.'
            : 'Token OTP tidak valid. Silakan kirim ulang kode baru.';
      sendJson(res, 400, { error: msg, reason: verified.reason });
      return;
    }

    sendJson(res, 200, { verified: true, email });
    return;
  }

  sendJson(res, 400, { error: 'Aksi OTP tidak dikenal. Gunakan "send" atau "verify".' });
}
