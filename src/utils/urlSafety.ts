export type DashboardLinkKind = 'sheets' | 'csv' | 'xlsx' | 'json' | 'embed';

export interface NormalizedDashboardLink {
  ok: boolean;
  originalUrl: string;
  normalizedUrl: string;
  kind: DashboardLinkKind;
  error?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  '0.0.0.0',
]);

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice('::ffff:'.length);
    if (parseIpv4(mapped)) {
      return isPrivateOrBlockedIp(mapped);
    }
  }

  const ipv4 = parseIpv4(clean);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 192 && b === 0 && ipv4[2] === 2) return true; // TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  // IPv6 checks
  if (clean === '::' || clean === '::1') return true;
  if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // fc00::/7 ULA
  if (/^fe[89ab]/.test(clean)) return true; // fe80::/10 link-local
  if (clean.startsWith('ff')) return true; // multicast
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!lower) return true;
  if (BLOCKED_HOSTNAMES.has(lower)) return true;
  if (lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  if (isPrivateOrBlockedIp(lower)) return true;
  return false;
}

export function validatePublicFetchUrl(raw: string): { ok: boolean; url?: URL; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'URL tidak boleh kosong.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Format URL tidak valid.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Hanya protokol http:// atau https:// yang diizinkan.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URL dengan kredensial tertanam tidak diizinkan.' };
  }
  if (isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: 'Alamat lokal atau jaringan privat tidak diizinkan.' };
  }
  return { ok: true, url: parsed };
}

/**
 * Mengubah link Google Sheets / CSV / Excel / JSON menjadi endpoint data langsung
 * yang dapat ditarik oleh dashboard MyNotify.
 */
export function normalizeDashboardDataUrl(raw: string): NormalizedDashboardLink {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: true,
      originalUrl: '',
      normalizedUrl: '',
      kind: 'embed',
    };
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return {
      ok: false,
      originalUrl: trimmed,
      normalizedUrl: '',
      kind: 'embed',
      error: 'Hanya URL http:// atau https:// yang didukung.',
    };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      originalUrl: trimmed,
      normalizedUrl: '',
      kind: 'embed',
      error: 'Gunakan URL valid dengan awalan http:// atau https://',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      originalUrl: trimmed,
      normalizedUrl: '',
      kind: 'embed',
      error: 'Hanya URL http:// atau https:// yang didukung.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // 1. Google Sheets detection & CSV export normalization
  if (host === 'docs.google.com' && path.includes('/spreadsheets/')) {
    // Already direct CSV/TSV export
    if (
      parsed.searchParams.get('format') === 'csv' ||
      parsed.searchParams.get('output') === 'csv' ||
      parsed.searchParams.get('tqx')?.toLowerCase().includes('out:csv')
    ) {
      return {
        ok: true,
        originalUrl: trimmed,
        normalizedUrl: parsed.toString(),
        kind: 'sheets',
      };
    }

    // Published sheet: /spreadsheets/d/e/<PUB_ID>/pubhtml or /pub
    const pubMatch = path.match(/\/spreadsheets\/d\/e\/([A-Za-z0-9_-]+)/);
    if (pubMatch) {
      const pubId = pubMatch[1];
      const gid = parsed.searchParams.get('gid') || '0';
      const url = new URL(`https://docs.google.com/spreadsheets/d/e/${pubId}/pub`);
      url.searchParams.set('output', 'csv');
      if (gid && parsed.searchParams.get('single') === 'true') {
        url.searchParams.set('single', 'true');
        url.searchParams.set('gid', gid);
      }
      return {
        ok: true,
        originalUrl: trimmed,
        normalizedUrl: url.toString(),
        kind: 'sheets',
      };
    }

    // Standard shared sheet: /spreadsheets/d/<ID>/edit#gid=<GID>
    const docMatch = path.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
    if (docMatch) {
      const sheetId = docMatch[1];
      const hashGid = parsed.hash.match(/gid=(\d+)/)?.[1];
      const gid = parsed.searchParams.get('gid') || hashGid || '0';
      const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${encodeURIComponent(gid)}`;
      return {
        ok: true,
        originalUrl: trimmed,
        normalizedUrl: url,
        kind: 'sheets',
      };
    }
  }

  // 2. Direct Excel files (.xlsx, .xls)
  const lowerPath = path.toLowerCase();
  if (lowerPath.endsWith('.xlsx') || lowerPath.endsWith('.xls')) {
    return {
      ok: true,
      originalUrl: trimmed,
      normalizedUrl: parsed.toString(),
      kind: 'xlsx',
    };
  }

  // 3. Direct CSV / TSV files
  if (
    lowerPath.endsWith('.csv') ||
    lowerPath.endsWith('.tsv') ||
    parsed.searchParams.get('format')?.toLowerCase() === 'csv' ||
    parsed.searchParams.get('output')?.toLowerCase() === 'csv'
  ) {
    return {
      ok: true,
      originalUrl: trimmed,
      normalizedUrl: parsed.toString(),
      kind: 'csv',
    };
  }

  // 4. Direct JSON API endpoints
  if (
    lowerPath.endsWith('.json') ||
    parsed.searchParams.get('format')?.toLowerCase() === 'json' ||
    parsed.searchParams.get('output')?.toLowerCase() === 'json'
  ) {
    return {
      ok: true,
      originalUrl: trimmed,
      normalizedUrl: parsed.toString(),
      kind: 'json',
    };
  }

  // 5. Looker Studio / Power BI / Grafana / web dashboard embeds
  return {
    ok: true,
    originalUrl: trimmed,
    normalizedUrl: parsed.toString(),
    kind: 'embed',
  };
}

export function isFetchableDataKind(kind: DashboardLinkKind): boolean {
  return kind === 'sheets' || kind === 'csv' || kind === 'xlsx' || kind === 'json';
}
