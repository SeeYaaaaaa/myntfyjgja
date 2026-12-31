import type {
  BgConfig,
  ChatRoom,
  CloudSyncMeta,
  DashboardFeedMap,
  NotificationItem,
  OnDutySheetData,
  PresenceMap,
  ShiftReminder,
  User,
  WfmScheduleMap,
} from '../types/chat';
import { makeInitialsAvatar } from './chatLogic';

export const STORAGE_KEYS = {
  users: 'mynotify_users_v1',
  session: 'chatflow_session_v1',
  bg: 'chatflow_bg_config_v1',
  dashboard: 'chatflow_dashboard_links_v1',
  chats: 'mynotify_chats_v1',
  theme: 'mynotify_theme_v1',
  notifications: 'mynotify_notifications_v1',
  presence: 'mynotify_presence_v1',
  wfm: 'mynotify_wfm_schedules_v1',
  reminders: 'mynotify_shift_reminders_v1',
  pushEnabled: 'mynotify_push_enabled_v1',
  cloudSyncMeta: 'mynotify_cloud_sync_meta_v1',
  onDuty: 'mynotify_on_duty_v1',
  dashboardFeeds: 'mynotify_dashboard_feeds_v1',
} as const;

export const DEFAULT_USERS: User[] = [
  {
    id: 'mainadmin',
    name: 'Main Admin',
    email: 'mainadmin',
    password: '1234',
    role: 'Main Admin',
    status: 'approved',
    avatar: makeInitialsAvatar('Main Admin', 'ef4444'),
    workId: 'LP-JOG-001',
    dob: '1995-08-17',
    position: 'Super Admin',
    phone: '081234567890',
    dept: 'Lionparcel Jogjakarta',
    bio: 'Pengelola utama MyNotify Lionparcel Jogjakarta.',
  },
  {
    id: 'trainer_jogja',
    name: 'Dina Larasati',
    email: 'trainer@lionparcel.id',
    password: '1234',
    role: 'Trainer',
    status: 'approved',
    avatar: makeInitialsAvatar('Dina Larasati', '8b5cf6'),
    workId: 'LP-JOG-005',
    position: 'Trainer Operasional',
    dept: 'Learning & Development',
  },
  {
    id: 'ops_jogja',
    name: 'Raka Pratama',
    email: 'raka@lionparcel.id',
    password: '1234',
    role: 'Staff',
    status: 'approved',
    avatar: makeInitialsAvatar('Raka Pratama', '0ea5e9'),
    workId: 'LP-JOG-012',
    position: 'Koordinator Operasional',
    dept: 'Hub Jogja',
  },
];

export const DEFAULT_CHATS: ChatRoom[] = [
  {
    id: 'ch_general',
    name: 'Pengumuman Umum',
    type: 'channel',
    desc: 'Informasi resmi operasional Lionparcel Jogjakarta',
    messages: [
      {
        id: 'm_1',
        senderId: 'mainadmin',
        senderName: 'Main Admin',
        text: 'Selamat datang di MyNotify Lionparcel Jogjakarta! Gunakan @ untuk tag rekan tim. Dashboard: https://lionparcel.com',
        time: '09:00',
        sentAt: new Date('2026-12-28T09:00:00').toISOString(),
        readBy: ['mainadmin'],
        type: 'text',
      },
    ],
  },
  {
    id: 'ch_trainer',
    name: 'Materi & Update Trainer',
    type: 'channel',
    trainerOnly: true,
    desc: 'Saluran khusus yang hanya dapat diperbarui oleh Trainer',
    messages: [
      {
        id: 'm_tr_1',
        senderId: 'trainer_jogja',
        senderName: 'Dina Larasati',
        text: 'Selamat datang di saluran Trainer. Semua SOP & materi pelatihan terbaru akan dibagikan di sini.',
        time: '09:05',
        sentAt: new Date('2026-12-28T09:05:00').toISOString(),
        readBy: ['trainer_jogja'],
        type: 'text',
      },
    ],
  },
  {
    id: 'grp_tim1',
    name: 'Tim 1 - Pickup & Drop',
    type: 'group',
    desc: 'Koordinasi kurir & dashboard pengiriman',
    members: ['mainadmin', 'trainer_jogja', 'ops_jogja'],
    locked: false,
    messages: [
      {
        id: 'm_t1_1',
        senderId: 'ops_jogja',
        senderName: 'Raka Pratama',
        text: 'Laporan pickup pagi area Sleman & Bantul sudah masuk 92%.',
        time: '09:15',
        sentAt: new Date('2026-12-28T09:15:00').toISOString(),
        readBy: ['ops_jogja'],
        type: 'text',
      },
    ],
  },
  {
    id: 'grp_tim2',
    name: 'Tim 2 - Sorting Center',
    type: 'group',
    desc: 'Monitoring sortir & manifest harian',
    members: ['mainadmin', 'ops_jogja'],
    locked: false,
    messages: [],
  },
];

export interface StorageWriteResult {
  ok: boolean;
  quotaExceeded?: boolean;
}

export function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function safeWriteJson<T>(key: string, value: T): StorageWriteResult {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22);
    return { ok: false, quotaExceeded: isQuota };
  }
}

export function loadUsers(): User[] {
  const parsed = safeReadJson<User[]>(STORAGE_KEYS.users, []);
  if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  safeWriteJson(STORAGE_KEYS.users, DEFAULT_USERS);
  return DEFAULT_USERS.map((u) => ({ ...u }));
}

export function saveUsers(users: User[]): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.users, users);
}

export function loadChats(): ChatRoom[] {
  const parsed = safeReadJson<ChatRoom[]>(STORAGE_KEYS.chats, []);
  if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  safeWriteJson(STORAGE_KEYS.chats, DEFAULT_CHATS);
  return JSON.parse(JSON.stringify(DEFAULT_CHATS)) as ChatRoom[];
}

export function saveChats(chats: ChatRoom[]): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.chats, chats);
}

export function loadNotifications(): NotificationItem[] {
  const parsed = safeReadJson<NotificationItem[]>(STORAGE_KEYS.notifications, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveNotifications(list: NotificationItem[]): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.notifications, list);
}

export function loadDashboardLinks(): Record<string, string> {
  const parsed = safeReadJson<Record<string, string>>(STORAGE_KEYS.dashboard, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

export function saveDashboardLinks(map: Record<string, string>): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.dashboard, map);
}

export function loadPresence(): PresenceMap {
  const parsed = safeReadJson<PresenceMap>(STORAGE_KEYS.presence, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

export function savePresence(map: PresenceMap): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.presence, map);
}

export function loadBgConfig(): BgConfig {
  const parsed = safeReadJson<Partial<BgConfig>>(STORAGE_KEYS.bg, {});
  return {
    global: parsed.global || 'default',
    groups: parsed.groups && typeof parsed.groups === 'object' ? parsed.groups : {},
  };
}

export function saveBgConfig(cfg: BgConfig): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.bg, cfg);
}

export function loadWfmSchedules(): WfmScheduleMap {
  const parsed = safeReadJson<WfmScheduleMap>(STORAGE_KEYS.wfm, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

export function saveWfmSchedules(map: WfmScheduleMap): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.wfm, map);
}

export function loadShiftReminders(): ShiftReminder[] {
  const parsed = safeReadJson<ShiftReminder[]>(STORAGE_KEYS.reminders, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveShiftReminders(list: ShiftReminder[]): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.reminders, list);
}

export function loadPushEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.pushEnabled) === 'true';
  } catch {
    return false;
  }
}

export function savePushEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEYS.pushEnabled, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function loadCloudSyncMeta(): CloudSyncMeta {
  const parsed = safeReadJson<Partial<CloudSyncMeta>>(STORAGE_KEYS.cloudSyncMeta, {});
  return {
    lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    lastStatus:
      parsed.lastStatus === 'ok' ||
      parsed.lastStatus === 'error' ||
      parsed.lastStatus === 'syncing'
        ? parsed.lastStatus
        : 'idle',
    syncedChannels: typeof parsed.syncedChannels === 'number' ? parsed.syncedChannels : 0,
    syncedMessages: typeof parsed.syncedMessages === 'number' ? parsed.syncedMessages : 0,
    syncedSchedules: typeof parsed.syncedSchedules === 'number' ? parsed.syncedSchedules : 0,
  };
}

export function saveCloudSyncMeta(meta: CloudSyncMeta): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.cloudSyncMeta, meta);
}

export function loadOnDutySheet(): OnDutySheetData | null {
  const parsed = safeReadJson<OnDutySheetData | null>(STORAGE_KEYS.onDuty, null);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.agents)) {
    return null;
  }
  return parsed;
}

export function saveOnDutySheet(sheet: OnDutySheetData | null): StorageWriteResult {
  if (!sheet) {
    try {
      localStorage.removeItem(STORAGE_KEYS.onDuty);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
  return safeWriteJson(STORAGE_KEYS.onDuty, sheet);
}

export function loadDashboardFeeds(): DashboardFeedMap {
  const parsed = safeReadJson<Record<string, Record<string, unknown>>>(
    STORAGE_KEYS.dashboardFeeds,
    {}
  );
  if (!parsed || typeof parsed !== 'object') return {};
  const result: DashboardFeedMap = {};
  for (const [id, raw] of Object.entries(parsed)) {
    if (!raw || typeof raw !== 'object') continue;
    const rawSec = raw.autoRefreshSec;
    const rawMin = raw.autoRefreshMin;
    let sec: 0 | 10 | 30 | 60 | 300 = 10;
    if (rawSec === 0 || rawSec === 10 || rawSec === 30 || rawSec === 60 || rawSec === 300) {
      sec = rawSec;
    } else if (typeof rawMin === 'number') {
      sec = rawMin === 0 ? 0 : rawMin === 1 ? 60 : 300;
    }
    result[id] = {
      autoRefreshSec: sec,
      snapshot: (raw.snapshot as DashboardFeedMap[string]['snapshot']) || null,
    };
  }
  return result;
}

export function saveDashboardFeeds(map: DashboardFeedMap): StorageWriteResult {
  return safeWriteJson(STORAGE_KEYS.dashboardFeeds, map);
}

export function isUserOnlineStatus(
  userId: string,
  currentUserId: string | undefined,
  presence: PresenceMap
): boolean {
  if (currentUserId && userId === currentUserId) return true;
  const entry = presence[userId];
  if (!entry || !entry.online) return false;
  return Date.now() - (entry.lastSeen || 0) < 120_000;
}
