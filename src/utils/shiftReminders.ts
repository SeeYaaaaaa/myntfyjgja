import type { ShiftReminder, WfmScheduleData } from '../types/chat';

export function formatAudioDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function computeReminderTriggerMs(reminder: ShiftReminder): number | null {
  if (!reminder.date || !reminder.time) return null;
  const matchDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(reminder.date.trim());
  const matchTime = /^(\d{1,2}):(\d{2})$/.exec(reminder.time.trim());
  if (!matchDate || !matchTime) return null;

  const year = Number(matchDate[1]);
  const month = Number(matchDate[2]) - 1;
  const day = Number(matchDate[3]);
  const hour = Number(matchTime[1]);
  const minute = Number(matchTime[2]);
  if (hour > 23 || minute > 59) return null;

  const shiftMs = new Date(year, month, day, hour, minute, 0, 0).getTime();
  if (!Number.isFinite(shiftMs)) return null;
  const leadMs = Math.max(0, reminder.leadMinutes || 0) * 60_000;
  return shiftMs - leadMs;
}

export function getDueReminders(
  reminders: ShiftReminder[],
  nowMs: number
): ShiftReminder[] {
  const maxStaleMs = 12 * 60 * 60_000;
  return reminders.filter((r) => {
    if (!r.enabled || r.notifiedAt) return false;
    const triggerMs = computeReminderTriggerMs(r);
    if (triggerMs === null) return false;
    return nowMs >= triggerMs && nowMs - triggerMs <= maxStaleMs;
  });
}

export function getReminderCountdownLabel(
  reminder: ShiftReminder,
  nowMs: number
): string {
  if (reminder.notifiedAt) return 'Sudah diingatkan';
  const triggerMs = computeReminderTriggerMs(reminder);
  if (triggerMs === null) return 'Jadwal tidak valid';

  const shiftMs = triggerMs + Math.max(0, reminder.leadMinutes || 0) * 60_000;
  const diffToShiftMin = Math.round((shiftMs - nowMs) / 60_000);
  if (diffToShiftMin < -60) return 'Selesai';
  if (diffToShiftMin <= 0) return 'Sedang berlangsung';
  if (diffToShiftMin < 60) return `${diffToShiftMin} mnt lagi`;
  const hours = Math.floor(diffToShiftMin / 60);
  if (hours < 24) return `${hours} jam lagi`;
  const days = Math.floor(hours / 24);
  return `${days} hari lagi`;
}

function normalizeDateCell(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const d = dmy[1].padStart(2, '0');
    const m = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${m}-${d}`;
  }
  return null;
}

function normalizeTimeCell(raw: string): string | null {
  const match = /(\d{1,2})[:.](\d{2})/.exec(raw);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function extractShiftRowsToReminders(
  schedule: WfmScheduleData,
  roomId: string,
  roomName: string,
  defaultLeadMinutes = 30
): ShiftReminder[] {
  const headersLower = schedule.headers.map((h) => h.toLowerCase());
  const nameIdx = headersLower.findIndex((h) =>
    /(nama|name|karyawan|staff|kurir|agen|pic)/.test(h)
  );
  const dateIdx = headersLower.findIndex((h) =>
    /(tanggal|tgl|date|hari)/.test(h)
  );
  const timeIdx = headersLower.findIndex((h) =>
    /(jam|waktu|mulai|start|time|shift)/.test(h)
  );

  if (dateIdx === -1 || timeIdx === -1) return [];

  const today = new Date();
  const fallbackDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const created: ShiftReminder[] = [];
  schedule.rows.slice(0, 50).forEach((row, idx) => {
    const dateVal = normalizeDateCell(row[dateIdx] || '') || fallbackDate;
    const timeVal = normalizeTimeCell(row[timeIdx] || '');
    if (!timeVal) return;
    const namePart = nameIdx !== -1 ? (row[nameIdx] || '').trim() : '';
    const shiftLabel = (row[timeIdx] || '').trim();
    const title = namePart
      ? `Shift ${namePart} (${shiftLabel})`
      : `Shift ${shiftLabel}`;
    created.push({
      id: `rem_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      title: title.slice(0, 80),
      date: dateVal,
      time: timeVal,
      leadMinutes: defaultLeadMinutes,
      roomId,
      roomName,
      enabled: true,
    });
  });

  return created;
}
