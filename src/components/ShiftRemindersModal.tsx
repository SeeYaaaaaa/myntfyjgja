import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatRoom, ShiftReminder, WfmScheduleData } from '../types/chat';
import {
  extractShiftRowsToReminders,
  getReminderCountdownLabel,
} from '../utils/shiftReminders';

interface ShiftRemindersModalProps {
  open: boolean;
  reminders: ShiftReminder[];
  activeChat: ChatRoom | null;
  activeSchedule: WfmScheduleData | null;
  onClose: () => void;
  onAddReminder: (item: ShiftReminder) => void;
  onAddRemindersBulk: (items: ShiftReminder[]) => void;
  onToggleReminder: (id: string) => void;
  onResetReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

const LEAD_OPTIONS = [
  { value: 0, label: 'Tepat waktu' },
  { value: 5, label: '5 mnt sebelum' },
  { value: 15, label: '15 mnt sebelum' },
  { value: 30, label: '30 mnt sebelum' },
  { value: 60, label: '1 jam sebelum' },
];

function defaultDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const ShiftRemindersModal: React.FC<ShiftRemindersModalProps> = ({
  open,
  reminders,
  activeChat,
  activeSchedule,
  onClose,
  onAddReminder,
  onAddRemindersBulk,
  onToggleReminder,
  onResetReminder,
  onDeleteReminder,
  onToast,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState('08:00');
  const [leadMinutes, setLeadMinutes] = useState(15);

  const sorted = useMemo(
    () =>
      [...reminders].sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      ),
    [reminders]
  );

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !date || !time) {
      onToast('Lengkapi nama shift, tanggal, dan jam mulai.', 'error');
      return;
    }
    onAddReminder({
      id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: trimmed,
      date,
      time,
      leadMinutes,
      roomId: activeChat?.id,
      roomName: activeChat?.name,
      enabled: true,
    });
    setTitle('');
    onToast('Pengingat jadwal shift berhasil ditambahkan!', 'success');
  };

  const handleImportFromSchedule = () => {
    if (!activeChat || !activeSchedule) return;
    const imported = extractShiftRowsToReminders(
      activeSchedule,
      activeChat.id,
      activeChat.name,
      leadMinutes
    );
    if (imported.length === 0) {
      onToast(
        'Tidak ditemukan kolom tanggal & jam/shift yang dapat diimpor otomatis.',
        'info'
      );
      return;
    }
    onAddRemindersBulk(imported);
    onToast(`${imported.length} pengingat shift berhasil diimpor dari Schedule!`, 'success');
  };

  const nowMs = Date.now();

  return (
    <div
      className="fixed inset-0 z-[68] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pengingat Jadwal Shift"
        className="glass-strong w-full max-w-lg rounded-3xl p-6 max-h-[88vh] flex flex-col space-y-4 animate-popup-bounce text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base">⏰ Pengingat Jadwal Shift</h3>
            <p className="text-[11px] opacity-75">
              Dapatkan notifikasi otomatis sebelum shift Anda dimulai
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup pengingat shift"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="glass-subtle rounded-2xl p-3.5 space-y-2.5">
          <input
            type="text"
            aria-label="Nama shift atau jadwal"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Shift Pagi Pickup Sleman"
            className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-300/80 dark:border-white/15 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="date"
              aria-label="Tanggal shift"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-300/80 dark:border-white/15 text-[11px] focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <input
              type="time"
              aria-label="Jam mulai shift"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-300/80 dark:border-white/15 text-[11px] focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <select
              aria-label="Waktu pengingat sebelum shift"
              value={leadMinutes}
              onChange={(e) => setLeadMinutes(Number(e.target.value))}
              className="px-2 py-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-300/80 dark:border-white/15 text-[11px] focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              {LEAD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white text-xs font-bold shadow flex items-center justify-center gap-1.5 hover:opacity-95 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Pengingat
            </button>
            {activeSchedule && activeSchedule.rows.length > 0 && (
              <button
                type="button"
                onClick={handleImportFromSchedule}
                className="py-2 px-3 rounded-xl glass-subtle text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center gap-1.5 hover:bg-emerald-500/15 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Impor dari Schedule
              </button>
            )}
          </div>
        </form>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {sorted.length === 0 ? (
            <div className="text-center py-8 text-xs opacity-70">
              Belum ada pengingat jadwal shift. Tambahkan manual atau impor dari Schedule Excel.
            </div>
          ) : (
            sorted.map((r) => (
              <div
                key={r.id}
                className={`glass-subtle rounded-2xl p-3 flex items-center justify-between gap-3 ${
                  !r.enabled ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate">{r.title}</div>
                  <div className="text-[10px] opacity-80 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <span>
                      {r.date} • {r.time}
                    </span>
                    <span>
                      {r.leadMinutes === 0
                        ? 'Tepat waktu'
                        : `${r.leadMinutes} mnt sebelum`}
                    </span>
                    <span className="font-bold text-red-600 dark:text-red-300">
                      {getReminderCountdownLabel(r, nowMs)}
                    </span>
                  </div>
                  {r.roomName && (
                    <div className="text-[10px] opacity-60 truncate mt-0.5">
                      Ruang: {r.roomName}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {r.notifiedAt && (
                    <button
                      type="button"
                      onClick={() => onResetReminder(r.id)}
                      title="Aktifkan ulang pengingat"
                      aria-label="Aktifkan ulang pengingat"
                      className="p-1.5 rounded-xl glass-subtle hover:bg-white/60 dark:hover:bg-slate-700/70 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleReminder(r.id)}
                    title={r.enabled ? 'Nonaktifkan pengingat' : 'Aktifkan pengingat'}
                    aria-label={r.enabled ? 'Nonaktifkan pengingat' : 'Aktifkan pengingat'}
                    className={`p-1.5 rounded-xl glass-subtle transition cursor-pointer ${
                      r.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-60'
                    }`}
                  >
                    {r.enabled ? (
                      <Bell className="w-3.5 h-3.5" />
                    ) : (
                      <BellOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteReminder(r.id)}
                    title="Hapus pengingat"
                    aria-label="Hapus pengingat"
                    className="p-1.5 rounded-xl glass-subtle text-red-600 dark:text-red-400 hover:bg-red-500/15 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
