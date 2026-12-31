import { useEffect, useState } from 'react';
import {
  AlarmClock,
  Bell,
  Cloud,
  FileSpreadsheet,
  Image,
  IdCard,
  LogOut,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { PushPermissionState } from '../utils/pushNotifications';
import type {
  CloudSyncMeta,
  NotificationItem,
  PresenceMap,
  User,
  UserRole,
} from '../types/chat';
import {
  MAX_UPLOAD_BYTES,
  isDuplicateUserEmail,
  isMainAdmin,
  isSafeImageUrl,
  makeInitialsAvatar,
} from '../utils/chatLogic';
import { isUserOnlineStatus } from '../utils/storage';

const ROLES: UserRole[] = ['Staff', 'Trainer', 'Lead', 'Spv', 'Manager', 'Main Admin'];

interface OwnerProfileModalProps {
  open: boolean;
  currentUser: User;
  users: User[];
  onClose: () => void;
  onSave: (updated: User) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function OwnerProfileModal({
  open,
  currentUser,
  users,
  onClose,
  onSave,
  onToast,
}: OwnerProfileModalProps) {
  const [name, setName] = useState(currentUser.name);
  const [email, setEmail] = useState(currentUser.email);
  const [avatar, setAvatar] = useState(currentUser.avatar);
  const [workId, setWorkId] = useState(currentUser.workId || '');
  const [dob, setDob] = useState(currentUser.dob || '');
  const [position, setPosition] = useState(currentUser.position || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [dept, setDept] = useState(currentUser.dept || '');
  const [bio, setBio] = useState(currentUser.bio || '');

  useEffect(() => {
    if (open) {
      setName(currentUser.name);
      setEmail(currentUser.email);
      setAvatar(currentUser.avatar);
      setWorkId(currentUser.workId || '');
      setDob(currentUser.dob || '');
      setPosition(currentUser.position || '');
      setPhone(currentUser.phone || '');
      setDept(currentUser.dept || '');
      setBio(currentUser.bio || '');
    }
  }, [open, currentUser]);

  if (!open) return null;

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onToast('Ukuran foto profil maksimal 1,5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatar(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      onToast('Nama lengkap dan email wajib diisi.', 'error');
      return;
    }
    if (isDuplicateUserEmail(users, trimmedEmail, currentUser.id)) {
      onToast('Username / Email tersebut sudah dipakai akun lain.', 'error');
      return;
    }
    onSave({
      ...currentUser,
      name: trimmedName,
      email: trimmedEmail,
      avatar: avatar || currentUser.avatar,
      workId: workId.trim(),
      dob,
      position: position.trim(),
      phone: phone.trim(),
      dept: dept.trim(),
      bio: bio.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Data Pemilik Akun"
        onSubmit={handleSubmit}
        className="glass-strong w-full max-w-md rounded-3xl p-6 max-h-[88vh] overflow-y-auto space-y-3.5 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">🪪 Data Pemilik Akun</h3>
          <button
            type="button"
            aria-label="Tutup profil"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <img
            src={isSafeImageUrl(avatar) ? avatar : makeInitialsAvatar(name)}
            alt="Avatar"
            className="w-16 h-16 rounded-full object-cover border border-white/70 shrink-0"
          />
          <label className="px-3 py-2 rounded-xl glass-subtle text-xs font-bold cursor-pointer hover:scale-105 transition">
            Ubah Foto Profil
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="profName" className="block text-[11px] font-semibold mb-1">
              Nama Lengkap
            </label>
            <input
              id="profName"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
            />
          </div>
          <div>
            <label htmlFor="profEmail" className="block text-[11px] font-semibold mb-1">
              Username / Email
            </label>
            <input
              id="profEmail"
              type="text"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
            />
          </div>
          <div>
            <label htmlFor="profWorkId" className="block text-[11px] font-semibold mb-1">
              ID Karyawan
            </label>
            <input
              id="profWorkId"
              type="text"
              value={workId}
              onChange={(e) => setWorkId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
            />
          </div>
          <div>
            <label htmlFor="profDob" className="block text-[11px] font-semibold mb-1">
              Tanggal Lahir
            </label>
            <input
              id="profDob"
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
            />
          </div>
          <div>
            <label htmlFor="profPosition" className="block text-[11px] font-semibold mb-1">
              Jabatan
            </label>
            <input
              id="profPosition"
              type="text"
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
            />
          </div>
          <div>
            <label htmlFor="profPhone" className="block text-[11px] font-semibold mb-1">
              No. HP / WhatsApp
            </label>
            <input
              id="profPhone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
            />
          </div>
        </div>

        <div>
          <label htmlFor="profDept" className="block text-[11px] font-semibold mb-1">
            Divisi / Cabang
          </label>
          <input
            id="profDept"
            type="text"
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
          />
        </div>
        <div>
          <label htmlFor="profBio" className="block text-[11px] font-semibold mb-1">
            Biodata Singkat
          </label>
          <textarea
            id="profBio"
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
          />
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow cursor-pointer"
        >
          Simpan Profil
        </button>
      </form>
    </div>
  );
}

interface AdminModalProps {
  open: boolean;
  users: User[];
  currentUser: User;
  presence: PresenceMap;
  onClose: () => void;
  onChangeRole: (userId: string, role: UserRole) => void;
  onApproveUser: (userId: string) => void;
  onDeleteUser: (userId: string) => void;
}

export function AdminModal({
  open,
  users,
  currentUser,
  presence,
  onClose,
  onChangeRole,
  onApproveUser,
  onDeleteUser,
}: AdminModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kelola User Admin"
        className="glass-strong w-full max-w-md rounded-3xl p-6 max-h-[85vh] overflow-y-auto space-y-4 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base">🛡️ Kelola User (Admin)</h3>
            <p className="text-[11px] opacity-75">
              Setujui akun baru &amp; atur role (Staff / Trainer / Main Admin)
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup panel admin"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {users.map((u) => {
            const online = isUserOnlineStatus(u.id, currentUser.id, presence);
            return (
              <div
                key={u.id}
                className="glass-subtle rounded-2xl p-3 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    <img
                      src={isSafeImageUrl(u.avatar) ? u.avatar : makeInitialsAvatar(u.name)}
                      alt={u.name}
                      className="w-8 h-8 rounded-full object-cover"
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                        online ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{u.name}</div>
                    <div className="text-[10px] opacity-75 truncate">
                      {u.email} • {u.role} • {online ? 'Online' : 'Offline'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {u.id !== 'mainadmin' && (
                    <select
                      aria-label={`Ubah role untuk ${u.name}`}
                      value={u.role}
                      onChange={(e) => onChangeRole(u.id, e.target.value as UserRole)}
                      className="px-2 py-1 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/40 text-[10px] font-bold"
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  )}
                  {u.status !== 'approved' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onApproveUser(u.id)}
                        className="px-2.5 py-1 rounded-xl bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        aria-label={`Tolak dan hapus ${u.name}`}
                        onClick={() => onDeleteUser(u.id)}
                        className="p-1 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      Aktif
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface BgModalProps {
  open: boolean;
  onClose: () => void;
  onUploadBg: (dataUrl: string) => void;
  onResetBg: () => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function BgModal({
  open,
  onClose,
  onUploadBg,
  onResetBg,
  onToast,
}: BgModalProps) {
  if (!open) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onToast('Ukuran gambar background maksimal 1,5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadBg(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Background"
        className="glass-strong w-full max-w-sm rounded-3xl p-6 space-y-4 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">Pengaturan Background</h3>
          <button
            type="button"
            aria-label="Tutup pengaturan background"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <label className="block w-full py-2.5 text-center rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white text-xs font-bold cursor-pointer">
          Upload Gambar Background
          <input type="file" accept="image/*" className="hidden" onChange={handleFile} />
        </label>
        <button
          type="button"
          onClick={onResetBg}
          className="w-full py-2.5 rounded-xl glass-subtle text-xs font-bold cursor-pointer"
        >
          Kembali ke Background Default
        </button>
      </div>
    </div>
  );
}

interface NotifModalProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenNotification: (notif: NotificationItem) => void;
}

export function NotifModal({
  open,
  notifications,
  onClose,
  onMarkAllRead,
  onOpenNotification,
}: NotifModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifikasi Tag"
        className="glass-strong w-full max-w-md rounded-3xl p-6 max-h-[85vh] overflow-y-auto space-y-4 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-base">Notifikasi Tag (@Mention)</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-2.5 py-1 rounded-xl glass-subtle text-[11px] font-semibold hover:bg-white/60 transition cursor-pointer"
            >
              Tandai dibaca
            </button>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={onClose}
              className="p-1.5 rounded-xl glass-subtle cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {notifications.length === 0 ? (
            <p className="text-xs text-center text-slate-600 dark:text-slate-300 py-6">
              Belum ada notifikasi tag untuk akun Anda.
            </p>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpenNotification(n)}
                className={`w-full text-left glass-subtle rounded-2xl p-3 transition hover:bg-white/55 dark:hover:bg-slate-800/65 cursor-pointer ${
                  n.read ? 'opacity-70' : 'border-l-4 border-red-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="truncate">
                    {n.fromName} • {n.chatName}
                  </span>
                  <span className="opacity-70 shrink-0">{n.time}</span>
                </div>
                <div className="text-xs mt-1 truncate">{n.text}</div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface SettingsHubModalProps {
  open: boolean;
  currentUser: User;
  isDark: boolean;
  pushEnabled: boolean;
  pushPermission: PushPermissionState;
  activeReminderCount: number;
  cloudConnected: boolean;
  cloudSyncMeta: CloudSyncMeta;
  onClose: () => void;
  onToggleTheme: () => void;
  onTogglePush: () => void;
  onTestPush: () => void;
  onOpenReminders: () => void;
  onExportWorkspaceReport: () => void;
  onSyncNow: () => void;
  onConnectCloud: () => void;
  onOpenBg: () => void;
  onOpenProfile: () => void;
  onOpenNotif: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

export function SettingsHubModal({
  open,
  currentUser,
  isDark,
  pushEnabled,
  pushPermission,
  activeReminderCount,
  cloudConnected,
  cloudSyncMeta,
  onClose,
  onToggleTheme,
  onTogglePush,
  onTestPush,
  onOpenReminders,
  onExportWorkspaceReport,
  onSyncNow,
  onConnectCloud,
  onOpenBg,
  onOpenProfile,
  onOpenNotif,
  onOpenAdmin,
  onLogout,
}: SettingsHubModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Setting Hub"
        className="glass-strong w-full max-w-md rounded-3xl p-4 sm:p-5 max-h-[calc(var(--vvh,100dvh)-2rem)] overflow-y-auto space-y-2.5 animate-popup-bounce"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base">⚙️ Setting Hub</h3>
            <p className="text-[11px] opacity-75">
              Pusat pengaturan MyNotify — Lionparcel Jogjakarta
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup setting hub"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-700" />}
              <div>
                <div className="text-xs font-bold">Tampilan &amp; Tema</div>
                <div className="text-[10px] opacity-75">
                  Saat ini: {isDark ? 'Mode Hitam' : 'Mode Putih'}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/60 dark:bg-slate-900/60">
              Ubah
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBg();
            }}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Image className="w-5 h-5" />
              <div>
                <div className="text-xs font-bold">Background Chat</div>
                <div className="text-[10px] opacity-75">
                  Upload gambar atau reset ke default
                </div>
              </div>
            </div>
            <span className="text-xs opacity-60">›</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenProfile();
            }}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <IdCard className="w-5 h-5" />
              <div>
                <div className="text-xs font-bold">Data Pemilik Akun</div>
                <div className="text-[10px] opacity-75">
                  Edit nama, email, foto profil &amp; biodata
                </div>
              </div>
            </div>
            <span className="text-xs opacity-60">›</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenNotif();
            }}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Bell className="w-5 h-5" />
              <div>
                <div className="text-xs font-bold">Notifikasi Tag (@Mention)</div>
                <div className="text-[10px] opacity-75">
                  Lihat riwayat tag &amp; pesan penting
                </div>
              </div>
            </div>
            <span className="text-xs opacity-60">›</span>
          </button>

          {isMainAdmin(currentUser) && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAdmin();
              }}
              className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Shield className="w-5 h-5" />
                <div>
                  <div className="text-xs font-bold">Verifikasi &amp; Kelola User</div>
                  <div className="text-[10px] opacity-75">Khusus Main Admin</div>
                </div>
              </div>
              <span className="text-xs opacity-60">›</span>
            </button>
          )}

          <div className="glass-subtle rounded-2xl p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <Bell className="w-5 h-5 text-red-500 dark:text-red-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold">Notifikasi Push HP</div>
                <div className="text-[10px] opacity-75 truncate">
                  {pushPermission === 'unsupported'
                    ? 'Browser ini belum mendukung notifikasi push'
                    : pushPermission === 'denied'
                      ? 'Izin notifikasi diblokir di pengaturan browser'
                      : pushEnabled && pushPermission === 'granted'
                        ? 'Aktif untuk tag @mention & pengingat shift'
                        : 'Aktifkan agar muncul di layar HP/perangkat'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {pushEnabled && pushPermission === 'granted' && (
                <button
                  type="button"
                  onClick={onTestPush}
                  className="px-2 py-1 rounded-full bg-white/65 dark:bg-slate-900/65 text-[10px] font-bold hover:opacity-90 cursor-pointer"
                >
                  Tes
                </button>
              )}
              <button
                type="button"
                disabled={pushPermission === 'unsupported'}
                onClick={onTogglePush}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition cursor-pointer disabled:opacity-50 ${
                  pushEnabled && pushPermission === 'granted'
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                    : 'bg-white/65 dark:bg-slate-900/65'
                }`}
              >
                {pushEnabled && pushPermission === 'granted' ? 'Aktif' : 'Aktifkan'}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenReminders();
            }}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <AlarmClock className="w-5 h-5 text-amber-500" />
              <div>
                <div className="text-xs font-bold">Pengingat Jadwal Shift</div>
                <div className="text-[10px] opacity-75">
                  {activeReminderCount > 0
                    ? `${activeReminderCount} pengingat aktif`
                    : 'Atur alarm shift atau impor dari Excel'}
                </div>
              </div>
            </div>
            <span className="text-xs opacity-60">›</span>
          </button>

          <button
            type="button"
            onClick={onExportWorkspaceReport}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="text-xs font-bold">Ekspor Laporan (Excel)</div>
                <div className="text-[10px] opacity-75">
                  Unduh ringkasan chat, lampiran &amp; jadwal (.xlsx)
                </div>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
              Unduh
            </span>
          </button>

          <div className="glass-subtle rounded-2xl p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <Cloud
                className={`w-5 h-5 shrink-0 ${
                  cloudConnected
                    ? 'text-emerald-500'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <span>Sinkronisasi Cloud</span>
                  <span
                    className={`w-2 h-2 rounded-full inline-block ${
                      cloudConnected ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                </div>
                <div className="text-[10px] opacity-75 truncate">
                  {cloudSyncMeta.lastStatus === 'syncing'
                    ? 'Menyinkronkan data ke cloud...'
                    : cloudConnected
                      ? cloudSyncMeta.lastSyncedAt
                        ? `Terakhir: ${cloudSyncMeta.lastSyncedAt} (${cloudSyncMeta.syncedChannels} ruang, ${cloudSyncMeta.syncedSchedules} jadwal)`
                        : 'Terhubung — siap sinkronisasi penuh'
                      : 'Hubungkan akun Google untuk cadangan cloud'}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={cloudSyncMeta.lastStatus === 'syncing'}
              onClick={cloudConnected ? onSyncNow : onConnectCloud}
              className="px-2.5 py-1 rounded-full bg-white/65 dark:bg-slate-900/65 text-[10px] font-bold flex items-center gap-1 shrink-0 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${
                  cloudSyncMeta.lastStatus === 'syncing' ? 'animate-spin' : ''
                }`}
              />
              <span>{cloudConnected ? 'Sinkronkan' : 'Hubungkan'}</span>
            </button>
          </div>

          <PWAInstallButton variant="row" />

          <button
            type="button"
            id="settingsLogoutBtn"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="w-full text-left glass-subtle rounded-2xl p-2.5 border border-red-500/30 hover:bg-red-500/15 text-red-600 dark:text-red-400 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <LogOut className="w-5 h-5" />
              <div>
                <div className="text-xs font-bold">Keluar dari Akun</div>
                <div className="text-[10px] opacity-80">
                  Keluar dari sesi {currentUser.name}
                </div>
              </div>
            </div>
            <span className="text-xs font-bold">›</span>
          </button>
        </div>

        <div className="pt-2.5 border-t border-white/30 dark:border-white/10 text-center">
          <p className="text-[10px] font-semibold tracking-wider uppercase text-slate-600/80 dark:text-slate-300/75 select-none">
            Confidential • Created by SeeYa
          </p>
        </div>
      </div>
    </div>
  );
}
