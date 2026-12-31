import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  isPrivateOrBlockedIp,
  normalizeDashboardDataUrl,
  validatePublicFetchUrl,
} from './src/utils/urlSafety.ts';
import {
  buildOtpEmailHtml,
  createSignedOtpToken,
  generateSecureOtpCode,
  isValidOtpCode,
  isValidOtpEmail,
  normalizeOtpEmail,
  verifySignedOtpToken,
} from './src/utils/otpToken.ts';
import {
  buildWhatsAppOtpMessage,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  toWhatsAppOtpTokenKey,
} from './src/utils/whatsappPhone.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_REDIRECTS = 3;
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB max feed size
const FETCH_TIMEOUT_MS = 10_000;

async function assertPublicDnsResolution(hostname: string): Promise<void> {
  const cleanHost = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (isPrivateOrBlockedIp(cleanHost)) {
    throw new Error('Alamat jaringan lokal atau privat tidak diizinkan.');
  }
  const records = await dns.lookup(cleanHost, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error('Domain tujuan tidak dapat ditemukan.');
  }
  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error('Domain tujuan mengarah ke alamat privat yang tidak diizinkan.');
    }
  }
}

async function readResponseWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const declaredLen = Number(response.headers.get('content-length') || '0');
  if (declaredLen > maxBytes) {
    throw new Error('Ukuran data melebihi batas maksimal 2 MB.');
  }
  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('Ukuran data melebihi batas maksimal 2 MB.');
    }
    return Buffer.from(ab);
  }
  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Ukuran data melebihi batas maksimal 2 MB.');
      }
      chunks.push(Buffer.from(value));
    }
  }
  return Buffer.concat(chunks);
}

async function fetchPublicDataSafely(initialUrl: string): Promise<{
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
}> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = validatePublicFetchUrl(currentUrl);
    if (!check.ok || !check.url) {
      throw new Error(check.error || 'URL tidak valid.');
    }

    await assertPublicDnsResolution(check.url.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept:
            'application/json, text/csv, text/tab-separated-values, text/plain, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel;q=0.9, */*;q=0.1',
          'User-Agent': 'MyNotify-DashboardSync/1.0',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc) {
        throw new Error('Redirect dari server tujuan tidak lengkap.');
      }
      const resolvedNext = new URL(loc, check.url).toString();
      if (resolvedNext.includes('accounts.google.com')) {
        throw new Error(
          'Google Sheets ini masih privat. Ubah akses menjadi "Siapa saja yang memiliki link" atau Publikasikan ke web sebagai CSV.'
        );
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error('Terlalu banyak pengalihan (redirect) dari link tujuan.');
      }
      currentUrl = resolvedNext;
      continue;
    }

    if (!response.ok) {
      throw new Error(
        `Server tujuan menolak permintaan (status ${response.status}). Pastikan link bersifat publik.`
      );
    }

    const buffer = await readResponseWithLimit(response, MAX_BYTES);
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    return {
      finalUrl: check.url.toString(),
      contentType,
      buffer,
    };
  }

  throw new Error('Gagal mengambil data dari link tujuan.');
}

function detectSourceType(
  contentType: string,
  url: string,
  kind: string,
  sampleText: string
): 'csv' | 'json' | 'xlsx' | 'html' {
  const lowerUrl = url.toLowerCase();
  if (
    kind === 'xlsx' ||
    contentType.includes('spreadsheetml') ||
    contentType.includes('ms-excel') ||
    lowerUrl.endsWith('.xlsx') ||
    lowerUrl.endsWith('.xls')
  ) {
    return 'xlsx';
  }
  if (contentType.includes('text/html') || /^\s*<!doctype html|^\s*<html/i.test(sampleText)) {
    return 'html';
  }
  if (
    kind === 'json' ||
    contentType.includes('application/json') ||
    contentType.includes('+json') ||
    /^\s*[\[{]/.test(sampleText)
  ) {
    return 'json';
  }
  return 'csv';
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const fonnteConfigured = Boolean((process.env.FONNTE_TOKEN || '').trim());
    const metaConfigured = Boolean(
      (process.env.WHATSAPP_ACCESS_TOKEN || '').trim() &&
        (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'MyNotify API',
      otpConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      whatsappOtpConfigured: fonnteConfigured || metaConfigured,
      whatsappProviders: {
        fonnte: fonnteConfigured,
        meta: metaConfigured,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/dashboard-feed', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Masukkan link data dashboard terlebih dahulu.' });
      return;
    }
    if (rawUrl.length > 2048) {
      res.status(400).json({ error: 'Link terlalu panjang (maksimal 2048 karakter).' });
      return;
    }

    const normalized = normalizeDashboardDataUrl(rawUrl);
    if (!normalized.ok || !normalized.normalizedUrl) {
      res.status(400).json({ error: normalized.error || 'Format link tidak valid.' });
      return;
    }

    const publicCheck = validatePublicFetchUrl(normalized.normalizedUrl);
    if (!publicCheck.ok) {
      res.status(400).json({ error: publicCheck.error || 'URL tidak diizinkan.' });
      return;
    }

    try {
      const { finalUrl, contentType, buffer } = await fetchPublicDataSafely(
        normalized.normalizedUrl
      );
      const sampleText = buffer.subarray(0, 512).toString('utf8');
      const sourceType = detectSourceType(contentType, finalUrl, normalized.kind, sampleText);

      if (sourceType === 'html') {
        res.status(422).json({
          error:
            normalized.kind === 'sheets'
              ? 'Google Sheets belum dibuka untuk umum. Atur akses menjadi "Siapa saja yang memiliki link" atau gunakan Publikasikan ke web (CSV).'
              : 'Link ini mengembalikan halaman web (HTML), bukan data CSV/JSON/Excel. Gunakan mode "Tampilan Web" atau link export data langsung.',
        });
        return;
      }

      const fetchedAt = new Date().toISOString();
      if (sourceType === 'xlsx') {
        res.json({
          sourceType: 'xlsx',
          normalizedUrl: normalized.normalizedUrl,
          finalUrl,
          contentType,
          base64: buffer.toString('base64'),
          fetchedAt,
        });
        return;
      }

      res.json({
        sourceType,
        normalizedUrl: normalized.normalizedUrl,
        finalUrl,
        contentType,
        text: buffer.toString('utf8'),
        fetchedAt,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Permintaan ke link melebihi batas waktu 10 detik.'
          : err instanceof Error
            ? err.message
            : 'Gagal memuat data dari link.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/auth-otp', async (req, res) => {
    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    const signingSecret = (process.env.OTP_SIGNING_SECRET || resendApiKey).trim();
    const fromEmail = (process.env.OTP_FROM_EMAIL || 'MyNotify <onboarding@resend.dev>').trim();

    if (!resendApiKey || !signingSecret) {
      res.status(503).json({
        code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
        error: 'Layanan pengiriman email OTP (RESEND_API_KEY) belum dikonfigurasi di server.',
      });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
    const email = normalizeOtpEmail(typeof req.body?.email === 'string' ? req.body.email : '');
    if (!isValidOtpEmail(email)) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }

    if (action === 'send') {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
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
          res.status(isSandboxBlock ? 403 : 502).json({
            code: isSandboxBlock ? 'EMAIL_DOMAIN_NOT_VERIFIED' : 'EMAIL_SEND_FAILED',
            error: isSandboxBlock
              ? 'Pengirim Resend masih mode sandbox (onboarding@resend.dev), sehingga hanya bisa mengirim ke email pemilik akun Resend. Verifikasi domain di Resend atau gunakan link verifikasi email Firebase yang gratis untuk semua email.'
              : detail
                ? `Gagal mengirim email OTP: ${detail}`
                : `Server email menolak pengiriman OTP (status ${response.status}).`,
          });
          return;
        }

        res.status(200).json({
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
        res.status(502).json({
          code: 'EMAIL_SEND_FAILED',
          error: msg,
        });
      } finally {
        clearTimeout(timeout);
      }
      return;
    }

    if (action === 'verify') {
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      const otpToken = typeof req.body?.otpToken === 'string' ? req.body.otpToken.trim() : '';

      if (!isValidOtpCode(code)) {
        res.status(400).json({ error: 'Masukkan 6 digit kode OTP yang valid.' });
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
        res.status(400).json({ error: msg, reason: verified.reason });
        return;
      }

      res.status(200).json({ verified: true, email });
      return;
    }

    res.status(400).json({ error: 'Aksi OTP tidak dikenal. Gunakan "send" atau "verify".' });
  });

  app.post('/api/auth-whatsapp-otp', async (req, res) => {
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
      res.status(503).json({
        code: 'WHATSAPP_PROVIDER_NOT_CONFIGURED',
        error:
          'Gateway WhatsApp OTP belum dikonfigurasi di server. Tambahkan FONNTE_TOKEN (atau WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID) di Environment Variables.',
      });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
    const phone = normalizeWhatsAppNumber(typeof req.body?.phone === 'string' ? req.body.phone : '');
    if (!isValidWhatsAppNumber(phone)) {
      res.status(400).json({
        error: 'Format nomor WhatsApp tidak valid. Gunakan nomor aktif (contoh: 081234567890).',
      });
      return;
    }

    const tokenKey = toWhatsAppOtpTokenKey(phone);

    if (action === 'send') {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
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
          const response = await fetch('https://api.fonnte.com/send', {
            method: 'POST',
            signal: controller.signal,
            headers: {
              Authorization: fonnteToken,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              target: phone,
              message,
              countryCode: '62',
            }),
          });
          const data = (await response.json().catch(() => ({}))) as {
            status?: boolean;
            reason?: string;
            detail?: string;
          };
          if (response.ok && data.status !== false) {
            deliveredProvider = 'fonnte';
          } else {
            attemptErrors.push(
              `Fonnte: ${data.reason || data.detail || `status ${response.status}`}`
            );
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
          const payload = metaTemplate
            ? {
                messaging_product: 'whatsapp',
                to: phone,
                type: 'template',
                template: {
                  name: metaTemplate,
                  language: { code: 'id' },
                  components: [
                    {
                      type: 'body',
                      parameters: [{ type: 'text', text: code }],
                    },
                  ],
                },
              }
            : {
                messaging_product: 'whatsapp',
                to: phone,
                type: 'text',
                text: { body: message },
              };
          const response = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(metaPhoneId)}/messages`,
            {
              method: 'POST',
              signal: controller.signal,
              headers: {
                Authorization: `Bearer ${metaToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            }
          );
          const data = (await response.json().catch(() => ({}))) as {
            error?: { message?: string };
          };
          if (response.ok) {
            deliveredProvider = 'meta';
          } else {
            attemptErrors.push(
              `Meta: ${data.error?.message || `status ${response.status}`}`
            );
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
        res.status(502).json({
          code: 'WHATSAPP_SEND_FAILED',
          error:
            attemptErrors.length > 0
              ? `Gagal mengirim OTP WhatsApp (${attemptErrors.join(' | ')}).`
              : 'Gagal mengirim kode OTP ke WhatsApp.',
        });
        return;
      }

      res.status(200).json({
        sent: true,
        phone,
        provider: deliveredProvider,
        otpToken: token,
        expiresAt,
      });
      return;
    }

    if (action === 'verify') {
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      const otpToken = typeof req.body?.otpToken === 'string' ? req.body.otpToken.trim() : '';

      if (!isValidOtpCode(code)) {
        res.status(400).json({ error: 'Masukkan 6 digit kode OTP WhatsApp yang valid.' });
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
        res.status(400).json({ error: msg, reason: verified.reason });
        return;
      }

      res.status(200).json({ verified: true, phone });
      return;
    }

    res.status(400).json({ error: 'Aksi OTP tidak dikenal. Gunakan "send" atau "verify".' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-hmr-ws-connect',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return code.replace(
                /let wsTransport = createWebSocketModuleRunnerTransport\([\s\S]*?\}\);/,
                'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
              );
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MyNotify server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
