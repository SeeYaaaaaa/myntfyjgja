import type { ChatRoom, HistoryItem, Message, User, WfmScheduleData } from '../types/chat';

export const MAX_UPLOAD_BYTES = 1_500_000; // 1.5 MB agar aman disimpan di localStorage

export function isMainAdmin(user: User | null | undefined): boolean {
  return Boolean(user && (user.id === 'mainadmin' || user.role === 'Main Admin'));
}

export function isChatAdmin(chat: ChatRoom | null | undefined, user: User | null | undefined): boolean {
  if (!chat || !user) return false;
  return isMainAdmin(user) || chat.adminId === user.id;
}

export function canUserSendInChat(
  chat: ChatRoom | null | undefined,
  user: User | null | undefined
): { ok: boolean; reason: string } {
  if (!chat || !user) {
    return { ok: false, reason: 'Silakan login terlebih dahulu.' };
  }
  const admin = isChatAdmin(chat, user);
  const trainer = user.role === 'Trainer' || isMainAdmin(user);
  if (chat.trainerOnly && !trainer) {
    return { ok: false, reason: '🎓 Saluran ini hanya dapat diperbarui oleh Trainer.' };
  }
  if (chat.locked && !admin) {
    return { ok: false, reason: '🔒 Grup ini dikunci — hanya Admin yang dapat mengirim pesan.' };
  }
  return { ok: true, reason: '' };
}

export function isPriorityRole(user: User | null | undefined): boolean {
  if (!user) return false;
  const roleStr = `${user.role || ''} ${user.position || ''}`.toLowerCase();
  return /\b(trainer|spv|supervisor|manager|lead|leader|main admin)\b/.test(roleStr);
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeImageUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^data:image\/(png|jpe?g|gif|webp|bmp);base64,/i.test(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

export function isSafeDownloadUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^data:/i.test(trimmed) && !/^data:text\/html/i.test(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

export function validateDashboardUrl(raw: string): { ok: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, normalized: '' };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!isSafeHttpUrl(candidate)) {
    return { ok: false, normalized: '', error: 'Gunakan URL valid dengan awalan http:// atau https://' };
  }
  return { ok: true, normalized: candidate };
}

export function formatExactTimestamp(msg: Pick<Message, 'sentAt' | 'time'> | null | undefined): string {
  const dt = msg && msg.sentAt ? new Date(msg.sentAt) : null;
  if (!dt || Number.isNaN(dt.getTime())) return msg?.time || '';
  return dt.toLocaleString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export interface MentionSegment {
  text: string;
  mentionType: 'none' | 'all' | 'user';
}

/**
 * Splits message text into normal text and @mention tokens without matching
 * email addresses like `budi@lionparcel.id`.
 */
export function parseMentionSegments(text: string): MentionSegment[] {
  if (!text) return [];
  const segments: MentionSegment[] = [];
  const regex = /(^|\s)(@[A-Za-z0-9_.\-]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const leadingSpace = match[1];
    const token = match[2];
    const start = match.index;
    const prefixEnd = start + leadingSpace.length;

    if (prefixEnd > lastIndex) {
      segments.push({ text: text.slice(lastIndex, prefixEnd), mentionType: 'none' });
    }
    const lower = token.slice(1).toLowerCase();
    const isAll = lower === 'all' || lower === 'semua' || lower === 'everyone';
    segments.push({ text: token, mentionType: isAll ? 'all' : 'user' });
    lastIndex = prefixEnd + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), mentionType: 'none' });
  }
  return segments;
}

/**
 * Extracts tagged approved users, ignoring email domains like `budi@lionparcel.id`.
 */
export function extractTaggedUsers(text: string, users: User[], senderId?: string): User[] {
  const approved = users.filter((u) => u.status === 'approved');
  const tokens: string[] = [];
  const regex = /(?:^|\s)@([A-Za-z0-9_.\-]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tokens.push(match[1].toLowerCase());
  }
  if (!tokens.length) return [];

  const tagged = new Map<string, User>();
  if (tokens.some((t) => t === 'all' || t === 'semua' || t === 'everyone')) {
    approved.forEach((u) => {
      if (!senderId || u.id !== senderId) tagged.set(u.id, u);
    });
  }

  tokens.forEach((key) => {
    approved.forEach((u) => {
      const handle = u.name.replace(/\s+/g, '').toLowerCase();
      if (u.id.toLowerCase() === key || u.email.toLowerCase() === key || handle === key) {
        tagged.set(u.id, u);
      }
    });
  });

  return Array.from(tagged.values());
}

export function getDmChatId(uid1: string, uid2: string): string {
  const sorted = [uid1, uid2].sort();
  return `dm_${sorted[0]}__${sorted[1]}`;
}

export function getUnreadCountForChat(chat: ChatRoom | null | undefined, userId: string | undefined): number {
  if (!chat || !userId) return 0;
  return chat.messages.reduce((acc, msg) => {
    if (msg.senderId === userId) return acc;
    const readBy = Array.isArray(msg.readBy) ? msg.readBy : [];
    return readBy.includes(userId) ? acc : acc + 1;
  }, 0);
}

export function extractUrls(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>")']+/gi) || [];
  return matches
    .map((u) => u.replace(/[.,;:!?]+$/, ''))
    .filter((u) => isSafeHttpUrl(u));
}

export function isImageMessage(msg: Pick<Message, 'type' | 'fileUrl' | 'fileName'>): boolean {
  if (msg.type !== 'file' || !msg.fileUrl) return false;
  return (
    /^data:image\//i.test(msg.fileUrl) ||
    /\.(png|jpe?g|gif|webp|bmp)$/i.test(msg.fileName || '')
  );
}

export function extractHistoryItems(chat: ChatRoom | null | undefined): HistoryItem[] {
  if (!chat) return [];
  const items: HistoryItem[] = [];
  chat.messages.forEach((m) => {
    if (m.type === 'audio' && m.fileUrl && isSafeDownloadUrl(m.fileUrl)) {
      items.push({
        id: `${m.id}_audio`,
        kind: 'audio',
        name: m.fileName || 'Pesan Suara',
        url: m.fileUrl,
        senderName: m.senderName,
        time: formatExactTimestamp(m),
      });
    } else if (m.type === 'file' && m.fileUrl && isSafeDownloadUrl(m.fileUrl)) {
      items.push({
        id: `${m.id}_file`,
        kind: isImageMessage(m) ? 'image' : 'file',
        name: m.fileName || 'Lampiran',
        url: m.fileUrl,
        senderName: m.senderName,
        time: formatExactTimestamp(m),
      });
    }
    extractUrls(m.text).forEach((url, idx) => {
      items.push({
        id: `${m.id}_link_${idx}`,
        kind: 'link',
        name: url,
        url,
        senderName: m.senderName,
        time: formatExactTimestamp(m),
      });
    });
  });
  return items.reverse();
}

export function generateOtpCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function sanitizeOtpInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function isDuplicateUserEmail(
  users: User[],
  email: string,
  excludeUserId?: string
): boolean {
  const normalized = email.trim().toLowerCase();
  return users.some(
    (u) =>
      u.id !== excludeUserId &&
      (u.email.toLowerCase() === normalized || u.id.toLowerCase() === normalized)
  );
}

export interface MatchedMessageResult {
  chatId: string;
  chatName: string;
  chatType: ChatRoom['type'];
  messageId: string;
  senderName: string;
  snippet: string;
  time: string;
  sentAt: string;
}

export function tokenizeSearchKeywords(query: string): string[] {
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean)
    )
  );
}

/**
 * Matches only when EVERY whitespace-separated keyword appears in the haystack.
 */
export function matchesAllKeywords(haystack: string, query: string): boolean {
  const tokens = tokenizeSearchKeywords(query);
  if (tokens.length === 0) return true;
  const lower = haystack.toLowerCase();
  return tokens.every((token) => lower.includes(token));
}

export function searchWorkspace(
  chats: ChatRoom[],
  users: User[],
  currentUserId: string,
  query: string
): {
  matchedChats: ChatRoom[];
  matchedUsers: User[];
  matchedMessages: MatchedMessageResult[];
} {
  const approvedOthers = users.filter(
    (u) => u.status === 'approved' && u.id !== currentUserId
  );

  const nonDmChats = chats.filter((c) => c.type !== 'dm');
  const tokens = tokenizeSearchKeywords(query);

  if (tokens.length === 0) {
    return {
      matchedChats: nonDmChats,
      matchedUsers: approvedOthers,
      matchedMessages: [],
    };
  }

  const matchedChats = nonDmChats.filter((c) => {
    const flags = [
      c.type === 'channel' ? 'channel saluran' : 'group grup',
      c.trainerOnly ? 'trainer khusus trainer' : '',
      c.locked ? 'locked terkunci' : '',
    ].join(' ');
    const msgText = c.messages
      .map((m) => `${m.senderName} ${m.text || ''} ${m.fileName || ''}`)
      .join(' ');
    const haystack = `${c.name} ${c.desc || ''} ${flags} ${msgText}`;
    return matchesAllKeywords(haystack, query);
  });

  const matchedUsers = approvedOthers.filter((u) => {
    const haystack = [
      u.name,
      u.email,
      u.id,
      u.role,
      u.position || '',
      u.dept || '',
      u.workId || '',
      u.phone || '',
      u.bio || '',
    ].join(' ');
    return matchesAllKeywords(haystack, query);
  });

  const matchedMessages: MatchedMessageResult[] = [];
  chats.forEach((c) => {
    const isDmForMe = c.type === 'dm' && (c.participants || []).includes(currentUserId);
    if (c.type === 'dm' && !isDmForMe) return;
    c.messages.forEach((m) => {
      const haystack = `${c.name} ${m.senderName} ${m.text || ''} ${m.fileName || ''}`;
      if (matchesAllKeywords(haystack, query)) {
        matchedMessages.push({
          chatId: c.id,
          chatName: c.name,
          chatType: c.type,
          messageId: m.id,
          senderName: m.senderName,
          snippet: m.text || m.fileName || 'Lampiran',
          time: m.time,
          sentAt: m.sentAt || '',
        });
      }
    });
  });

  matchedMessages.sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''));

  return {
    matchedChats,
    matchedUsers,
    matchedMessages: matchedMessages.slice(0, 40),
  };
}

export function filterWfmRows(data: WfmScheduleData | null | undefined, query: string): string[][] {
  if (!data) return [];
  if (tokenizeSearchKeywords(query).length === 0) return data.rows;
  return data.rows.filter((row) => matchesAllKeywords(row.join(' '), query));
}

export function makeInitialsAvatar(name: string, colorHex = 'ef4444'): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = (parts.length >= 2 ? parts[0][0] + parts[1][0] : (parts[0] || 'MN').slice(0, 2)).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#${colorHex}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="800" fill="#ffffff">${initials}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
