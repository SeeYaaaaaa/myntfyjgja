import {
  onAuthStateChanged,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  firebaseProjectId,
  handleFirestoreError,
  signInWithGoogle,
  signOutCloud,
  withTimeout,
} from '../firebase';
import type {
  ChatRoom,
  DashboardAutoRefreshSec,
  Message,
  NotificationItem,
  OnDutyAgent,
  OnDutySheetData,
  User,
  WfmScheduleData,
  WfmScheduleMap,
} from '../types/chat';

const DEFAULT_WORKSPACE_ID = 'lionparcel_jogja';
const ON_DUTY_SETTING_DOC_ID = 'on_duty_config';
const ADMIN_BOOTSTRAP_EMAIL = 'agungsamudroo@gmail.com';
const ALLOWED_REFRESH_SECS: readonly DashboardAutoRefreshSec[] = [0, 10, 30, 60, 300];
const MAX_REACTIONS_JSON = 1500;
const MAX_ON_DUTY_SYNC_ROWS = 180;

const clampStr = (val: string | undefined, max: number): string =>
  String(val ?? '').slice(0, max);

const safeDocId = (raw: string): string => {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'default_id';
};

const safeHttpUrl = (raw: string | undefined, maxLen = 500): string => {
  const trimmed = (raw || '').trim().slice(0, maxLen);
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
};

const normalizeRefreshSec = (val: unknown): DashboardAutoRefreshSec => {
  const num = Number(val);
  return ALLOWED_REFRESH_SECS.includes(num as DashboardAutoRefreshSec)
    ? (num as DashboardAutoRefreshSec)
    : 0;
};

export function serializeReactions(reactions?: Record<string, string[]>): string {
  if (!reactions) return '';
  const cleaned: Record<string, string[]> = {};
  for (const [emoji, list] of Object.entries(reactions)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    cleaned[emoji.slice(0, 12)] = Array.from(
      new Set(list.filter((id) => typeof id === 'string' && id.length > 0).map((id) => id.slice(0, 128)))
    ).slice(0, 40);
  }
  if (Object.keys(cleaned).length === 0) return '';
  const json = JSON.stringify(cleaned);
  return json.length <= MAX_REACTIONS_JSON ? json : '';
}

export function parseReactions(raw: unknown): Record<string, string[]> | undefined {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > MAX_REACTIONS_JSON) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue;
      const ids = v.filter((id): id is string => typeof id === 'string' && id.length > 0);
      if (ids.length > 0) out[k] = ids;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

const mapDisplayRole = (
  _user: User | null | undefined,
  fbUser: FirebaseUser
): 'Staff' | 'Leader' | 'Trainer' | 'Admin' => {
  // Firestore rules reserve role elevation to Admin; keep job title in `position`
  if (fbUser.email === ADMIN_BOOTSTRAP_EMAIL && fbUser.emailVerified) return 'Admin';
  return 'Staff';
};

export interface WorkspaceSyncResult {
  syncedChannels: number;
  syncedMessages: number;
  syncedSchedules: number;
}

export interface RemoteMemberPresence {
  id: string;
  displayName: string;
  role: 'Staff' | 'Leader' | 'Trainer' | 'Admin';
  position: string;
  dept: string;
  online: boolean;
  lastSeenMs: number;
}

export interface RemoteOnDutyConfig {
  sourceUrl: string;
  autoRefreshSec: DashboardAutoRefreshSec;
  updatedBy: string;
}

export interface RemoteDmThread {
  id: string;
  participantIds: string[];
  participantNames: string;
}

export type SnapshotErrorCallback = (message: string) => void;

export interface CloudWorkspaceSync {
  projectId: string;
  getCurrentUid: () => string | null;
  subscribeAuth: (cb: (user: FirebaseUser | null) => void) => () => void;
  connectGoogle: () => Promise<FirebaseUser>;
  disconnectCloud: () => Promise<void>;
  ensureWorkspaceMember: (appUser: User | null) => Promise<void>;
  syncMemberPresence: (appUser: User | null, online: boolean) => Promise<void>;
  syncChannelMeta: (chat: ChatRoom, dashboardUrl?: string) => Promise<void>;
  syncMessage: (channelId: string, msg: Message) => Promise<void>;
  updateMessageText: (channelId: string, messageId: string, newText: string, isDm?: boolean) => Promise<void>;
  updateMessageReactions: (
    channelId: string,
    messageId: string,
    reactions: Record<string, string[]> | undefined,
    isDm?: boolean
  ) => Promise<void>;
  deleteMessage: (channelId: string, messageId: string, isDm?: boolean) => Promise<void>;
  ensureDmThread: (dmId: string, otherUserId: string, participantNames: string) => Promise<void>;
  syncDmMessage: (dmId: string, msg: Message) => Promise<void>;
  syncNotification: (notif: NotificationItem) => Promise<void>;
  markNotificationRead: (notifId: string) => Promise<void>;
  syncScheduleMeta: (channelId: string, schedule: WfmScheduleData) => Promise<void>;
  syncOnDutyConfig: (config: RemoteOnDutyConfig) => Promise<void>;
  replaceOnDutyAgents: (agents: OnDutyAgent[]) => Promise<void>;
  syncWorkspaceSnapshot: (payload: {
    appUser: User | null;
    chats: ChatRoom[];
    dashboardLinks: Record<string, string>;
    schedules: WfmScheduleMap;
    onDutySheet?: OnDutySheetData | null;
  }) => Promise<WorkspaceSyncResult>;
  subscribeChannelList: (
    onUpdate: (rooms: Partial<ChatRoom & { dashboardUrl?: string }>[]) => void,
    onError?: SnapshotErrorCallback
  ) => Unsubscribe;
  subscribeDmThreads: (
    onUpdate: (threads: RemoteDmThread[]) => void,
    onError?: SnapshotErrorCallback
  ) => Unsubscribe;
  subscribeMessages: (
    channelId: string,
    onUpdate: (messages: Partial<Message>[], deletedIds: string[]) => void,
    options?: { isDm?: boolean; onError?: SnapshotErrorCallback }
  ) => Unsubscribe;
  subscribeMembers: (
    onUpdate: (members: RemoteMemberPresence[]) => void,
    onError?: SnapshotErrorCallback
  ) => Unsubscribe;
  subscribeNotifications: (
    onUpdate: (items: NotificationItem[]) => void,
    onError?: SnapshotErrorCallback
  ) => Unsubscribe;
  subscribeOnDutyConfig: (
    onUpdate: (config: RemoteOnDutyConfig | null) => void,
    onError?: SnapshotErrorCallback
  ) => Unsubscribe;
  subscribeOnDutyAgents: (
    onUpdate: (agents: OnDutyAgent[]) => void,
    onError?: SnapshotErrorCallback
  ) => Unsubscribe;
}

function getVerifiedUser(): FirebaseUser | null {
  const u = auth.currentUser;
  if (!u || !u.emailVerified) return null;
  return u;
}

function reportSnapshotError(
  error: unknown,
  op: OperationType,
  path: string,
  onError?: SnapshotErrorCallback
): void {
  try {
    handleFirestoreError(error, op, path);
  } catch {
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (onError) {
      if (rawMsg.toLowerCase().includes('quota')) {
        onError('Kuota Firestore harian tercapai. Coba lagi nanti.');
      } else if (rawMsg.toLowerCase().includes('permission')) {
        onError('Akses sinkronisasi ditolak. Coba hubungkan ulang akun Google.');
      } else {
        onError('Koneksi cloud terganggu. Mencoba menyambungkan ulang...');
      }
    }
  }
}

let cachedSync: CloudWorkspaceSync | null = null;
let workspaceExistsConfirmed = false;

export function getCloudSyncClient(): CloudWorkspaceSync {
  if (cachedSync) return cachedSync;

  cachedSync = {
    projectId: firebaseProjectId,

    getCurrentUid: () => getVerifiedUser()?.uid || null,

    subscribeAuth: (cb) => onAuthStateChanged(auth, cb),

    connectGoogle: async () => {
      const cred = await signInWithGoogle();
      return cred.user;
    },

    disconnectCloud: async () => {
      await signOutCloud();
    },

    ensureWorkspaceMember: async (appUser) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;

      const wsPath = `workspaces/${DEFAULT_WORKSPACE_ID}`;
      const wsRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID);
      if (!workspaceExistsConfirmed) {
        try {
          const wsSnap = await withTimeout(getDoc(wsRef), 10_000, 'cloud/timeout');
          if (!wsSnap.exists()) {
            await withTimeout(
              setDoc(wsRef, {
                name: 'Lionparcel Jogjakarta',
                ownerId: fbUser.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              10_000,
              'cloud/timeout'
            );
          }
          workspaceExistsConfirmed = true;
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, wsPath);
        }
      }

      const memberPath = `${wsPath}/members/${fbUser.uid}`;
      const memberRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'members', fbUser.uid);
      const privatePath = `${wsPath}/member_private/${fbUser.uid}`;
      const privateRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'member_private',
        fbUser.uid
      );

      const displayName = clampStr(
        appUser?.name || fbUser.displayName || 'Anggota',
        100
      );
      const position = clampStr(appUser?.position || '', 100);
      const dept = clampStr(appUser?.dept || 'Lionparcel Jogjakarta', 100);

      const syncPublicMember = async () => {
        try {
          const existingMember = await withTimeout(getDoc(memberRef), 10_000, 'cloud/timeout');
          if (!existingMember.exists()) {
            await withTimeout(
              setDoc(memberRef, {
                ownerId: fbUser.uid,
                displayName,
                role: mapDisplayRole(appUser, fbUser),
                position,
                dept,
                online: true,
                lastSeenMs: Date.now(),
                updatedAt: serverTimestamp(),
              }),
              10_000,
              'cloud/timeout'
            );
          } else {
            await withTimeout(
              updateDoc(memberRef, {
                displayName,
                position,
                dept,
                online: true,
                lastSeenMs: Date.now(),
                updatedAt: serverTimestamp(),
              }),
              10_000,
              'cloud/timeout'
            );
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, memberPath);
        }
      };

      // Isolate PII into member_private in the background so slow reads never block realtime chat
      const syncPrivateMember = async () => {
        try {
          const payload = {
            ownerId: fbUser.uid,
            email: clampStr(fbUser.email || appUser?.email || '', 160),
            phone: clampStr(appUser?.phone || '', 32),
            workId: clampStr(appUser?.workId || '', 40),
            updatedAt: serverTimestamp(),
          };
          const existingPriv = await withTimeout(getDoc(privateRef), 10_000, 'cloud/timeout');
          if (!existingPriv.exists()) {
            await withTimeout(setDoc(privateRef, payload), 10_000, 'cloud/timeout');
          } else {
            await withTimeout(
              updateDoc(privateRef, {
                email: payload.email,
                phone: payload.phone,
                workId: payload.workId,
                updatedAt: serverTimestamp(),
              }),
              10_000,
              'cloud/timeout'
            );
          }
        } catch (err) {
          console.warn(`Non-blocking member_private sync warning (${privatePath}):`, err);
        }
      };

      await syncPublicMember();
      void syncPrivateMember();
    },

    syncMemberPresence: async (appUser, online) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const memberRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'members', fbUser.uid);
      try {
        await updateDoc(memberRef, {
          displayName: clampStr(appUser?.name || fbUser.displayName || 'Anggota', 100),
          position: clampStr(appUser?.position || '', 100),
          dept: clampStr(appUser?.dept || 'Lionparcel Jogjakarta', 100),
          online,
          lastSeenMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Presence update may run during sign-out or before initial bootstrap completes
      }
    },

    syncChannelMeta: async (chat, dashboardUrl) => {
      const fbUser = getVerifiedUser();
      if (!fbUser || chat.type === 'dm') return;
      const chId = safeDocId(chat.id);
      const chPath = `workspaces/${DEFAULT_WORKSPACE_ID}/channels/${chId}`;
      const chRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'channels', chId);
      try {
        const snap = await getDoc(chRef);
        const safeUrl = safeHttpUrl(dashboardUrl);
        if (!snap.exists()) {
          await setDoc(chRef, {
            name: clampStr(chat.name, 100),
            type: chat.type === 'channel' ? 'channel' : 'group',
            desc: clampStr(chat.desc || '', 240),
            trainerOnly: Boolean(chat.trainerOnly),
            locked: Boolean(chat.locked),
            ownerId: fbUser.uid,
            pinnedMessageId: clampStr(chat.pinnedMessageId || '', 128),
            dashboardUrl: safeUrl,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(chRef, {
            pinnedMessageId: clampStr(chat.pinnedMessageId || '', 128),
            dashboardUrl: safeUrl,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, chPath);
      }
    },

    syncMessage: async (channelId, msg) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const chId = safeDocId(channelId);
      const msgId = safeDocId(msg.id);
      const msgPath = `workspaces/${DEFAULT_WORKSPACE_ID}/channels/${chId}/messages/${msgId}`;
      const msgRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'channels',
        chId,
        'messages',
        msgId
      );
      try {
        const isAudio = msg.type === 'audio';
        const reactionsJson = serializeReactions(msg.reactions);
        await setDoc(msgRef, {
          authorId: fbUser.uid,
          senderName: clampStr(msg.senderName, 100),
          text: clampStr(
            isAudio ? msg.text || '🎤 Pesan suara' : msg.text || '',
            4000
          ),
          time: clampStr(msg.time || '', 20),
          sentAt: clampStr(msg.sentAt || new Date().toISOString(), 40),
          msgType: msg.type === 'file' || isAudio ? 'file' : 'text',
          fileName: clampStr(
            isAudio ? msg.fileName || 'pesan-suara.webm' : msg.fileName || '',
            180
          ),
          reactionsJson,
          edited: Boolean(msg.edited),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    },

    updateMessageText: async (channelId, messageId, newText, isDm = false) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const roomId = safeDocId(channelId);
      const msgId = safeDocId(messageId);
      const colName = isDm ? 'dms' : 'channels';
      const msgPath = `workspaces/${DEFAULT_WORKSPACE_ID}/${colName}/${roomId}/messages/${msgId}`;
      const msgRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, colName, roomId, 'messages', msgId);
      try {
        await updateDoc(msgRef, {
          text: clampStr(newText, 4000),
          edited: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, msgPath);
      }
    },

    updateMessageReactions: async (channelId, messageId, reactions, isDm = false) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const roomId = safeDocId(channelId);
      const msgId = safeDocId(messageId);
      const colName = isDm ? 'dms' : 'channels';
      const msgPath = `workspaces/${DEFAULT_WORKSPACE_ID}/${colName}/${roomId}/messages/${msgId}`;
      const msgRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, colName, roomId, 'messages', msgId);
      try {
        await updateDoc(msgRef, {
          reactionsJson: serializeReactions(reactions),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, msgPath);
      }
    },

    deleteMessage: async (channelId, messageId, isDm = false) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const roomId = safeDocId(channelId);
      const msgId = safeDocId(messageId);
      const colName = isDm ? 'dms' : 'channels';
      const msgPath = `workspaces/${DEFAULT_WORKSPACE_ID}/${colName}/${roomId}/messages/${msgId}`;
      const msgRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, colName, roomId, 'messages', msgId);
      try {
        await deleteDoc(msgRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, msgPath);
      }
    },

    ensureDmThread: async (dmId, otherUserId, participantNames) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const cleanDmId = safeDocId(dmId);
      const cleanOtherId = safeDocId(otherUserId);
      const participantIds = [fbUser.uid, cleanOtherId].sort();
      const dmPath = `workspaces/${DEFAULT_WORKSPACE_ID}/dms/${cleanDmId}`;
      const dmRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'dms', cleanDmId);
      try {
        const snap = await getDoc(dmRef);
        if (!snap.exists()) {
          await setDoc(dmRef, {
            ownerId: fbUser.uid,
            participantIds,
            participantNames: clampStr(participantNames, 200),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, dmPath);
      }
    },

    syncDmMessage: async (dmId, msg) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const cleanDmId = safeDocId(dmId);
      const msgId = safeDocId(msg.id);
      const msgPath = `workspaces/${DEFAULT_WORKSPACE_ID}/dms/${cleanDmId}/messages/${msgId}`;
      const msgRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'dms',
        cleanDmId,
        'messages',
        msgId
      );
      try {
        const isAudio = msg.type === 'audio';
        await setDoc(msgRef, {
          authorId: fbUser.uid,
          senderName: clampStr(msg.senderName, 100),
          text: clampStr(
            isAudio ? msg.text || '🎤 Pesan suara' : msg.text || '',
            4000
          ),
          time: clampStr(msg.time || '', 20),
          sentAt: clampStr(msg.sentAt || new Date().toISOString(), 40),
          msgType: msg.type === 'file' || isAudio ? 'file' : 'text',
          fileName: clampStr(
            isAudio ? msg.fileName || 'pesan-suara.webm' : msg.fileName || '',
            180
          ),
          reactionsJson: serializeReactions(msg.reactions),
          edited: Boolean(msg.edited),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      }
    },

    syncNotification: async (notif) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const notifId = safeDocId(notif.id);
      const notifPath = `workspaces/${DEFAULT_WORKSPACE_ID}/notifications/${notifId}`;
      const notifRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'notifications',
        notifId
      );
      try {
        await setDoc(notifRef, {
          ownerId: fbUser.uid,
          toUserId: safeDocId(notif.toUserId),
          fromName: clampStr(notif.fromName || fbUser.displayName || 'Anggota', 120),
          chatId: safeDocId(notif.chatId),
          chatName: clampStr(notif.chatName || 'Ruang', 120),
          text: clampStr(notif.text || '', 500),
          time: clampStr(notif.time || '', 20),
          read: Boolean(notif.read),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, notifPath);
      }
    },

    markNotificationRead: async (notifId) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const cleanId = safeDocId(notifId);
      const notifRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'notifications',
        cleanId
      );
      try {
        await updateDoc(notifRef, {
          read: true,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Notification may exist only locally
      }
    },

    syncScheduleMeta: async (channelId, schedule) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const sId = safeDocId(channelId);
      const sPath = `workspaces/${DEFAULT_WORKSPACE_ID}/schedules/${sId}`;
      const sRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'schedules', sId);
      try {
        const headers = schedule.headers
          .slice(0, 25)
          .map((h) => clampStr(String(h), 100));
        await setDoc(sRef, {
          ownerId: fbUser.uid,
          fileName: clampStr(schedule.fileName, 180),
          uploadedBy: clampStr(schedule.uploadedBy, 100),
          headers,
          rowCount: Math.min(Math.max(0, schedule.rows.length), 5000),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, sPath);
      }
    },

    syncOnDutyConfig: async (config) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const settingPath = `workspaces/${DEFAULT_WORKSPACE_ID}/settings/${ON_DUTY_SETTING_DOC_ID}`;
      const settingRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'settings',
        ON_DUTY_SETTING_DOC_ID
      );
      const sourceUrl = safeHttpUrl(config.sourceUrl, 1024);
      const autoRefreshSec = normalizeRefreshSec(config.autoRefreshSec);
      const updatedBy =
        clampStr(config.updatedBy || fbUser.displayName || 'Anggota', 100) || 'Anggota';
      try {
        const snap = await getDoc(settingRef);
        if (!snap.exists()) {
          await setDoc(settingRef, {
            ownerId: fbUser.uid,
            sourceUrl,
            autoRefreshSec,
            updatedBy,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(settingRef, {
            sourceUrl,
            autoRefreshSec,
            updatedBy,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, settingPath);
      }
    },

    replaceOnDutyAgents: async (agents) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return;
      const colPath = `workspaces/${DEFAULT_WORKSPACE_ID}/on_duty_agents`;
      const colRef = collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'on_duty_agents');
      try {
        const capped = agents.slice(0, MAX_ON_DUTY_SYNC_ROWS);
        const existingSnap = await getDocs(query(colRef, limit(250)));
        const incomingIds = new Set(capped.map((a) => safeDocId(a.id)));
        const batch = writeBatch(db);

        existingSnap.docs.forEach((d) => {
          if (!incomingIds.has(d.id)) {
            batch.delete(d.ref);
          }
        });

        capped.forEach((agent) => {
          const docRef = doc(colRef, safeDocId(agent.id));
          const exists = existingSnap.docs.some((d) => d.id === safeDocId(agent.id));
          const payload = {
            name: clampStr(agent.name || 'Agent', 100) || 'Agent',
            team: clampStr(agent.team || '', 100),
            shiftCode: clampStr(agent.shiftCode || '', 40),
            shiftHours: clampStr(agent.shiftHours || '', 40),
            breakTime: clampStr(agent.breakTime || '', 40),
            date: clampStr(agent.date || '', 40),
            status: clampStr(agent.status || '', 40),
            isOff: Boolean(agent.isOff),
            updatedAt: serverTimestamp(),
          };
          if (exists) {
            batch.update(docRef, payload);
          } else {
            batch.set(docRef, {
              ownerId: fbUser.uid,
              ...payload,
            });
          }
        });

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, colPath);
      }
    },

    syncWorkspaceSnapshot: async ({
      appUser,
      chats,
      dashboardLinks,
      schedules,
      onDutySheet,
    }) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) {
        return { syncedChannels: 0, syncedMessages: 0, syncedSchedules: 0 };
      }
      await cachedSync!.ensureWorkspaceMember(appUser);

      let syncedChannels = 0;
      let syncedMessages = 0;
      let syncedSchedules = 0;

      const rooms = chats.filter((c) => c.type !== 'dm');
      for (const room of rooms) {
        await cachedSync!.syncChannelMeta(room, dashboardLinks[room.id]);
        syncedChannels += 1;

        const recentMsgs = room.messages.slice(-25);
        for (const msg of recentMsgs) {
          const msgRef = doc(
            db,
            'workspaces',
            DEFAULT_WORKSPACE_ID,
            'channels',
            safeDocId(room.id),
            'messages',
            safeDocId(msg.id)
          );
          const snap = await getDoc(msgRef);
          if (!snap.exists()) {
            await cachedSync!.syncMessage(room.id, msg);
            syncedMessages += 1;
          }
        }

        const sched = schedules[room.id];
        if (sched) {
          await cachedSync!.syncScheduleMeta(room.id, sched);
          syncedSchedules += 1;
        }
      }

      if (onDutySheet) {
        await cachedSync!.syncOnDutyConfig({
          sourceUrl: onDutySheet.sourceUrl || '',
          autoRefreshSec: 0,
          updatedBy: appUser?.name || fbUser.displayName || 'Anggota',
        });
        if (onDutySheet.agents.length > 0) {
          await cachedSync!.replaceOnDutyAgents(onDutySheet.agents);
        }
      }

      return { syncedChannels, syncedMessages, syncedSchedules };
    },

    subscribeChannelList: (onUpdate, onError) => {
      if (!getVerifiedUser()) return () => {};
      const path = `workspaces/${DEFAULT_WORKSPACE_ID}/channels`;
      const q = query(
        collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'channels'),
        limit(50)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          const list = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: typeof data.name === 'string' ? data.name : d.id,
              type: (data.type === 'group' ? 'group' : 'channel') as ChatRoom['type'],
              desc: typeof data.desc === 'string' ? data.desc : '',
              trainerOnly: Boolean(data.trainerOnly),
              locked: Boolean(data.locked),
              pinnedMessageId:
                typeof data.pinnedMessageId === 'string' && data.pinnedMessageId
                  ? data.pinnedMessageId
                  : null,
              dashboardUrl:
                typeof data.dashboardUrl === 'string' ? data.dashboardUrl : '',
            };
          });
          onUpdate(list);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path, onError);
        }
      );
    },

    subscribeDmThreads: (onUpdate, onError) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return () => {};
      const path = `workspaces/${DEFAULT_WORKSPACE_ID}/dms`;
      const q = query(
        collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'dms'),
        where('participantIds', 'array-contains', fbUser.uid),
        limit(50)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          const list: RemoteDmThread[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              participantIds: Array.isArray(data.participantIds)
                ? data.participantIds.filter((v): v is string => typeof v === 'string')
                : [],
              participantNames:
                typeof data.participantNames === 'string' ? data.participantNames : 'Chat Pribadi',
            };
          });
          onUpdate(list);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path, onError);
        }
      );
    },

    subscribeMessages: (channelId, onUpdate, options) => {
      if (!getVerifiedUser()) return () => {};
      const isDm = Boolean(options?.isDm);
      const colName = isDm ? 'dms' : 'channels';
      const chId = safeDocId(channelId);
      const path = `workspaces/${DEFAULT_WORKSPACE_ID}/${colName}/${chId}/messages`;
      const q = query(
        collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, colName, chId, 'messages'),
        limit(120)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          const deletedIds: string[] = [];
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'removed') {
              deletedIds.push(change.doc.id);
            }
          });
          const msgs: Partial<Message>[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              senderId: typeof data.authorId === 'string' ? data.authorId : '',
              senderName:
                typeof data.senderName === 'string' ? data.senderName : 'Anggota',
              text: typeof data.text === 'string' ? data.text : '',
              time: typeof data.time === 'string' ? data.time : '',
              sentAt: typeof data.sentAt === 'string' ? data.sentAt : '',
              type: data.msgType === 'file' ? 'file' : 'text',
              fileName: typeof data.fileName === 'string' ? data.fileName : undefined,
              reactions: parseReactions(data.reactionsJson),
              edited: Boolean(data.edited),
            };
          });
          onUpdate(msgs, deletedIds);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path, options?.onError);
        }
      );
    },

    subscribeMembers: (onUpdate, onError) => {
      if (!getVerifiedUser()) return () => {};
      const path = `workspaces/${DEFAULT_WORKSPACE_ID}/members`;
      const q = query(
        collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'members'),
        limit(100)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          const members: RemoteMemberPresence[] = snapshot.docs.map((d) => {
            const data = d.data();
            const roleVal =
              data.role === 'Admin' ||
              data.role === 'Trainer' ||
              data.role === 'Leader'
                ? data.role
                : 'Staff';
            return {
              id: d.id,
              displayName:
                typeof data.displayName === 'string' ? data.displayName : 'Anggota',
              role: roleVal,
              position: typeof data.position === 'string' ? data.position : '',
              dept: typeof data.dept === 'string' ? data.dept : '',
              online: Boolean(data.online),
              lastSeenMs:
                typeof data.lastSeenMs === 'number' && Number.isFinite(data.lastSeenMs)
                  ? data.lastSeenMs
                  : 0,
            };
          });
          onUpdate(members);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path, onError);
        }
      );
    },

    subscribeNotifications: (onUpdate, onError) => {
      const fbUser = getVerifiedUser();
      if (!fbUser) return () => {};
      const path = `workspaces/${DEFAULT_WORKSPACE_ID}/notifications`;
      const q = query(
        collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'notifications'),
        where('toUserId', '==', fbUser.uid),
        limit(60)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          const items: NotificationItem[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              toUserId: typeof data.toUserId === 'string' ? data.toUserId : fbUser.uid,
              fromName: typeof data.fromName === 'string' ? data.fromName : 'Anggota',
              chatId: typeof data.chatId === 'string' ? data.chatId : '',
              chatName: typeof data.chatName === 'string' ? data.chatName : 'Ruang',
              text: typeof data.text === 'string' ? data.text : '',
              time: typeof data.time === 'string' ? data.time : '',
              read: Boolean(data.read),
              popupShown: Boolean(data.read),
            };
          });
          onUpdate(items);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path, onError);
        }
      );
    },

    subscribeOnDutyConfig: (onUpdate, onError) => {
      if (!getVerifiedUser()) return () => {};
      const settingPath = `workspaces/${DEFAULT_WORKSPACE_ID}/settings/${ON_DUTY_SETTING_DOC_ID}`;
      const settingRef = doc(
        db,
        'workspaces',
        DEFAULT_WORKSPACE_ID,
        'settings',
        ON_DUTY_SETTING_DOC_ID
      );
      return onSnapshot(
        settingRef,
        (snap) => {
          if (!snap.exists()) {
            onUpdate(null);
            return;
          }
          const data = snap.data();
          onUpdate({
            sourceUrl: safeHttpUrl(
              typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
              1024
            ),
            autoRefreshSec: normalizeRefreshSec(data.autoRefreshSec),
            updatedBy:
              typeof data.updatedBy === 'string' ? data.updatedBy : 'Anggota',
          });
        },
        (error) => {
          reportSnapshotError(error, OperationType.GET, settingPath, onError);
        }
      );
    },

    subscribeOnDutyAgents: (onUpdate, onError) => {
      if (!getVerifiedUser()) return () => {};
      const path = `workspaces/${DEFAULT_WORKSPACE_ID}/on_duty_agents`;
      const q = query(
        collection(db, 'workspaces', DEFAULT_WORKSPACE_ID, 'on_duty_agents'),
        limit(200)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          const agents: OnDutyAgent[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: typeof data.name === 'string' ? data.name : 'Agent',
              team: typeof data.team === 'string' ? data.team : '',
              shiftCode: typeof data.shiftCode === 'string' ? data.shiftCode : '',
              shiftHours: typeof data.shiftHours === 'string' ? data.shiftHours : '',
              breakTime: typeof data.breakTime === 'string' ? data.breakTime : '',
              date: typeof data.date === 'string' ? data.date : '',
              status: typeof data.status === 'string' ? data.status : '',
              isOff: Boolean(data.isOff),
            };
          });
          agents.sort((a, b) => a.name.localeCompare(b.name, 'id'));
          onUpdate(agents);
        },
        (error) => {
          reportSnapshotError(error, OperationType.LIST, path, onError);
        }
      );
    },
  };

  return cachedSync;
}
