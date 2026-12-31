import * as XLSX from 'xlsx';
import type {
  DashboardFeedSnapshot,
  DashboardKpiCard,
  OnDutySheetData,
} from '../types/chat';
import { parseOnDutyMatrix } from './onDutyParser';

export const MAX_FEED_ROWS = 500;

export interface DashboardFeedApiResponse {
  sourceType: 'csv' | 'json' | 'xlsx';
  normalizedUrl: string;
  finalUrl?: string;
  contentType?: string;
  text?: string;
  base64?: string;
  fetchedAt: string;
}

function parseLocaleNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Strip currency/percent suffixes and spaces
  const cleaned = trimmed
    .replace(/^(rp|idr)\s*/i, '')
    .replace(/\s*%$/, '')
    .replace(/\s+/g, '');
  if (!cleaned || !/[0-9]/.test(cleaned)) return null;

  // Reject dates/times like 2026-12-29 or 07:00-15:00 or phone IDs with multiple dashes
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned) || /:/.test(cleaned) || /\d-\d/.test(cleaned)) {
    return null;
  }

  let normalized = cleaned;
  // Indonesian thousands separator e.g. 1.250.000 or 1.250,5
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/,/g, '');
  } else if (/^-?\d+,\d+$/.test(normalized)) {
    normalized = normalized.replace(',', '.');
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function formatMetricNumber(value: number, isPercent: boolean): string {
  const rounded = Number.isInteger(value) ? value : Math.round(value * 10) / 10;
  const text = rounded.toLocaleString('id-ID', {
    maximumFractionDigits: 1,
  });
  return isPercent ? `${text}%` : text;
}

export function detectOnDutyColumns(headers: string[]): boolean {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const hasName = norm.some((h) => /nama|name|agent|staff|karyawan|kurir|pic/.test(h));
  const hasShift = norm.some((h) => /shift|kode|duty|jadwal|break|istirahat/.test(h));
  return hasName && hasShift;
}

export function buildDashboardKpis(
  headers: string[],
  rows: string[][],
  totalRowCount: number
): DashboardKpiCard[] {
  const cards: DashboardKpiCard[] = [
    {
      id: 'kpi_total_rows',
      label: 'Total Baris Data',
      value: totalRowCount.toLocaleString('id-ID'),
      hint: `${headers.length} kolom terdeteksi`,
    },
  ];

  // Status breakdown (On Duty / Selesai / Pending / dll.)
  const statusIdx = headers.findIndex((h) =>
    /\b(status|state|kondisi|keterangan)\b/i.test(h)
  );
  if (statusIdx !== -1 && rows.length > 0) {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const val = (row[statusIdx] || '').trim();
      if (!val) continue;
      counts.set(val, (counts.get(val) || 0) + 1);
    }
    const topStatuses = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);
    topStatuses.forEach(([label, count], idx) => {
      cards.push({
        id: `kpi_status_${idx}`,
        label,
        value: count.toLocaleString('id-ID'),
        hint: `Kolom ${headers[statusIdx]}`,
      });
    });
  }

  // Up to 3 numeric/percent column summaries (skipping id/kode/tanggal/no/phone)
  let addedNumeric = 0;
  for (let col = 0; col < headers.length && addedNumeric < 3 && cards.length < 6; col++) {
    const header = headers[col] || '';
    if (/\b(id|no|nomor|kode|code|phone|hp|telp|tanggal|tgl|date|waktu|jam|nik)\b/i.test(header)) {
      continue;
    }
    let sum = 0;
    let validCount = 0;
    let percentCount = 0;
    for (const row of rows) {
      const raw = row[col] || '';
      const num = parseLocaleNumber(raw);
      if (num === null) continue;
      sum += num;
      validCount++;
      if (raw.trim().endsWith('%')) percentCount++;
    }
    if (validCount >= Math.max(1, Math.floor(rows.length * 0.5)) && validCount > 0) {
      const isPercent = percentCount > validCount / 2;
      const isAvgHeader = /^(rata-rata|avg|average)\b/i.test(header);
      const useAverage = isPercent || isAvgHeader;
      const value = useAverage ? sum / validCount : sum;
      cards.push({
        id: `kpi_num_${col}`,
        label: useAverage
          ? isAvgHeader
            ? header
            : `Rata-rata ${header}`
          : /^total\b/i.test(header)
            ? header
            : `Total ${header}`,
        value: formatMetricNumber(value, isPercent),
        hint: `${validCount} nilai numerik`,
      });
      addedNumeric++;
    }
  }

  return cards.slice(0, 6);
}

function normalizeMatrix(rawMatrix: unknown[][]): {
  headers: string[];
  rows: string[][];
  totalRowCount: number;
} {
  const nonEmpty = rawMatrix.filter(
    (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== '')
  );
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [], totalRowCount: 0 };
  }

  const maxCols = nonEmpty.reduce((m, r) => Math.max(m, r.length), 0);
  const rawHeaders = nonEmpty[0];
  const headers: string[] = [];
  for (let i = 0; i < maxCols; i++) {
    const label = String(rawHeaders[i] ?? '').trim();
    headers.push(label || `Kolom ${i + 1}`);
  }

  const dataRows = nonEmpty.slice(1);
  const rows = dataRows.slice(0, MAX_FEED_ROWS).map((row) =>
    headers.map((_, i) => {
      const cell = row[i];
      if (cell === null || cell === undefined) return '';
      return typeof cell === 'object' ? JSON.stringify(cell) : String(cell).trim();
    })
  );

  return {
    headers,
    rows,
    totalRowCount: dataRows.length,
  };
}

function jsonToMatrix(parsed: unknown): unknown[][] {
  let records: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    records = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidateKey = ['data', 'rows', 'items', 'results', 'records', 'values'].find(
      (k) => Array.isArray(obj[k])
    );
    if (candidateKey) {
      records = obj[candidateKey] as unknown[];
    } else {
      // Flat KPI object -> Metrik | Nilai table
      return [
        ['Metrik', 'Nilai'],
        ...Object.entries(obj).map(([k, v]) => [
          k,
          v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''),
        ]),
      ];
    }
  }

  if (!records || records.length === 0) return [];

  // Array of arrays (e.g. Google Sheets JSON values)
  if (Array.isArray(records[0])) {
    return records as unknown[][];
  }

  // Array of objects
  const headerSet = new Set<string>();
  records.forEach((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      Object.keys(item as Record<string, unknown>).forEach((k) => headerSet.add(k));
    }
  });
  const headers = Array.from(headerSet);
  if (headers.length === 0) {
    return [['Nilai'], ...records.map((v) => [String(v ?? '')])];
  }

  return [
    headers,
    ...records.map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return headers.map((h) => {
        const val = rec[h];
        if (val === null || val === undefined) return '';
        return typeof val === 'object' ? JSON.stringify(val) : val;
      });
    }),
  ];
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseDashboardFeedPayload(
  sourceUrl: string,
  payload: DashboardFeedApiResponse
): DashboardFeedSnapshot {
  let rawMatrix: unknown[][] = [];

  if (payload.sourceType === 'json') {
    const parsed = JSON.parse(payload.text || '[]') as unknown;
    rawMatrix = jsonToMatrix(parsed);
  } else if (payload.sourceType === 'xlsx') {
    const bytes = base64ToUint8Array(payload.base64 || '');
    const wb = XLSX.read(bytes, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    if (firstSheet) {
      rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[firstSheet], {
        header: 1,
        defval: '',
        raw: false,
      });
    }
  } else {
    const csvText = (payload.text || '').replace(/^\uFEFF/, '');
    const wb = XLSX.read(csvText, { type: 'string', raw: false });
    const firstSheet = wb.SheetNames[0];
    if (firstSheet) {
      rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[firstSheet], {
        header: 1,
        defval: '',
        raw: false,
      });
    }
  }

  const { headers, rows, totalRowCount } = normalizeMatrix(rawMatrix);
  const kpis = buildDashboardKpis(headers, rows, totalRowCount);
  const hasOnDutyColumns = detectOnDutyColumns(headers);

  return {
    sourceUrl,
    normalizedUrl: payload.normalizedUrl || sourceUrl,
    sourceType: payload.sourceType,
    headers,
    rows,
    totalRowCount,
    kpis,
    fetchedAt: payload.fetchedAt || new Date().toISOString(),
    hasOnDutyColumns,
  };
}

export function buildOnDutyFromFeedSnapshot(
  snapshot: DashboardFeedSnapshot,
  label: string,
  uploadedBy: string
): OnDutySheetData {
  const matrix: unknown[][] = [snapshot.headers, ...snapshot.rows];
  return parseOnDutyMatrix(matrix, label, uploadedBy);
}

export function filterDashboardFeedRows(rows: string[][], query: string): string[][] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const keywords = q.split(/\s+/);
  return rows.filter((row) => {
    const hay = row.join(' ').toLowerCase();
    return keywords.every((kw) => hay.includes(kw));
  });
}

export function exportDashboardFeedXlsx(
  snapshot: DashboardFeedSnapshot,
  roomName: string
): string {
  const safeRoom = roomName
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'Dashboard';
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `Dashboard_${safeRoom}_${dateStamp}.xlsx`;
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([snapshot.headers, ...snapshot.rows]);
  ws['!cols'] = snapshot.headers.map((h) => ({ wch: Math.max(14, Math.min(32, h.length + 6)) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Data Live');
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export async function fetchDashboardFeedFromLink(
  url: string
): Promise<DashboardFeedSnapshot> {
  const apiBase = (import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const response = await fetch(`${apiBase}/api/dashboard-feed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const body = (await response.json().catch(() => ({}))) as Partial<DashboardFeedApiResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || `Gagal mengambil data dari link (status ${response.status}).`);
  }
  if (!body.sourceType) {
    throw new Error('Respons data dari server tidak lengkap.');
  }
  return parseDashboardFeedPayload(url, body as DashboardFeedApiResponse);
}
