import * as XLSX from 'xlsx';
import type { ChatRoom, OnDutyAgent, OnDutySheetData, User } from '../types/chat';
import { isMainAdmin } from './chatLogic';

export interface TeamDashboardItem {
  chat: ChatRoom;
  dashboardUrl: string;
}

/**
 * Menentukan apakah seorang user berhak melihat dashboard milik ruang/tim tertentu.
 * DM tidak termasuk dashboard tim. Channel terbuka untuk semua user;
 * grup hanya tampil bagi anggotanya (atau Main Admin).
 */
export function isUserMemberOfRoom(room: ChatRoom, user: User | null | undefined): boolean {
  if (!user || room.type === 'dm') return false;
  if (isMainAdmin(user)) return true;
  if (room.type === 'channel') return true;
  return Array.isArray(room.members) && room.members.includes(user.id);
}

export function getUserTeamDashboards(
  chats: ChatRoom[],
  dashboardLinks: Record<string, string>,
  user: User | null | undefined
): TeamDashboardItem[] {
  if (!user) return [];
  return chats
    .filter((room) => isUserMemberOfRoom(room, user))
    .map((chat) => ({
      chat,
      dashboardUrl: dashboardLinks[chat.id] || '',
    }));
}

const OFF_PATTERN = /\b(off|libur|cuti|sakit|izin|absen|alpa)\b/i;

function normalizeHeader(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function findColumnIndex(headers: string[], patterns: RegExp[], exclude: number[] = []): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h, i) => !exclude.includes(i) && h !== '' && pat.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function cleanCell(value: unknown): string {
  return String(value ?? '').trim();
}

/**
 * Mem-parsing matriks baris hasil pembacaan Excel (.xlsx/.xls/.csv) menjadi daftar Agent On Duty.
 * Mendukung berbagai variasi nama kolom Bahasa Indonesia maupun Inggris.
 */
export function parseOnDutyMatrix(
  matrix: unknown[][],
  fileName: string,
  uploadedBy: string
): OnDutySheetData {
  const nonEmptyRows = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => cleanCell(cell) !== '')
  );

  if (nonEmptyRows.length === 0) {
    return {
      fileName,
      uploadedAt: new Date().toLocaleString('id-ID'),
      uploadedBy,
      agents: [],
    };
  }

  // Temukan baris header di 10 baris pertama
  let headerRowIdx = 0;
  let bestScore = -1;
  const searchLimit = Math.min(nonEmptyRows.length, 10);
  for (let i = 0; i < searchLimit; i++) {
    const normalized = nonEmptyRows[i].map(normalizeHeader);
    let score = 0;
    if (normalized.some((h) => /nama|name|agent|staff|karyawan|pic|kurir/.test(h))) score += 3;
    if (normalized.some((h) => /shift|kode|duty|jadwal/.test(h))) score += 3;
    if (normalized.some((h) => /break|istirahat|rest/.test(h))) score += 2;
    if (normalized.some((h) => /tim|team|divisi|dept|unit|group|grup/.test(h))) score += 2;
    if (normalized.some((h) => /jam|waktu|hour/.test(h))) score += 1;
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const headers = nonEmptyRows[headerRowIdx].map(normalizeHeader);
  const used: number[] = [];

  const nameIdx = findColumnIndex(
    headers,
    [/\b(nama agent|nama staff|nama karyawan|nama|agent name|name|agent|staff|karyawan|pic|kurir)\b/],
    used
  );
  if (nameIdx !== -1) used.push(nameIdx);

  const teamIdx = findColumnIndex(
    headers,
    [/\b(tim|team|divisi|departemen|dept|unit|group|grup|area)\b/],
    used
  );
  if (teamIdx !== -1) used.push(teamIdx);

  const breakIdx = findColumnIndex(
    headers,
    [
      /\b(jam break|waktu break|break time|jam istirahat|istirahat|break 1|break1|break)\b/,
      /\b(rest|jeda)\b/,
    ],
    used
  );
  if (breakIdx !== -1) used.push(breakIdx);

  const break2Idx = findColumnIndex(
    headers,
    [/\b(break 2|break2|istirahat 2)\b/],
    used
  );
  if (break2Idx !== -1) used.push(break2Idx);

  const shiftHoursIdx = findColumnIndex(
    headers,
    [
      /\b(jam duty|jam shift|jam kerja|jam masuk|duty hours|shift hours|working hours|waktu kerja|jam|waktu)\b/,
    ],
    used
  );
  if (shiftHoursIdx !== -1) used.push(shiftHoursIdx);

  const shiftCodeIdx = findColumnIndex(
    headers,
    [
      /\b(kode shift duty|kode shift|shift code|kode duty|duty code|kode|shift|duty|jadwal)\b/,
    ],
    used
  );
  if (shiftCodeIdx !== -1) used.push(shiftCodeIdx);

  const dateIdx = findColumnIndex(
    headers,
    [/\b(tanggal|tgl|date|hari)\b/],
    used
  );
  if (dateIdx !== -1) used.push(dateIdx);

  const statusIdx = findColumnIndex(
    headers,
    [/\b(status|keterangan|ket|note|catatan)\b/],
    used
  );
  if (statusIdx !== -1) used.push(statusIdx);

  // Fallback jika header tidak terdeteksi sama sekali: anggap urutan kolom standar
  const resolvedNameIdx = nameIdx !== -1 ? nameIdx : 0;
  const resolvedTeamIdx = teamIdx !== -1 ? teamIdx : bestScore <= 0 && headers.length >= 2 ? 1 : -1;
  const resolvedShiftCodeIdx =
    shiftCodeIdx !== -1 ? shiftCodeIdx : bestScore <= 0 && headers.length >= 3 ? 2 : -1;
  const resolvedShiftHoursIdx =
    shiftHoursIdx !== -1 ? shiftHoursIdx : bestScore <= 0 && headers.length >= 4 ? 3 : -1;
  const resolvedBreakIdx =
    breakIdx !== -1 ? breakIdx : bestScore <= 0 && headers.length >= 5 ? 4 : -1;

  const dataRows = nonEmptyRows.slice(headerRowIdx + 1);
  const agents: OnDutyAgent[] = [];

  dataRows.forEach((row, idx) => {
    const name = cleanCell(row[resolvedNameIdx]);
    if (!name) return;

    const team = resolvedTeamIdx !== -1 ? cleanCell(row[resolvedTeamIdx]) : '';
    const shiftCode = resolvedShiftCodeIdx !== -1 ? cleanCell(row[resolvedShiftCodeIdx]) : '';
    const shiftHours = resolvedShiftHoursIdx !== -1 ? cleanCell(row[resolvedShiftHoursIdx]) : '';
    const b1 = resolvedBreakIdx !== -1 ? cleanCell(row[resolvedBreakIdx]) : '';
    const b2 = break2Idx !== -1 ? cleanCell(row[break2Idx]) : '';
    const breakTime = b1 && b2 ? `${b1} • ${b2}` : b1 || b2;
    const date = dateIdx !== -1 ? cleanCell(row[dateIdx]) : '';
    const rawStatus = statusIdx !== -1 ? cleanCell(row[statusIdx]) : '';

    const isOff = OFF_PATTERN.test(shiftCode) || OFF_PATTERN.test(rawStatus);
    const status = rawStatus || (isOff ? 'Off / Libur' : 'On Duty');

    agents.push({
      id: `duty_${idx}_${Date.now().toString(36)}`,
      name,
      team: team || 'Umum',
      shiftCode: shiftCode || (isOff ? 'OFF' : '-'),
      shiftHours: shiftHours || (isOff ? 'Libur' : '-'),
      breakTime: breakTime || '-',
      date,
      status,
      isOff,
    });
  });

  return {
    fileName,
    uploadedAt: new Date().toLocaleString('id-ID'),
    uploadedBy,
    agents,
  };
}

export type OnDutyStatusFilter = 'all' | 'duty' | 'off';

export function filterOnDutyAgents(
  agents: OnDutyAgent[],
  query: string,
  teamFilter: string,
  statusFilter: OnDutyStatusFilter
): OnDutyAgent[] {
  const q = query.trim().toLowerCase();
  return agents.filter((agent) => {
    if (statusFilter === 'duty' && agent.isOff) return false;
    if (statusFilter === 'off' && !agent.isOff) return false;
    if (teamFilter !== 'all' && agent.team.toLowerCase() !== teamFilter.toLowerCase()) {
      return false;
    }
    if (!q) return true;
    const haystack = `${agent.name} ${agent.team} ${agent.shiftCode} ${agent.shiftHours} ${agent.breakTime} ${agent.date} ${agent.status}`.toLowerCase();
    return q.split(/\s+/).every((kw) => haystack.includes(kw));
  });
}

export function getOnDutyTeams(agents: OnDutyAgent[]): string[] {
  const unique = new Set<string>();
  agents.forEach((a) => {
    if (a.team.trim()) unique.add(a.team.trim());
  });
  return Array.from(unique).sort((a, b) => a.localeCompare(b, 'id-ID'));
}

export function filterAgentsForTeamName(agents: OnDutyAgent[], roomName: string): OnDutyAgent[] {
  const lowerRoom = roomName.toLowerCase();
  const matched = agents.filter((a) => {
    const t = a.team.trim().toLowerCase();
    if (!t || t === 'umum') return false;
    return lowerRoom.includes(t) || t.includes(lowerRoom);
  });
  return matched;
}

export function readOnDutyWorkbookFile(file: File, uploadedBy: string): Promise<OnDutySheetData> {
  return file.arrayBuffer().then((buffer) => {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('File Excel kosong atau tidak memiliki sheet.');
    }
    const worksheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      raw: false,
    });
    return parseOnDutyMatrix(matrix, file.name, uploadedBy);
  });
}

export function downloadOnDutyTemplateXlsx(): string {
  const fileName = 'Template_Agent_On_Duty_MyNotify.xlsx';
  const rows = [
    ['Nama Agent', 'Tim', 'Kode Shift Duty', 'Jam Duty', 'Jam Break', 'Tanggal', 'Status'],
    ['Dina Larasati', 'Tim 1 - Pickup & Drop', 'S1-PAGI', '07:00 - 15:00', '11:30 - 12:00', '2026-12-29', 'On Duty'],
    ['Raka Pratama', 'Tim 2 - Sorting Center', 'S2-SIANG', '14:00 - 22:00', '17:30 - 18:00', '2026-12-29', 'On Duty'],
    ['Sinta Wijaya', 'Tim 1 - Pickup & Drop', 'OFF', '-', '-', '2026-12-29', 'Off / Libur'],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'On Duty');
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export function exportOnDutyXlsx(sheet: OnDutySheetData): string {
  const safeDate = new Date().toISOString().slice(0, 10);
  const fileName = `Agent_On_Duty_${safeDate}.xlsx`;
  const rows = [
    ['Nama Agent', 'Tim', 'Kode Shift Duty', 'Jam Duty', 'Jam Break', 'Tanggal', 'Status'],
    ...sheet.agents.map((a) => [
      a.name,
      a.team,
      a.shiftCode,
      a.shiftHours,
      a.breakTime,
      a.date,
      a.status,
    ]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'On Duty');
  XLSX.writeFile(wb, fileName);
  return fileName;
}
