import * as XLSX from 'xlsx';
import type {
  ChatRoom,
  ShiftReminder,
  WfmScheduleData,
  WfmScheduleMap,
} from '../types/chat';

export function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'mynotify';
}

export function buildChatReportRows(chat: ChatRoom): Array<Record<string, string>> {
  return chat.messages.map((m, idx) => ({
    No: String(idx + 1),
    Waktu: m.time || '-',
    TanggalKirim: m.sentAt ? m.sentAt.slice(0, 19).replace('T', ' ') : '-',
    Pengirim: m.senderName,
    Tipe:
      m.type === 'audio'
        ? 'Pesan Suara'
        : m.type === 'file'
          ? 'Lampiran'
          : 'Teks',
    Pesan:
      m.type === 'audio'
        ? `[Pesan Suara${m.audioDurationSec ? ` ${m.audioDurationSec}d` : ''}] ${m.fileName || ''}`.trim()
        : m.type === 'file'
          ? `${m.fileName || 'File'}${m.text ? ` — ${m.text}` : ''}`
          : m.text,
    DibacaOleh: String((m.readBy || []).length),
    Diedit: m.edited ? 'Ya' : 'Tidak',
  }));
}

export function exportChatReportXlsx(
  chat: ChatRoom,
  schedule?: WfmScheduleData | null
): string {
  const wb = XLSX.utils.book_new();
  const msgRows = buildChatReportRows(chat);
  const wsMsgs = XLSX.utils.json_to_sheet(
    msgRows.length > 0
      ? msgRows
      : [{ Info: `Belum ada pesan di ${chat.name}` }]
  );
  XLSX.utils.book_append_sheet(wb, wsMsgs, 'Pesan');

  const attachmentRows = chat.messages
    .filter((m) => m.type === 'file' || m.type === 'audio')
    .map((m, idx) => ({
      No: String(idx + 1),
      Tipe: m.type === 'audio' ? 'Pesan Suara' : 'Lampiran',
      NamaBerkas: m.fileName || '-',
      Pengirim: m.senderName,
      Waktu: m.time || '-',
    }));
  const wsFiles = XLSX.utils.json_to_sheet(
    attachmentRows.length > 0
      ? attachmentRows
      : [{ Info: 'Belum ada lampiran atau pesan suara' }]
  );
  XLSX.utils.book_append_sheet(wb, wsFiles, 'Lampiran');

  if (schedule && schedule.headers.length > 0) {
    const wsSched = XLSX.utils.aoa_to_sheet([schedule.headers, ...schedule.rows]);
    XLSX.utils.book_append_sheet(wb, wsSched, 'Schedule');
  }

  const fileName = `laporan-${sanitizeFilename(chat.name)}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export function exportScheduleXlsx(
  chatName: string,
  schedule: WfmScheduleData
): string {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([schedule.headers, ...schedule.rows]);
  XLSX.utils.book_append_sheet(wb, ws, 'Schedule');
  const fileName = `schedule-${sanitizeFilename(chatName)}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export function exportWorkspaceSummaryXlsx(
  chats: ChatRoom[],
  schedules: WfmScheduleMap,
  reminders: ShiftReminder[]
): string {
  const wb = XLSX.utils.book_new();

  const summaryRows = chats.map((c, idx) => ({
    No: String(idx + 1),
    Ruang: c.name,
    Tipe: c.type,
    TotalPesan: String(c.messages.length),
    TotalLampiran: String(
      c.messages.filter((m) => m.type === 'file' || m.type === 'audio').length
    ),
    PunyaSchedule: schedules[c.id] ? 'Ya' : 'Tidak',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      summaryRows.length > 0 ? summaryRows : [{ Info: 'Tidak ada ruang obrolan' }]
    ),
    'Ringkasan'
  );

  const allMsgs = chats.flatMap((c) =>
    buildChatReportRows(c).map((row) => ({ Ruang: c.name, ...row }))
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      allMsgs.length > 0 ? allMsgs : [{ Info: 'Belum ada pesan' }]
    ),
    'Semua Pesan'
  );

  const reminderRows = reminders.map((r, idx) => ({
    No: String(idx + 1),
    Shift: r.title,
    Tanggal: r.date,
    Jam: r.time,
    IngatkanMenitSebelumnya: String(r.leadMinutes),
    Ruang: r.roomName || '-',
    Aktif: r.enabled ? 'Ya' : 'Tidak',
    Status: r.notifiedAt ? 'Sudah diingatkan' : 'Menunggu',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      reminderRows.length > 0
        ? reminderRows
        : [{ Info: 'Belum ada pengingat shift' }]
    ),
    'Pengingat Shift'
  );

  const fileName = `laporan-mynotify-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
