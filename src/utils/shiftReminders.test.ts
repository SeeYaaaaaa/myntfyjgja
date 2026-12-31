import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeReminderTriggerMs,
  extractShiftRowsToReminders,
  formatAudioDuration,
  getDueReminders,
  getReminderCountdownLabel,
} from './shiftReminders.ts';
import { buildChatReportRows, sanitizeFilename } from './reportExport.ts';
import type { ChatRoom, ShiftReminder, WfmScheduleData } from '../types/chat.ts';

test('formatAudioDuration formats seconds into mm:ss', () => {
  assert.equal(formatAudioDuration(0), '0:00');
  assert.equal(formatAudioDuration(7), '0:07');
  assert.equal(formatAudioDuration(65), '1:05');
  assert.equal(formatAudioDuration(-3), '0:00');
});

test('computeReminderTriggerMs subtracts lead minutes accurately', () => {
  const r: ShiftReminder = {
    id: 'r1',
    title: 'Shift Pagi',
    date: '2026-12-29',
    time: '08:00',
    leadMinutes: 30,
    enabled: true,
  };
  const expected = new Date(2026, 11, 29, 7, 30, 0, 0).getTime();
  assert.equal(computeReminderTriggerMs(r), expected);
});

test('getDueReminders returns only enabled un-notified due items within 12h', () => {
  const nowMs = new Date(2026, 11, 29, 7, 45, 0, 0).getTime();
  const list: ShiftReminder[] = [
    { id: 'due', title: 'Due', date: '2026-12-29', time: '08:00', leadMinutes: 30, enabled: true },
    { id: 'disabled', title: 'Off', date: '2026-12-29', time: '08:00', leadMinutes: 30, enabled: false },
    { id: 'done', title: 'Done', date: '2026-12-29', time: '08:00', leadMinutes: 30, enabled: true, notifiedAt: 'x' },
    { id: 'future', title: 'Future', date: '2026-12-29', time: '14:00', leadMinutes: 15, enabled: true },
    { id: 'stale', title: 'Stale', date: '2026-12-27', time: '08:00', leadMinutes: 0, enabled: true },
  ];
  assert.deepEqual(
    getDueReminders(list, nowMs).map((r) => r.id),
    ['due']
  );
});

test('getReminderCountdownLabel reports friendly Indonesian labels', () => {
  const nowMs = new Date(2026, 11, 29, 7, 30, 0, 0).getTime();
  assert.equal(
    getReminderCountdownLabel(
      { id: '1', title: 'A', date: '2026-12-29', time: '08:00', leadMinutes: 15, enabled: true },
      nowMs
    ),
    '30 mnt lagi'
  );
  assert.equal(
    getReminderCountdownLabel(
      { id: '2', title: 'B', date: '2026-12-29', time: '08:00', leadMinutes: 0, enabled: true, notifiedAt: 'ok' },
      nowMs
    ),
    'Sudah diingatkan'
  );
});

test('extractShiftRowsToReminders parses schedule columns safely', () => {
  const sched: WfmScheduleData = {
    fileName: 'jadwal.xlsx',
    uploadedAt: '29 Des 2026',
    uploadedBy: 'Admin',
    headers: ['Nama Staff', 'Tanggal', 'Jam Shift'],
    rows: [
      ['Raka', '30/12/2026', '08:00 - 16:00'],
      ['Dina', '2026-12-31', '14.30'],
      ['Kosong', '2026-12-31', 'Libur'],
    ],
  };
  const out = extractShiftRowsToReminders(sched, 'grp_tim1', 'Tim 1', 15);
  assert.equal(out.length, 2);
  assert.equal(out[0].date, '2026-12-30');
  assert.equal(out[0].time, '08:00');
  assert.equal(out[0].leadMinutes, 15);
  assert.equal(out[1].date, '2026-12-31');
  assert.equal(out[1].time, '14:30');
});

test('sanitizeFilename and buildChatReportRows handle audio voice notes', () => {
  assert.equal(sanitizeFilename('Tim 1 - Pickup & Drop!'), 'tim-1-pickup-drop');
  const room: ChatRoom = {
    id: 'grp_1',
    name: 'Tim 1',
    type: 'group',
    messages: [
      {
        id: 'm1',
        senderId: 'u1',
        senderName: 'Raka',
        text: 'Halo',
        time: '09:00',
        sentAt: '2026-12-29T09:00:00.000Z',
        readBy: ['u1', 'u2'],
        type: 'text',
      },
      {
        id: 'm2',
        senderId: 'u1',
        senderName: 'Raka',
        text: '',
        fileName: 'pesan-suara.webm',
        audioDurationSec: 12,
        time: '09:05',
        sentAt: '2026-12-29T09:05:00.000Z',
        readBy: ['u1'],
        type: 'audio',
      },
    ],
  };
  const rows = buildChatReportRows(room);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].Tipe, 'Teks');
  assert.equal(rows[0].DibacaOleh, '2');
  assert.equal(rows[1].Tipe, 'Pesan Suara');
  assert.match(rows[1].Pesan, /12d/);
});
