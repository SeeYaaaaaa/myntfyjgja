import dns from 'node:dns/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  isPrivateOrBlockedIp,
  normalizeDashboardDataUrl,
  validatePublicFetchUrl,
} from '../src/utils/urlSafety.js';

const MAX_REDIRECTS = 3;
const MAX_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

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
    if (total > 64 * 1024) break;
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Gunakan metode POST.' });
    return;
  }

  const body = await readBodyJson(req);
  const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    sendJson(res, 400, { error: 'Masukkan link data dashboard terlebih dahulu.' });
    return;
  }
  if (rawUrl.length > 2048) {
    sendJson(res, 400, { error: 'Link terlalu panjang (maksimal 2048 karakter).' });
    return;
  }

  const normalized = normalizeDashboardDataUrl(rawUrl);
  if (!normalized.ok || !normalized.normalizedUrl) {
    sendJson(res, 400, { error: normalized.error || 'Format link tidak valid.' });
    return;
  }

  const publicCheck = validatePublicFetchUrl(normalized.normalizedUrl);
  if (!publicCheck.ok) {
    sendJson(res, 400, { error: publicCheck.error || 'URL tidak diizinkan.' });
    return;
  }

  try {
    const { finalUrl, contentType, buffer } = await fetchPublicDataSafely(
      normalized.normalizedUrl
    );
    const sampleText = buffer.subarray(0, 512).toString('utf8');
    const sourceType = detectSourceType(contentType, finalUrl, normalized.kind, sampleText);

    if (sourceType === 'html') {
      sendJson(res, 422, {
        error:
          normalized.kind === 'sheets'
            ? 'Google Sheets belum dibuka untuk umum. Atur akses menjadi "Siapa saja yang memiliki link" atau gunakan Publikasikan ke web (CSV).'
            : 'Link ini mengembalikan halaman web (HTML), bukan data CSV/JSON/Excel.',
      });
      return;
    }

    const fetchedAt = new Date().toISOString();
    if (sourceType === 'xlsx') {
      sendJson(res, 200, {
        sourceType: 'xlsx',
        normalizedUrl: normalized.normalizedUrl,
        finalUrl,
        contentType,
        base64: buffer.toString('base64'),
        fetchedAt,
      });
      return;
    }

    sendJson(res, 200, {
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
    sendJson(res, 502, { error: msg });
  }
}
