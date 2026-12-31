import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createSignedOtpToken,
  generateSecureOtpCode,
  isValidOtpCode,
  verifySignedOtpToken,
} from '../src/utils/otpToken.js';
import {
  buildWhatsAppOtpMessage,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  toWhatsAppOtpTokenKey,
} from '../src/utils/whatsappPhone.js';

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

async function sendViaFonnte(params: {
  token: string;
  phone: string;
  message: string;
  signal: AbortSignal;
}): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch('https://api.fonnte.com/send', {
    method: 'POST',
    signal: params.signal,
    headers: {
      Authorization: params.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      target: params.phone,
      message: params.message,
      countryCode: '62',
    }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    status?: boolean;
    reason?: string;
    detail?: string;
  };
  if (!response.ok || data.status === false) {
    return {
      ok: false,
      error:
        data.reason ||
        data.detail ||
        `Gateway Fonnte menolak pengiriman (status ${response.status}).`,
    };
  }
  return { ok: true };
}

async function sendViaMetaCloud(params: {
  accessToken: string;
  phoneNumberId: string;
  templateName?: string;
  phone: string;
  code: string;
  message: string;
  signal: AbortSignal;
}): Promise<{ ok: boolean; error?: string }> {
  const payload = params.templateName
    ? {
        messaging_product: 'whatsapp',
        to: params.phone,
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: 'id' },
          components: [
            {
              type: 'body',
              parameters: [{ type: 'text', text: params.code }],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        to: params.phone,
        type: 'text',
        text: { body: params.message },
      };

  const response = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.phoneNumberId)}/messages`,
    {
      method: 'POST',
      signal: params.signal,
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  if (!response.ok) {
    return {
      ok: false,
      error:
        data.error?.message ||
        `Meta WhatsApp Cloud API menolak pengiriman (status ${response.status}).`,
    };
  }
  return { ok: true };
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

  const fonnteToken = (process.env.FONNTE_TOKEN || '').trim();
  const metaToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const metaPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const metaTemplate = (process.env.WHATSAPP_OTP_TEMPLATE_NAME || '').trim();
  const signingSecret = (
    process.env.OTP_SIGNING_SECRET ||
    fonnteToken ||
    metaToken
  ).trim();

  const hasFonnte = Boolean(fonnteToken);
  const hasMeta = Boolean(metaToken && metaPhoneId);

  if ((!hasFonnte && !hasMeta) || !signingSecret) {
    sendJson(res, 503, {
      code: 'WHATSAPP_PROVIDER_NOT_CONFIGURED',
      error:
        'Gateway WhatsApp OTP belum dikonfigurasi di server. Tambahkan FONNTE_TOKEN (atau WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID) di Environment Variables Vercel.',
    });
    return;
  }

  const body = await readBodyJson(req);
  const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
  const phone = normalizeWhatsAppNumber(typeof body.phone === 'string' ? body.phone : '');

  if (!isValidWhatsAppNumber(phone)) {
    sendJson(res, 400, {
      error: 'Format nomor WhatsApp tidak valid. Gunakan nomor aktif (contoh: 081234567890).',
    });
    return;
  }

  const tokenKey = toWhatsAppOtpTokenKey(phone);

  if (action === 'send') {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const code = generateSecureOtpCode();
    const message = buildWhatsAppOtpMessage({ name, code, expiresMinutes: 10 });
    const { token, expiresAt } = createSignedOtpToken({
      email: tokenKey,
      code,
      secret: signingSecret,
    });

    const attemptErrors: string[] = [];
    let deliveredProvider: 'fonnte' | 'meta' | null = null;

    if (hasFonnte) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8_000);
      try {
        const result = await sendViaFonnte({
          token: fonnteToken,
          phone,
          message,
          signal: controller.signal,
        });
        if (result.ok) {
          deliveredProvider = 'fonnte';
        } else {
          attemptErrors.push(`Fonnte: ${result.error || 'gagal mengirim'}`);
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'AbortError'
            ? 'waktu habis (8 detik)'
            : err instanceof Error
              ? err.message
              : 'gagal terhubung';
        attemptErrors.push(`Fonnte: ${msg}`);
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!deliveredProvider && hasMeta) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8_000);
      try {
        const result = await sendViaMetaCloud({
          accessToken: metaToken,
          phoneNumberId: metaPhoneId,
          templateName: metaTemplate || undefined,
          phone,
          code,
          message,
          signal: controller.signal,
        });
        if (result.ok) {
          deliveredProvider = 'meta';
        } else {
          attemptErrors.push(`Meta: ${result.error || 'gagal mengirim'}`);
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'AbortError'
            ? 'waktu habis (8 detik)'
            : err instanceof Error
              ? err.message
              : 'gagal terhubung';
        attemptErrors.push(`Meta: ${msg}`);
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!deliveredProvider) {
      sendJson(res, 502, {
        code: 'WHATSAPP_SEND_FAILED',
        error:
          attemptErrors.length > 0
            ? `Gagal mengirim OTP WhatsApp (${attemptErrors.join(' | ')}).`
            : 'Gagal mengirim kode OTP ke WhatsApp.',
      });
      return;
    }

    sendJson(res, 200, {
      sent: true,
      phone,
      provider: deliveredProvider,
      otpToken: token,
      expiresAt,
    });
    return;
  }

  if (action === 'verify') {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const otpToken = typeof body.otpToken === 'string' ? body.otpToken.trim() : '';

    if (!isValidOtpCode(code)) {
      sendJson(res, 400, { error: 'Masukkan 6 digit kode OTP WhatsApp yang valid.' });
      return;
    }

    const verified = verifySignedOtpToken({
      email: tokenKey,
      code,
      token: otpToken,
      secret: signingSecret,
    });

    if (!verified.ok) {
      const msg =
        verified.reason === 'expired'
          ? 'Kode OTP WhatsApp sudah kedaluwarsa. Silakan kirim ulang kode baru.'
          : verified.reason === 'mismatch'
            ? 'Kode OTP tidak cocok. Periksa kembali pesan WhatsApp Anda.'
            : 'Token OTP tidak valid. Silakan kirim ulang kode baru.';
      sendJson(res, 400, { error: msg, reason: verified.reason });
      return;
    }

    sendJson(res, 200, { verified: true, phone });
    return;
  }

  sendJson(res, 400, { error: 'Aksi OTP tidak dikenal. Gunakan "send" atau "verify".' });
}
