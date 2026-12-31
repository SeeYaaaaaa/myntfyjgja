export type UserRole = 'Staff' | 'Trainer' | 'Lead' | 'Spv' | 'Manager' | 'Main Admin';

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  status: 'approved' | 'pending';
  emailVerified?: boolean;
  avatar: string;
  workId?: string;
  dob?: string;
  position?: string;
  phone?: string;
  dept?: string;
  bio?: string;
}

export interface ReplyReference {
  messageId?: string;
  senderName: string;
  text: string;
}

export interface Message {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  time: string;
  sentAt: string;
  readBy: string[];
  type: 'text' | 'file' | 'audio';
  fileName?: string;
  fileUrl?: string;
  audioDurationSec?: number;
  replyTo?: ReplyReference | null;
  reactions?: Record<string, string[]>;
  edited?: boolean;
}

export type ChatType = 'channel' | 'group' | 'dm';

export interface ChatRoom {
  id: string;
  name: string;
  type: ChatType;
  desc?: string;
  adminId?: string;
  trainerOnly?: boolean;
  locked?: boolean;
  avatar?: string;
  members?: string[];
  participants?: string[];
  pinnedMessageId?: string | null;
  messages: Message[];
}

export interface NotificationItem {
  id: string;
  toUserId: string;
  fromName: string;
  chatId: string;
  chatName: string;
  text: string;
  time: string;
  read: boolean;
  popupShown: boolean;
}

export interface PresenceEntry {
  online: boolean;
  lastSeen: number;
}

export type PresenceMap = Record<string, PresenceEntry>;

export interface BgConfig {
  global: string;
  groups: Record<string, string>;
}

export interface WfmScheduleData {
  fileName: string;
  uploadedAt: string;
  uploadedBy: string;
  headers: string[];
  rows: string[][];
}

export type WfmScheduleMap = Record<string, WfmScheduleData>;

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error';
}

export type TabKey = 'chat' | 'contacts' | 'dashboard' | 'schedule' | 'settings';

export type HistoryFilter = 'all' | 'image' | 'audio' | 'file' | 'link';

export interface HistoryItem {
  id: string;
  kind: 'image' | 'audio' | 'file' | 'link';
  name: string;
  url: string;
  senderName: string;
  time: string;
}

export interface ShiftReminder {
  id: string;
  title: string;
  date: string;
  time: string;
  leadMinutes: number;
  roomId?: string;
  roomName?: string;
  enabled: boolean;
  notifiedAt?: string;
}

export interface CloudSyncMeta {
  lastSyncedAt: string | null;
  lastStatus: 'idle' | 'syncing' | 'ok' | 'error';
  syncedChannels: number;
  syncedMessages: number;
  syncedSchedules: number;
}

export interface OnDutyAgent {
  id: string;
  name: string;
  team: string;
  shiftCode: string;
  shiftHours: string;
  breakTime: string;
  date: string;
  status: string;
  isOff: boolean;
}

export interface OnDutySheetData {
  fileName: string;
  uploadedAt: string;
  uploadedBy: string;
  sourceUrl?: string;
  autoRefreshSec?: DashboardAutoRefreshSec;
  agents: OnDutyAgent[];
}

export interface DashboardKpiCard {
  id: string;
  label: string;
  value: string;
  hint?: string;
}

export interface DashboardFeedSnapshot {
  sourceUrl: string;
  normalizedUrl: string;
  sourceType: 'csv' | 'json' | 'xlsx';
  headers: string[];
  rows: string[][];
  totalRowCount: number;
  kpis: DashboardKpiCard[];
  fetchedAt: string;
  hasOnDutyColumns: boolean;
}

export type DashboardAutoRefreshSec = 0 | 10 | 30 | 60 | 300;

export interface DashboardFeedConfig {
  autoRefreshSec: DashboardAutoRefreshSec;
  snapshot: DashboardFeedSnapshot | null;
}

export type DashboardFeedMap = Record<string, DashboardFeedConfig>;

