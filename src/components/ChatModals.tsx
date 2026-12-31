import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Bell, Download, Search, Trash2, Upload, X } from 'lucide-react';
import { exportChatReportXlsx, exportScheduleXlsx } from '../utils/reportExport';
import type {
  ChatRoom,
  HistoryFilter,
  Message,
  User,
  WfmScheduleData,
} from '../types/chat';
import {
  MAX_UPLOAD_BYTES,
  extractHistoryItems,
  filterWfmRows,
  formatExactTimestamp,
  isChatAdmin,
  isSafeImageUrl,
  makeInitialsAvatar,
} from '../utils/chatLogic';

interface NewChatModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, type: 'group' | 'channel') => void;
}

export function NewChatModal({ open, onClose, onCreate }: NewChatModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<'group' | 'channel'>('group');

  useEffect(() => {
    if (open) {
      setName('');
      setType('group');
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Tambah Channel atau Grup"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          onCreate(trimmed, type);
          onClose();
        }}
        className="glass-strong w-full max-w-sm rounded-3xl p-6 space-y-4 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">Tambah Channel / Grup</h3>
          <button
            type="button"
            aria-label="Tutup modal"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div>
          <label htmlFor="newChatName" className="block text-[11px] font-semibold mb-1">
            Nama Channel / Grup
          </label>
          <input
            id="newChatName"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Tim Operasional"
            className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>
        <div>
          <label htmlFor="newChatType" className="block text-[11px] font-semibold mb-1">
            Tipe
          </label>
          <select
            id="newChatType"
            value={type}
            onChange={(e) => setType(e.target.value as 'group' | 'channel')}
            className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
          >
            <option value="group">Grup</option>
            <option value="channel">Channel</option>
          </select>
        </div>
        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow cursor-pointer"
        >
          Buat Sekarang
        </button>
      </form>
    </div>
  );
}

interface GroupSettingsModalProps {
  open: boolean;
  chat: ChatRoom;
  users: User[];
  currentUser: User;
  canDeleteMoreRooms: boolean;
  onClose: () => void;
  onSave: (updates: {
    name: string;
    avatar: string;
    locked: boolean;
    members: string[];
  }) => void;
  onDelete: () => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function GroupSettingsModal({
  open,
  chat,
  users,
  currentUser,
  canDeleteMoreRooms,
  onClose,
  onSave,
  onDelete,
  onToast,
}: GroupSettingsModalProps) {
  const [name, setName] = useState(chat.name);
  const [avatar, setAvatar] = useState(chat.avatar || '');
  const [locked, setLocked] = useState(Boolean(chat.locked));
  const [selectedMembers, setSelectedMembers] = useState<string[]>(chat.members || []);
  const [deleteArmed, setDeleteArmed] = useState(false);

  // Bug fix: reset delete confirmation whenever modal opens or target chat changes
  useEffect(() => {
    if (open) {
      setName(chat.name);
      setAvatar(chat.avatar || '');
      setLocked(Boolean(chat.locked));
      setSelectedMembers(Array.isArray(chat.members) ? chat.members : []);
      setDeleteArmed(false);
    }
  }, [open, chat.id, chat.name, chat.avatar, chat.locked, chat.members]);

  useEffect(() => {
    if (!deleteArmed) return;
    const t = window.setTimeout(() => setDeleteArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [deleteArmed]);

  if (!open || chat.type === 'dm') return null;

  const approvedUsers = users.filter((u) => u.status === 'approved');
  const admin = isChatAdmin(chat, currentUser);

  const toggleMember = (uid: string) => {
    setSelectedMembers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onToast('Ukuran foto maksimal 1,5 MB agar tersimpan aman.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatar(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Grup"
        onSubmit={(e) => {
          e.preventDefault();
          if (!admin) {
            onToast('Hanya Admin Grup yang dapat mengubah pengaturan grup.', 'error');
            return;
          }
          onSave({
            name: name.trim() || chat.name,
            avatar,
            locked,
            members: selectedMembers,
          });
          onClose();
        }}
        className="glass-strong w-full max-w-sm rounded-3xl p-6 max-h-[88vh] overflow-y-auto space-y-4 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">⚙️ Pengaturan Grup</h3>
          <button
            type="button"
            aria-label="Tutup pengaturan grup"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          {avatar && isSafeImageUrl(avatar) ? (
            <img
              src={avatar}
              alt="Preview Foto Grup"
              className="w-14 h-14 rounded-2xl object-cover border border-white/70 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-red-500 to-rose-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
              {chat.type === 'channel' ? '#' : '👥'}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <label className="px-3 py-2 rounded-xl glass-subtle text-xs font-bold cursor-pointer hover:scale-105 transition">
              Ubah Foto Grup
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
              />
            </label>
            {avatar && (
              <button
                type="button"
                onClick={() => setAvatar('')}
                className="px-2.5 py-2 rounded-xl glass-subtle text-[11px] font-bold text-red-600 dark:text-red-400 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="groupNameInput" className="block text-[11px] font-semibold mb-1">
            Nama Channel / Grup
          </label>
          <input
            id="groupNameInput"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>

        <label className="flex items-center justify-between gap-2 p-3 rounded-2xl glass-subtle cursor-pointer">
          <div>
            <div className="text-xs font-bold">🔒 Kunci Grup</div>
            <div className="text-[10px] opacity-75">
              Hanya Admin Grup / Main Admin yang bisa mengirim pesan
            </div>
          </div>
          <input
            type="checkbox"
            checked={locked}
            onChange={(e) => setLocked(e.target.checked)}
            className="w-4 h-4 accent-red-500"
          />
        </label>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold">👥 Anggota Grup</span>
            <span className="text-[10px] font-bold text-red-600 dark:text-red-400">
              {selectedMembers.length} anggota
            </span>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 rounded-2xl glass-subtle">
            {approvedUsers.map((u) => (
              <label
                key={u.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/40 dark:hover:bg-white/5 cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={isSafeImageUrl(u.avatar) ? u.avatar : makeInitialsAvatar(u.name)}
                    alt={u.name}
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{u.name}</div>
                    <div className="text-[10px] opacity-70 truncate">{u.role}</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={selectedMembers.includes(u.id)}
                  onChange={() => toggleMember(u.id)}
                  className="w-4 h-4 accent-red-500 shrink-0"
                />
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow cursor-pointer"
        >
          Simpan Pengaturan Grup
        </button>

        <div className="pt-3 border-t border-white/25 dark:border-white/10">
          <button
            type="button"
            onClick={() => {
              if (!canDeleteMoreRooms) {
                onToast('Minimal harus ada 1 channel/grup aktif.', 'error');
                return;
              }
              if (!deleteArmed) {
                setDeleteArmed(true);
                return;
              }
              setDeleteArmed(false);
              onDelete();
              onClose();
            }}
            className="w-full py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-600 dark:text-red-400 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {deleteArmed ? 'Klik sekali lagi untuk konfirmasi hapus' : 'Hapus Grup / Room Chat'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ReadInfoModalProps {
  message: Message | null;
  users: User[];
  onClose: () => void;
}

export function ReadInfoModal({ message, users, onClose }: ReadInfoModalProps) {
  if (!message) return null;
  const readByIds = Array.isArray(message.readBy)
    ? message.readBy
    : message.senderId
      ? [message.senderId]
      : [];
  const readers = readByIds.map((id) => ({
    id,
    user: users.find((u) => u.id === id),
  }));

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Info dan Pembaca Pesan"
        className="glass-strong w-full max-w-sm rounded-3xl p-6 max-h-[80vh] overflow-y-auto space-y-3.5 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">👁️ Info &amp; Pembaca Pesan</h3>
          <button
            type="button"
            aria-label="Tutup info pembaca"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="glass-subtle rounded-2xl p-3 space-y-1">
          <div className="text-xs font-semibold line-clamp-2">
            {message.text || message.fileName || 'Lampiran'}
          </div>
          <div className="text-[10px] opacity-75">
            Dikirim oleh {message.senderName} • {formatExactTimestamp(message)}
            {message.edited ? ' (diedit)' : ''}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-bold mb-1.5">
            Dibaca oleh ({readers.length})
          </div>
          <div className="space-y-1.5">
            {readers.length === 0 ? (
              <div className="text-xs opacity-70 text-center py-3">Belum ada pembaca.</div>
            ) : (
              readers.map(({ id, user }) => (
                <div
                  key={id}
                  className="glass-subtle rounded-xl p-2 flex items-center gap-2.5"
                >
                  <img
                    src={
                      user?.avatar && isSafeImageUrl(user.avatar)
                        ? user.avatar
                        : makeInitialsAvatar(user?.name || id)
                    }
                    alt={user?.name || id}
                    className="w-7 h-7 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">
                      {user?.name || id}
                    </div>
                    <div className="text-[10px] opacity-70 truncate">
                      {user?.position || user?.role || 'Anggota'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface HistoryModalProps {
  open: boolean;
  chat: ChatRoom;
  schedule?: WfmScheduleData | null;
  onClose: () => void;
  onToast?: (message: string, type?: 'info' | 'success' | 'error') => void;
}

const HISTORY_TABS: { key: HistoryFilter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'image', label: 'Gambar' },
  { key: 'audio', label: 'Suara' },
  { key: 'file', label: 'Berkas' },
  { key: 'link', label: 'Link' },
];

export function HistoryModal({
  open,
  chat,
  schedule,
  onClose,
  onToast,
}: HistoryModalProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');

  useEffect(() => {
    if (open) setFilter('all');
  }, [open]);

  if (!open) return null;

  const allItems = extractHistoryItems(chat);
  const filtered =
    filter === 'all' ? allItems : allItems.filter((item) => item.kind === filter);

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="History Data dan Berkas"
        className="glass-strong w-full max-w-lg rounded-3xl p-6 max-h-[85vh] flex flex-col space-y-3.5 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base">📁 History Data &amp; Berkas</h3>
            <p className="text-[11px] opacity-75">Ruang obrolan: {chat.name}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const fileName = exportChatReportXlsx(chat, schedule);
                onToast?.(`Laporan "${fileName}" berhasil diekspor!`, 'success');
              }}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm transition cursor-pointer"
              title="Ekspor Laporan Chat ke Excel"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ekspor</span>
            </button>
            <button
              type="button"
              aria-label="Tutup history"
              onClick={onClose}
              className="p-1.5 rounded-xl glass-subtle cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl glass-subtle text-[11px] font-bold">
          {HISTORY_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              className={`py-1.5 rounded-xl transition cursor-pointer ${
                filter === t.key
                  ? 'bg-white/85 dark:bg-slate-800/85 shadow-sm'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {filtered.length === 0 ? (
            <div className="text-xs text-center opacity-70 py-8">
              Belum ada riwayat {filter === 'all' ? 'data / berkas' : filter} di ruang obrolan ini.
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className="glass-subtle rounded-2xl p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {item.kind === 'image' ? (
                    <img
                      src={item.url}
                      alt={item.name}
                      className="w-11 h-11 rounded-xl object-cover border border-white/70 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center text-lg shrink-0">
                      {item.kind === 'link' ? '🔗' : item.kind === 'audio' ? '🎤' : '📄'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{item.name}</div>
                    <div className="text-[10px] opacity-75 truncate">
                      {item.senderName} • {item.time}
                    </div>
                  </div>
                </div>
                {item.kind === 'link' ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-xl bg-red-500 text-white text-[10px] font-bold shrink-0"
                  >
                    Buka
                  </a>
                ) : (
                  <a
                    href={item.url}
                    download={item.name}
                    className="px-2.5 py-1.5 rounded-xl bg-red-500 text-white text-[10px] font-bold shrink-0"
                  >
                    Unduh
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface WfmScheduleModalProps {
  open: boolean;
  chat: ChatRoom;
  currentUser: User;
  schedule: WfmScheduleData | null;
  onClose: () => void;
  onSaveSchedule: (data: WfmScheduleData) => void;
  onClearSchedule: () => void;
  onOpenReminders?: () => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function WfmScheduleModal({
  open,
  chat,
  currentUser,
  schedule,
  onClose,
  onSaveSchedule,
  onClearSchedule,
  onOpenReminders,
  onToast,
}: WfmScheduleModalProps) {
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (open) setSearch('');
  }, [open, chat.id]);

  if (!open) return null;

  const filteredRows = filterWfmRows(schedule, search);

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        onToast('File Excel tidak memiliki sheet yang dapat dibaca.', 'error');
        return;
      }
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
      });
      const nonEmpty = matrix.filter(
        (row) => Array.isArray(row) && row.some((cell) => String(cell).trim() !== '')
      );
      if (nonEmpty.length === 0) {
        onToast('File Schedule kosong.', 'error');
        return;
      }
      const headers = nonEmpty[0].map((h, i) => String(h).trim() || `Kolom ${i + 1}`);
      const rows = nonEmpty.slice(1).map((row) =>
        headers.map((_, colIdx) => String(row[colIdx] ?? '').trim())
      );

      onSaveSchedule({
        fileName: file.name,
        uploadedAt: new Date().toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        uploadedBy: currentUser.name,
        headers,
        rows,
      });
      onToast(`Schedule "${file.name}" berhasil dimuat (${rows.length} baris).`, 'success');
    } catch {
      onToast('Gagal membaca file Excel/CSV. Pastikan format valid.', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Schedule Excel"
        className="glass-strong w-full max-w-2xl rounded-3xl p-6 max-h-[86vh] flex flex-col space-y-3.5 animate-popup-bounce text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base">📅 Schedule (Excel)</h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Jadwal shift tim untuk {chat.name}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup Schedule"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white text-xs font-bold cursor-pointer hover:scale-105 transition shadow flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" />
            Upload Excel Schedule (.xlsx / .csv)
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleUploadExcel}
            />
          </label>
          <div className="relative flex-1 min-w-[180px]">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              aria-label="Cari nama, shift, atau tanggal Schedule"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama / shift / tanggal..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/85 dark:border-white/20 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          {onOpenReminders && (
            <button
              type="button"
              onClick={onOpenReminders}
              className="px-3 py-2 rounded-xl glass-subtle text-[11px] font-bold flex items-center gap-1.5 hover:bg-white/60 dark:hover:bg-slate-700/65 transition cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-amber-500" />
              Pengingat
            </button>
          )}
          {schedule && (
            <>
              <button
                type="button"
                onClick={() => {
                  const fileName = exportScheduleXlsx(chat.name, schedule);
                  onToast(`Schedule "${fileName}" berhasil diekspor!`, 'success');
                }}
                className="px-3 py-2 rounded-xl glass-subtle text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor
              </button>
              <button
                type="button"
                onClick={onClearSchedule}
                className="px-3 py-2 rounded-xl glass-subtle text-[11px] font-bold text-red-600 dark:text-red-400 cursor-pointer"
              >
                Hapus
              </button>
            </>
          )}
        </div>

        {schedule && (
          <div className="text-[10px] opacity-75">
            File: <b>{schedule.fileName}</b> • Diunggah oleh {schedule.uploadedBy} ({schedule.uploadedAt}) •{' '}
            {filteredRows.length}/{schedule.rows.length} baris
          </div>
        )}

        <div className="flex-1 overflow-auto rounded-2xl glass-subtle p-2">
          {!schedule ? (
            <div className="text-center py-10 space-y-2">
              <div className="text-xs font-semibold opacity-80">
                Belum ada jadwal Schedule yang diunggah untuk ruang obrolan ini.
              </div>
              <p className="text-[11px] opacity-65">
                Unggah file <code>.xlsx</code>, <code>.xls</code>, atau <code>.csv</code> dengan baris pertama sebagai judul kolom.
              </p>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="text-xs text-center opacity-70 py-8">
              Tidak ada baris jadwal yang cocok dengan &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/30 dark:border-white/10">
                  {schedule.headers.map((h, i) => (
                    <th key={i} className="px-3 py-2 font-extrabold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b border-white/15 dark:border-white/5 hover:bg-white/25 dark:hover:bg-white/5"
                  >
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                        {cell || '-'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
