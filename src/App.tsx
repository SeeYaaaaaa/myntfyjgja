import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { AuthScreen } from './components/AuthScreen';
import { BottomTabBar } from './components/BottomTabBar';
import {
  AdminModal,
  BgModal,
  NotifModal,
  OwnerProfileModal,
  SettingsHubModal,
} from './components/AccountModals';
import {
  GroupSettingsModal,
  HistoryModal,
  NewChatModal,
  ReadInfoModal,
  WfmScheduleModal,
} from './components/ChatModals';
import { ScheduleAgentOnDutyView } from './components/AgentOnDutyView';
import { ChatPanel } from './components/ChatPanel';
import { ContactsView, type ContactsSubTab } from './components/ContactsView';
import { DashboardFullView } from './components/DashboardFullView';
import { ShiftRemindersModal } from './components/ShiftRemindersModal';
import { Sidebar } from './components/Sidebar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ToastContainer } from './components/ToastContainer';
import { useVisualViewport } from './hooks/useVisualViewport';
import type {
  BgConfig,
  ChatRoom,
  CloudSyncMeta,
  Message,
  NotificationItem,
  OnDutySheetData,
  PresenceMap,
  ReplyReference,
  ShiftReminder,
  TabKey,
  ToastItem,
  User,
  UserRole,
  WfmScheduleData,
  WfmScheduleMap,
} from './types/chat';
import {
  MAX_UPLOAD_BYTES,
  extractTaggedUsers,
  getDmChatId,
  getUnreadCountForChat,
  isChatAdmin,
  isMainAdmin,
  isPriorityRole,
  isSafeImageUrl,
  makeInitialsAvatar,
} from './utils/chatLogic';
import { auth, formatCloudAuthError, testConnection } from './firebase';
import { getCloudSyncClient } from './utils/firebaseSync';
import {
  getNotificationPermission,
  requestNotificationPermission,
  sendLocalPushNotification,
  type PushPermissionState,
} from './utils/pushNotifications';
import { exportWorkspaceSummaryXlsx } from './utils/reportExport';
import { getDueReminders } from './utils/shiftReminders';
import {
  STORAGE_KEYS,
  isUserOnlineStatus,
  loadBgConfig,
  loadChats,
  loadCloudSyncMeta,
  loadDashboardLinks,
  loadNotifications,
  loadOnDutySheet,
  loadPresence,
  loadPushEnabled,
  loadShiftReminders,
  loadUsers,
  loadWfmSchedules,
  saveBgConfig,
  saveChats,
  saveCloudSyncMeta,
  saveDashboardLinks,
  saveNotifications,
  saveOnDutySheet,
  savePresence,
  savePushEnabled,
  saveShiftReminders,
  saveUsers,
  saveWfmSchedules,
} from './utils/storage';

export default function App() {
  useVisualViewport();
  const [users, setUsers] = useState<User[]>(() => loadUsers());
  const [chats, setChats] = useState<ChatRoom[]>(() => loadChats());
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadNotifications()
  );
  const [dashboardLinks, setDashboardLinks] = useState<Record<string, string>>(() =>
    loadDashboardLinks()
  );
  const [presence, setPresence] = useState<PresenceMap>(() => loadPresence());
  const [bgConfig, setBgConfig] = useState<BgConfig>(() => loadBgConfig());
  const [wfmSchedules, setWfmSchedules] = useState<WfmScheduleMap>(() =>
    loadWfmSchedules()
  );
  const [reminders, setReminders] = useState<ShiftReminder[]>(() =>
    loadShiftReminders()
  );
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => loadPushEnabled());
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(() =>
    getNotificationPermission()
  );
  const [cloudSyncMeta, setCloudSyncMeta] = useState<CloudSyncMeta>(() =>
    loadCloudSyncMeta()
  );
  const [onDutySheet, setOnDutySheet] = useState<OnDutySheetData | null>(() =>
    loadOnDutySheet()
  );

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) === 'dark';
    } catch {
      return false;
    }
  });

  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_KEYS.session);
      if (!savedId) return null;
      const found = loadUsers().find((u) => u.id === savedId && u.status === 'approved');
      return found ? found.id : null;
    } catch {
      return null;
    }
  });

  const currentUser = useMemo(
    () =>
      currentUserId
        ? users.find((u) => u.id === currentUserId && u.status === 'approved') || null
        : null,
    [users, currentUserId]
  );

  const [activeChatId, setActiveChatId] = useState<string>(() => {
    const initialChats = loadChats();
    return initialChats[0]?.id || 'ch_general';
  });

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || chats[0] || null,
    [chats, activeChatId]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('chat');
  const [contactsSubTab, setContactsSubTab] = useState<ContactsSubTab>('list');
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [dashboardChatId, setDashboardChatId] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyReference | null>(null);
  const [jumpToMessageId, setJumpToMessageId] = useState<string | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [cloudUid, setCloudUid] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [authRefreshNonce, setAuthRefreshNonce] = useState(0);

  // Modals
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [readInfoMessage, setReadInfoMessage] = useState<Message | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [wfmOpen, setWfmOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsHubOpen, setSettingsHubOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);

  // Toasts & mention popups
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [tagPopups, setTagPopups] = useState<NotificationItem[]>([]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback(
    (message: string, type: 'info' | 'success' | 'error' = 'info') => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3500);
    },
    []
  );

  const warnIfStorageFailed = useCallback(
    (result: { ok: boolean; quotaExceeded?: boolean }) => {
      if (!result.ok) {
        showToast(
          result.quotaExceeded
            ? 'Penyimpanan penuh! Hapus file/gambar besar agar perubahan dapat disimpan.'
            : 'Gagal menyimpan data ke penyimpanan browser.',
          'error'
        );
      }
    },
    [showToast]
  );

  const cloudSync = useMemo(() => getCloudSyncClient(), []);
  const lastSyncedOnDutyKeyRef = useRef<string>('');
  const currentUserRef = useRef<User | null>(currentUser);
  currentUserRef.current = currentUser;
  const usersRef = useRef<User[]>(users);
  usersRef.current = users;

  const persistUsers = useCallback((next: User[]) => saveUsers(next), []);
  const persistChats = useCallback((next: ChatRoom[]) => saveChats(next), []);
  const persistNotifications = useCallback(
    (next: NotificationItem[]) => saveNotifications(next),
    []
  );
  const persistDashboardLinks = useCallback(
    (next: Record<string, string>) => saveDashboardLinks(next),
    []
  );
  const persistPresence = useCallback((next: PresenceMap) => savePresence(next), []);
  const persistWfmSchedules = useCallback(
    (next: WfmScheduleMap) => saveWfmSchedules(next),
    []
  );

  // Sync dark mode class, browser theme-color, and native StatusBar icon contrast
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const themeColor = isDark ? '#090c14' : '#f8fafc';
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', themeColor);
    });
    if (Capacitor.isNativePlatform()) {
      void (async () => {
        try {
          await StatusBar.setOverlaysWebView({ overlay: true });
          await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
          if (Capacitor.getPlatform() === 'android') {
            await StatusBar.setBackgroundColor({ color: '#00000000' });
          }
        } catch {
          // ignore if StatusBar plugin is unavailable
        }
      })();
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  // Cross-tab real-time sync via storage events
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.users) setUsers(loadUsers());
      else if (e.key === STORAGE_KEYS.chats) setChats(loadChats());
      else if (e.key === STORAGE_KEYS.notifications) setNotifications(loadNotifications());
      else if (e.key === STORAGE_KEYS.dashboard) setDashboardLinks(loadDashboardLinks());
      else if (e.key === STORAGE_KEYS.presence) setPresence(loadPresence());
      else if (e.key === STORAGE_KEYS.bg) setBgConfig(loadBgConfig());
      else if (e.key === STORAGE_KEYS.wfm) setWfmSchedules(loadWfmSchedules());
      else if (e.key === STORAGE_KEYS.reminders) setReminders(loadShiftReminders());
      else if (e.key === STORAGE_KEYS.cloudSyncMeta) setCloudSyncMeta(loadCloudSyncMeta());
      else if (e.key === STORAGE_KEYS.onDuty) setOnDutySheet(loadOnDutySheet());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Poll due shift reminders every 20 seconds and alert via toast + push notification
  useEffect(() => {
    if (!currentUser) return;
    const checkReminders = () => {
      const due = getDueReminders(reminders, Date.now());
      if (due.length === 0) return;
      const dueIds = new Set(due.map((d) => d.id));
      const stamp = new Date().toISOString();
      setReminders((prev) => {
        const next = prev.map((r) =>
          dueIds.has(r.id) ? { ...r, notifiedAt: stamp } : r
        );
        saveShiftReminders(next);
        return next;
      });
      due.forEach((r) => {
        const body = `Shift dimulai ${r.time} (${r.date})${r.roomName ? ` • ${r.roomName}` : ''}`;
        showToast(`⏰ Pengingat: ${r.title} (${r.time})`, 'info');
        if (pushEnabled && pushPermission === 'granted') {
          void sendLocalPushNotification({
            title: `Pengingat Shift: ${r.title}`,
            body,
            tag: `shift-${r.id}`,
          });
        }
      });
    };
    checkReminders();
    const timer = window.setInterval(checkReminders, 20_000);
    return () => window.clearInterval(timer);
  }, [currentUser, reminders, pushEnabled, pushPermission, showToast]);

  // Firebase Auth readiness gate — auto-connect immediately on every app launch
  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;
    let retryAttempt = 0;
    const retryDelaysMs = [2000, 5000, 10_000];

    const bootstrapCloud = () => {
      setCloudConnecting(true);
      void cloudSync
        .ensureWorkspaceMember(currentUserRef.current)
        .then(() => {
          if (!active) return;
          retryAttempt = 0;
          setCloudReady(true);
          setCloudError(null);
          setCloudConnecting(false);
        })
        .catch((err) => {
          console.warn('Cloud member bootstrap failed:', err);
          if (!active) return;
          setCloudReady(false);
          const raw = err instanceof Error ? err.message : '';
          const lower = raw.toLowerCase();
          const isQuota = lower.includes('quota');
          const isPermission = lower.includes('permission');
          const isTimeout = lower.includes('timeout') || lower.includes('batas waktu');

          if (!isQuota && !isPermission && retryAttempt < retryDelaysMs.length) {
            const delay = retryDelaysMs[retryAttempt];
            retryAttempt += 1;
            setCloudConnecting(true);
            setCloudError('Menyambungkan ulang ke Cloud...');
            retryTimer = window.setTimeout(() => {
              if (active) bootstrapCloud();
            }, delay);
            return;
          }

          setCloudConnecting(false);
          const friendly = isQuota
            ? 'Kuota Firestore harian tercapai. Coba lagi nanti.'
            : isPermission
              ? 'Akses workspace ditolak oleh aturan Firestore. Hubungkan ulang akun Anda.'
              : isTimeout
                ? 'Koneksi ke Cloud lambat (timeout). Aplikasi akan mencoba menyambung ulang otomatis.'
                : 'Gagal menyiapkan koneksi cloud. Coba hubungkan ulang akun Anda.';
          setCloudError(friendly);
          showToast(friendly, 'error');
        });
    };

    setCloudConnecting(true);
    if (typeof auth.authStateReady === 'function') {
      void auth
        .authStateReady()
        .catch(() => undefined)
        .finally(() => {
          if (!active) return;
          const fbUser = auth.currentUser;
          if (!fbUser || !fbUser.emailVerified) {
            setCloudConnecting(false);
          }
        });
    }

    const unsub = cloudSync.subscribeAuth((fbUser) => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      const verified = Boolean(fbUser && fbUser.emailVerified);
      setCloudConnected(verified);
      setCloudUid(verified && fbUser ? fbUser.uid : null);
      if (!verified) {
        setCloudReady(false);
        setCloudConnecting(false);
        setCloudError(null);
        return;
      }
      retryAttempt = 0;
      setCloudError(null);
      bootstrapCloud();
    });
    return () => {
      active = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      unsub();
    };
  }, [cloudSync, currentUserId, authRefreshNonce, showToast]);

  // Auto-reconnect Cloud when returning online or resuming the app from background
  useEffect(() => {
    const attemptReconnect = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void testConnection();
      if (cloudReady) return;
      const fbUser = auth.currentUser;
      if (fbUser) {
        void fbUser
          .reload()
          .catch(() => undefined)
          .finally(() => {
            setAuthRefreshNonce((n) => n + 1);
          });
      } else if (cloudError) {
        setAuthRefreshNonce((n) => n + 1);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        attemptReconnect();
      }
    };

    window.addEventListener('online', attemptReconnect);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', attemptReconnect);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [cloudReady, cloudError]);

  const handleCloudListenerError = useCallback((msg: string) => {
    setCloudError(msg);
  }, []);

  // Live Firestore listeners (strictly gated on cloudReady so zero bootstrap PERMISSION_DENIED race)
  useEffect(() => {
    if (!cloudReady) return;
    setCloudError(null);

    const unsubChannels = cloudSync.subscribeChannelList((remoteRooms) => {
      if (remoteRooms.length === 0) return;
      setChats((prev) => {
        const next = [...prev];
        let changed = false;
        remoteRooms.forEach((rm) => {
          if (!rm.id) return;
          const idx = next.findIndex((c) => c.id === rm.id);
          if (idx === -1) {
            next.push({
              id: rm.id,
              name: rm.name || rm.id,
              type: rm.type || 'channel',
              desc: rm.desc || '',
              trainerOnly: Boolean(rm.trainerOnly),
              locked: Boolean(rm.locked),
              pinnedMessageId: rm.pinnedMessageId ?? null,
              messages: [],
            });
            changed = true;
          } else if (
            next[idx].pinnedMessageId !== (rm.pinnedMessageId ?? next[idx].pinnedMessageId) ||
            (rm.name && next[idx].name !== rm.name) ||
            (rm.locked !== undefined && next[idx].locked !== rm.locked)
          ) {
            next[idx] = {
              ...next[idx],
              name: rm.name || next[idx].name,
              locked: rm.locked !== undefined ? rm.locked : next[idx].locked,
              pinnedMessageId: rm.pinnedMessageId ?? null,
            };
            changed = true;
          }
        });
        if (changed) saveChats(next);
        return changed ? next : prev;
      });

      // Merge shared dashboardUrl from Firestore channels so every device stays in sync
      setDashboardLinks((prev) => {
        let changed = false;
        const next = { ...prev };
        remoteRooms.forEach((rm) => {
          if (!rm.id || rm.dashboardUrl === undefined) return;
          const remoteUrl = (rm.dashboardUrl || '').trim();
          const currentUrl = (next[rm.id] || '').trim();
          if (remoteUrl && remoteUrl !== currentUrl) {
            next[rm.id] = remoteUrl;
            changed = true;
          } else if (!remoteUrl && currentUrl) {
            delete next[rm.id];
            changed = true;
          }
        });
        if (changed) persistDashboardLinks(next);
        return changed ? next : prev;
      });
    }, handleCloudListenerError);

    // Realtime DM threads scoped to current verified Firebase user
    const unsubDms = cloudSync.subscribeDmThreads((threads) => {
      if (threads.length === 0) return;
      setChats((prev) => {
        let changed = false;
        const next = [...prev];
        threads.forEach((t) => {
          if (!next.some((c) => c.id === t.id)) {
            next.push({
              id: t.id,
              name: t.participantNames || 'Chat Pribadi',
              type: 'dm',
              participants: t.participantIds,
              desc: 'Online • Chat Pribadi Realtime',
              messages: [],
            });
            changed = true;
          }
        });
        if (changed) saveChats(next);
        return changed ? next : prev;
      });
    }, handleCloudListenerError);

    // Realtime Online/Offline presence + merge verified remote members into Contacts
    const unsubMembers = cloudSync.subscribeMembers((remoteMembers) => {
      if (remoteMembers.length === 0) return;

      setUsers((prev) => {
        let changed = false;
        const next = [...prev];
        remoteMembers.forEach((rm) => {
          if (rm.id === cloudUid) return;
          const idx = next.findIndex((u) => u.id === rm.id);
          const mappedRole: UserRole =
            rm.role === 'Admin'
              ? 'Main Admin'
              : rm.role === 'Trainer'
                ? 'Trainer'
                : rm.role === 'Leader'
                  ? 'Lead'
                  : 'Staff';
          if (idx === -1) {
            next.push({
              id: rm.id,
              name: rm.displayName,
              email: `${rm.id.slice(0, 8)}@cloud.local`,
              password: '',
              role: mappedRole,
              status: 'approved',
              emailVerified: true,
              avatar: makeInitialsAvatar(rm.displayName, '0f766e'),
              position: rm.position || rm.role,
              dept: rm.dept || 'Lionparcel Jogjakarta',
            });
            changed = true;
          } else if (
            next[idx].name !== rm.displayName ||
            (rm.position && next[idx].position !== rm.position)
          ) {
            next[idx] = {
              ...next[idx],
              name: rm.displayName,
              position: rm.position || next[idx].position,
              dept: rm.dept || next[idx].dept,
            };
            changed = true;
          }
        });
        if (changed) saveUsers(next);
        return changed ? next : prev;
      });

      setPresence((prev) => {
        let changed = false;
        const next: PresenceMap = { ...prev };
        const localUsers = usersRef.current;
        remoteMembers.forEach((rm) => {
          const prevEntry = next[rm.id];
          if (!prevEntry || prevEntry.online !== rm.online || prevEntry.lastSeen < rm.lastSeenMs) {
            next[rm.id] = { online: rm.online, lastSeen: rm.lastSeenMs || Date.now() };
            changed = true;
          }
          const matchedLocal = localUsers.find(
            (u) =>
              u.id === rm.id ||
              u.name.trim().toLowerCase() === rm.displayName.trim().toLowerCase()
          );
          if (matchedLocal && matchedLocal.id !== currentUserRef.current?.id) {
            const lmPrev = next[matchedLocal.id];
            if (!lmPrev || lmPrev.online !== rm.online || lmPrev.lastSeen < rm.lastSeenMs) {
              next[matchedLocal.id] = {
                online: rm.online,
                lastSeen: rm.lastSeenMs || Date.now(),
              };
              changed = true;
            }
          }
        });
        if (changed) persistPresence(next);
        return changed ? next : prev;
      });
    }, handleCloudListenerError);

    // Realtime targeted notifications for the connected cloud user
    const unsubNotifs = cloudSync.subscribeNotifications((remoteNotifs) => {
      if (remoteNotifs.length === 0) return;
      const myLocalId = currentUserRef.current?.id;
      setNotifications((prev) => {
        const byId = new Map(prev.map((n) => [n.id, n]));
        let changed = false;
        remoteNotifs.forEach((rn) => {
          const normalizedTo = myLocalId || rn.toUserId;
          const existing = byId.get(rn.id);
          if (!existing) {
            byId.set(rn.id, { ...rn, toUserId: normalizedTo });
            changed = true;
          } else if (existing.read !== rn.read && rn.read) {
            byId.set(rn.id, { ...existing, read: true });
            changed = true;
          }
        });
        if (!changed) return prev;
        const next = Array.from(byId.values()).slice(0, 120);
        persistNotifications(next);
        return next;
      });
    }, handleCloudListenerError);

    // Realtime shared Agent On Duty link configuration
    const unsubOnDuty = cloudSync.subscribeOnDutyConfig((remoteCfg) => {
      if (!remoteCfg) return;
      const syncKey = `${remoteCfg.sourceUrl}|0`;
      lastSyncedOnDutyKeyRef.current = syncKey;
      setOnDutySheet((prev) => {
        if (!remoteCfg.sourceUrl) {
          if (!prev || prev.agents.length === 0) {
            saveOnDutySheet(null);
            return null;
          }
          return prev;
        }
        const sameUrl = (prev?.sourceUrl || '').trim() === remoteCfg.sourceUrl;
        if (sameUrl && prev?.autoRefreshSec === 0) return prev;
        const nextSheet: OnDutySheetData = {
          fileName: sameUrl
            ? prev?.fileName || 'Link Jadwal'
            : remoteCfg.sourceUrl.includes('docs.google.com')
              ? 'Google Sheets'
              : 'Link Jadwal',
          uploadedAt: sameUrl
            ? prev?.uploadedAt || new Date().toLocaleString('id-ID')
            : new Date().toLocaleString('id-ID'),
          uploadedBy: remoteCfg.updatedBy || 'Anggota',
          sourceUrl: remoteCfg.sourceUrl,
          autoRefreshSec: 0,
          agents: sameUrl ? prev?.agents || [] : [],
        };
        saveOnDutySheet(nextSheet);
        return nextSheet;
      });
    }, handleCloudListenerError);

    // Realtime shared Agent On Duty parsed rows so other devices see shifts without refreshing
    const unsubOnDutyAgents = cloudSync.subscribeOnDutyAgents((remoteAgents) => {
      if (remoteAgents.length === 0) return;
      setOnDutySheet((prev) => {
        const nextSheet: OnDutySheetData = {
          fileName: prev?.fileName || 'Jadwal Cloud Realtime',
          uploadedAt: prev?.uploadedAt || new Date().toLocaleString('id-ID'),
          uploadedBy: prev?.uploadedBy || 'Cloud Sync',
          sourceUrl: prev?.sourceUrl || '',
          autoRefreshSec: 0,
          agents: remoteAgents,
        };
        const prevSig = JSON.stringify(prev?.agents || []);
        const nextSig = JSON.stringify(remoteAgents);
        if (prevSig === nextSig) return prev;
        saveOnDutySheet(nextSheet);
        return nextSheet;
      });
    }, handleCloudListenerError);

    return () => {
      unsubChannels();
      unsubDms();
      unsubMembers();
      unsubNotifs();
      unsubOnDuty();
      unsubOnDutyAgents();
    };
  }, [
    cloudReady,
    cloudUid,
    cloudSync,
    handleCloudListenerError,
    persistDashboardLinks,
    persistNotifications,
    persistPresence,
  ]);

  const activeChatIsDm = activeChat?.type === 'dm';

  useEffect(() => {
    if (!cloudReady || !activeChatId) return;
    const unsubMsgs = cloudSync.subscribeMessages(
      activeChatId,
      (remoteMsgs, deletedIds) => {
        if (remoteMsgs.length === 0 && deletedIds.length === 0) return;
        setChats((prev) => {
          let changed = false;
          const deletedSet = new Set(deletedIds);
          const next = prev.map((c) => {
            if (c.id !== activeChatId) return c;
            const byId = new Map(c.messages.map((m) => [m.id, m]));

            deletedSet.forEach((delId) => {
              if (byId.delete(delId)) {
                changed = true;
              }
            });

            remoteMsgs.forEach((rm) => {
              if (!rm.id) return;
              const existing = byId.get(rm.id);
              if (!existing) {
                byId.set(rm.id, {
                  id: rm.id,
                  senderId: rm.senderId || 'cloud',
                  senderName: rm.senderName || 'Anggota',
                  text: rm.text || '',
                  time: rm.time || '',
                  sentAt: rm.sentAt || new Date().toISOString(),
                  readBy: rm.senderId ? [rm.senderId] : [],
                  type: rm.type === 'file' ? 'file' : 'text',
                  fileName: rm.fileName,
                  reactions: rm.reactions,
                  edited: Boolean(rm.edited),
                });
                changed = true;
              } else {
                const nextText = rm.text ?? existing.text;
                const nextEdited = Boolean(rm.edited);
                const prevReactSig = JSON.stringify(existing.reactions || {});
                const nextReactSig = JSON.stringify(rm.reactions || {});
                if (
                  existing.text !== nextText ||
                  Boolean(existing.edited) !== nextEdited ||
                  prevReactSig !== nextReactSig
                ) {
                  byId.set(rm.id, {
                    ...existing,
                    text: nextText,
                    edited: nextEdited,
                    reactions: rm.reactions,
                  });
                  changed = true;
                }
              }
            });

            if (!changed) return c;
            const merged = Array.from(byId.values()).sort((a, b) =>
              (a.sentAt || '').localeCompare(b.sentAt || '')
            );
            return {
              ...c,
              messages: merged,
              pinnedMessageId:
                c.pinnedMessageId && deletedSet.has(c.pinnedMessageId)
                  ? null
                  : c.pinnedMessageId,
            };
          });
          if (changed) saveChats(next);
          return changed ? next : prev;
        });
      },
      { isDm: activeChatIsDm, onError: handleCloudListenerError }
    );
    return () => {
      unsubMsgs();
    };
  }, [cloudReady, activeChatId, activeChatIsDm, cloudSync, handleCloudListenerError]);

  const handleToggleCloudAuth = useCallback(async () => {
    if (cloudConnecting) return;
    setCloudConnecting(true);
    setCloudError(null);
    try {
      if (cloudReady && cloudConnected) {
        void cloudSync.syncMemberPresence(currentUserRef.current, false);
        await cloudSync.disconnectCloud();
        setCloudReady(false);
        showToast('Koneksi cloud diputuskan (mode lokal).', 'info');
      } else if (auth.currentUser) {
        // Retry existing Firebase session directly without triggering a popup
        await auth.currentUser.reload().catch(() => undefined);
        if (auth.currentUser.emailVerified) {
          setAuthRefreshNonce((n) => n + 1);
          showToast('Menyambungkan ulang ke Cloud Realtime...', 'info');
        } else {
          showToast(
            'Email Anda belum diverifikasi. Klik tautan verifikasi di inbox/spam Anda terlebih dahulu.',
            'info'
          );
        }
      } else if (Capacitor.isNativePlatform()) {
        const loginInput = document.getElementById('loginEmail');
        if (loginInput instanceof HTMLInputElement) {
          loginInput.focus();
        }
        const msg =
          'Di aplikasi HP, masuk dengan Email & Password terdaftar agar Cloud langsung terhubung otomatis.';
        setCloudError(msg);
        showToast(msg, 'info');
      } else {
        await cloudSync.connectGoogle();
        showToast('Berhasil terhubung ke Cloud Realtime!', 'success');
      }
    } catch (err) {
      const parsed = formatCloudAuthError(err);
      if (!parsed.cancelled) {
        setCloudError(parsed.message);
        showToast(parsed.message, 'error');
      }
    } finally {
      setCloudConnecting(false);
    }
  }, [cloudReady, cloudConnected, cloudConnecting, cloudSync, showToast]);

  // Presence heartbeat & clean offline status on unload
  useEffect(() => {
    if (!currentUserId) return;
    const setOnline = (online: boolean) => {
      setPresence((prev) => {
        const next: PresenceMap = {
          ...prev,
          [currentUserId]: { online, lastSeen: Date.now() },
        };
        persistPresence(next);
        return next;
      });
    };
    setOnline(true);
    const interval = window.setInterval(() => setOnline(true), 20_000);
    const cloudHeartbeat = () => {
      if (!cloudConnected) return;
      if (document.visibilityState === 'visible') {
        void cloudSync.syncMemberPresence(currentUserRef.current, true);
      } else {
        void cloudSync.syncMemberPresence(currentUserRef.current, false);
      }
    };
    cloudHeartbeat();
    const cloudInterval = window.setInterval(() => {
      if (cloudConnected && document.visibilityState === 'visible') {
        void cloudSync.syncMemberPresence(currentUserRef.current, true);
      }
    }, 45_000);
    const handleUnload = () => {
      const next: PresenceMap = {
        ...loadPresence(),
        [currentUserId]: { online: false, lastSeen: Date.now() },
      };
      persistPresence(next);
      if (cloudConnected) {
        void cloudSync.syncMemberPresence(currentUserRef.current, false);
      }
    };
    document.addEventListener('visibilitychange', cloudHeartbeat);
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.clearInterval(interval);
      window.clearInterval(cloudInterval);
      document.removeEventListener('visibilitychange', cloudHeartbeat);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [currentUserId, persistPresence, cloudConnected, cloudSync]);

  // Escape closes any open modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (readInfoMessage) setReadInfoMessage(null);
      else if (historyOpen) setHistoryOpen(false);
      else if (wfmOpen) setWfmOpen(false);
      else if (groupSettingsOpen) setGroupSettingsOpen(false);
      else if (newChatOpen) setNewChatOpen(false);
      else if (profileOpen) setProfileOpen(false);
      else if (adminOpen) setAdminOpen(false);
      else if (bgOpen) setBgOpen(false);
      else if (notifOpen) setNotifOpen(false);
      else if (settingsHubOpen) setSettingsHubOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    readInfoMessage,
    historyOpen,
    wfmOpen,
    groupSettingsOpen,
    newChatOpen,
    profileOpen,
    adminOpen,
    bgOpen,
    notifOpen,
    settingsHubOpen,
  ]);

  // Mark active chat as read whenever active chat changes or gets new messages (without infinite writes)
  const markChatAsRead = useCallback((chatId: string, uid: string) => {
    setChats((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        if (c.id !== chatId) return c;
        const updatedMessages = c.messages.map((m) => {
          const readBy = Array.isArray(m.readBy)
            ? m.readBy
            : m.senderId
              ? [m.senderId]
              : [];
          if (readBy.includes(uid)) return m;
          changed = true;
          return { ...m, readBy: [...readBy, uid] };
        });
        return changed ? { ...c, messages: updatedMessages } : c;
      });
      if (changed) persistChats(next);
      return changed ? next : prev;
    });

    setNotifications((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        if (n.toUserId === uid && n.chatId === chatId && !n.read) {
          changed = true;
          return { ...n, read: true };
        }
        return n;
      });
      if (changed) persistNotifications(next);
      return changed ? next : prev;
    });
  }, [persistChats, persistNotifications]);

  useEffect(() => {
    if (currentUser && activeChat) {
      markChatAsRead(activeChat.id, currentUser.id);
    }
  }, [currentUser?.id, activeChat?.id, activeChat?.messages.length, markChatAsRead]);

  // Clear reply target when switching chats
  useEffect(() => {
    setReplyTarget(null);
  }, [activeChatId]);

  // Show unread mention popups once
  useEffect(() => {
    if (!currentUser) return;
    const pending = notifications.filter(
      (n) => n.toUserId === currentUser.id && !n.read && !n.popupShown
    );
    if (pending.length === 0) return;

    const toShow = pending.slice(0, 3);
    const shownIds = new Set(toShow.map((n) => n.id));
    setNotifications((prev) => {
      const next = prev.map((n) =>
        shownIds.has(n.id) ? { ...n, popupShown: true } : n
      );
      persistNotifications(next);
      return next;
    });

    toShow.forEach((notif) => {
      setTagPopups((prev) =>
        prev.some((p) => p.id === notif.id) ? prev : [...prev.slice(-2), notif]
      );
      window.setTimeout(() => {
        setTagPopups((prev) => prev.filter((p) => p.id !== notif.id));
      }, 6000);
    });
  }, [currentUser, notifications, persistNotifications]);

  const handleToggleTheme = () => setIsDark((prev) => !prev);

  const handleLoginSuccess = (user: User) => {
    setCurrentUserId(user.id);
    try {
      localStorage.setItem(STORAGE_KEYS.session, user.id);
    } catch {
      // ignore
    }
    setActiveTab('chat');
    setMobileChatOpen(false);
  };

  const handleLogout = () => {
    if (currentUserId) {
      const nextPresence: PresenceMap = {
        ...presence,
        [currentUserId]: { online: false, lastSeen: Date.now() },
      };
      setPresence(nextPresence);
      persistPresence(nextPresence);
    }
    try {
      localStorage.removeItem(STORAGE_KEYS.session);
    } catch {
      // ignore
    }
    setCurrentUserId(null);
    setReplyTarget(null);
    setMobileChatOpen(false);
    setDashboardOpen(false);
    setDashboardChatId(null);
    setSettingsHubOpen(false);
    setProfileOpen(false);
    setAdminOpen(false);
    setNotifOpen(false);
    setBgOpen(false);
    showToast('Anda telah keluar dari MyNotify.', 'info');
  };

  const handleRegisterUser = (newUser: User) => {
    setUsers((prev) => {
      const next = [...prev, newUser];
      warnIfStorageFailed(persistUsers(next));
      return next;
    });
  };

  const handleResetPassword = (userId: string, newPassword: string) => {
    setUsers((prev) => {
      const next = prev.map((u) =>
        u.id === userId ? { ...u, password: newPassword } : u
      );
      warnIfStorageFailed(persistUsers(next));
      return next;
    });
  };

  const handleSelectChat = (chatId: string) => {
    setActiveChatId(chatId);
    setActiveTab('chat');
    setMobileChatOpen(true);
  };

  const handleSelectSearchMessage = (chatId: string, messageId: string) => {
    setActiveChatId(chatId);
    setJumpToMessageId(messageId);
    setActiveTab('chat');
    setMobileChatOpen(true);
  };

  const handleClearJumpToMessage = useCallback(() => {
    setJumpToMessageId(null);
  }, []);

  const handleSelectDm = (targetUser: User) => {
    if (!currentUser) return;
    const selfId = cloudUid || currentUser.id;
    const dmId = getDmChatId(selfId, targetUser.id);
    const exists = chats.find((c) => c.id === dmId);
    if (!exists) {
      const dmChat: ChatRoom = {
        id: dmId,
        name: targetUser.name,
        type: 'dm',
        participants: [selfId, targetUser.id],
        desc: isUserOnlineStatus(targetUser.id, currentUser.id, presence)
          ? 'Online • Chat Pribadi'
          : 'Offline • Chat Pribadi',
        messages: [],
      };
      const next = [...chats, dmChat];
      setChats(next);
      warnIfStorageFailed(persistChats(next));
    }
    if (cloudReady && cloudUid) {
      void cloudSync
        .ensureDmThread(dmId, targetUser.id, `${currentUser.name} & ${targetUser.name}`)
        .catch((err) => console.warn('Cloud DM thread sync skipped:', err));
    }
    setActiveChatId(dmId);
    setActiveTab('chat');
    setMobileChatOpen(true);
  };

  const pushMessageAndNotify = (chat: ChatRoom, msg: Message, summaryText: string) => {
    if (!currentUser) return;
    const nextChats = chats.map((c) =>
      c.id === chat.id ? { ...c, messages: [...c.messages, msg] } : c
    );
    const result = persistChats(nextChats);
    if (!result.ok) {
      warnIfStorageFailed(result);
      return false;
    }
    setChats(nextChats);

    if (cloudReady) {
      if (chat.type === 'dm') {
        const otherId = (chat.participants || []).find((p) => p !== cloudUid);
        if (otherId) {
          void cloudSync
            .ensureDmThread(chat.id, otherId, chat.name)
            .then(() => cloudSync.syncDmMessage(chat.id, msg))
            .catch((err) => console.warn('Cloud sync DM message skipped:', err));
        }
      } else {
        void cloudSync
          .syncChannelMeta(chat, dashboardLinks[chat.id])
          .then(() => cloudSync.syncMessage(chat.id, msg))
          .catch((err) => console.warn('Cloud sync message skipped:', err));
      }
    }

    const addedNotifs: NotificationItem[] = [];

    if (chat.type !== 'dm' && isPriorityRole(currentUser)) {
      const roleLabel = currentUser.role || currentUser.position || 'Leader';
      users
        .filter((u) => u.status === 'approved' && u.id !== currentUser.id)
        .forEach((u) => {
          addedNotifs.push({
            id: `n_role_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            toUserId: u.id,
            fromName: `${currentUser.name} (${roleLabel})`,
            chatId: chat.id,
            chatName: chat.name,
            text: `📢 Update ${roleLabel}: ${summaryText}`,
            time: msg.time,
            read: false,
            popupShown: false,
          });
        });
    }

    const taggedUsers = extractTaggedUsers(msg.text, users, currentUser.id);
    if (taggedUsers.length > 0) {
      const isAllTag = /(?:^|\s)@(all|semua|everyone)\b/i.test(msg.text);
      taggedUsers.forEach((u) => {
        const notif: NotificationItem = {
          id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          toUserId: u.id,
          fromName: currentUser.name,
          chatId: chat.id,
          chatName: chat.name,
          text: msg.text,
          time: msg.time,
          read: false,
          popupShown: u.id === currentUser.id,
        };
        addedNotifs.push(notif);
        if (u.id === currentUser.id) {
          setTagPopups((prev) => [...prev.slice(-2), notif]);
          window.setTimeout(() => {
            setTagPopups((prev) => prev.filter((p) => p.id !== notif.id));
          }, 6000);
          if (pushEnabled && pushPermission === 'granted') {
            void sendLocalPushNotification({
              title: `${currentUser.name} • ${chat.name}`,
              body: summaryText,
              tag: notif.id,
            });
          }
        }
      });
      if (isAllTag) {
        showToast(`Notifikasi @all terkirim ke ${taggedUsers.length} anggota!`, 'success');
      } else if (taggedUsers.some((u) => u.id !== currentUser.id)) {
        showToast(`Tag terkirim ke ${taggedUsers.length} user`, 'success');
      }
    }

    if (addedNotifs.length > 0) {
      setNotifications((prev) => {
        const next = [...addedNotifs, ...prev];
        persistNotifications(next);
        return next;
      });
      if (cloudReady) {
        addedNotifs
          .filter((n) => n.toUserId !== currentUser.id && n.toUserId !== cloudUid)
          .slice(0, 15)
          .forEach((n) => {
            void cloudSync
              .syncNotification(n)
              .catch((err) => console.warn('Cloud notif sync skipped:', err));
          });
      }
    }
    return true;
  };

  const handleSendMessage = (text: string) => {
    if (!currentUser || !activeChat) return;
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const msg: Message = {
      id: `m_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text,
      time: timeStr,
      sentAt: now.toISOString(),
      readBy: [currentUser.id],
      type: 'text',
      replyTo: replyTarget ? { ...replyTarget } : null,
    };
    if (pushMessageAndNotify(activeChat, msg, text)) {
      setReplyTarget(null);
    }
  };

  const handleUploadFile = (file: File) => {
    if (!currentUser || !activeChat) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      showToast('Ukuran file maksimal 1,5 MB agar tersimpan aman.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const now = new Date();
      const timeStr = now.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const msg: Message = {
        id: `m_${Date.now()}`,
        senderId: currentUser.id,
        senderName: currentUser.name,
        text: file.name,
        fileName: file.name,
        fileUrl: reader.result,
        time: timeStr,
        sentAt: now.toISOString(),
        readBy: [currentUser.id],
        type: 'file',
      };
      if (pushMessageAndNotify(activeChat, msg, `📎 ${file.name}`)) {
        showToast('File terkirim!', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendVoiceNote = (
    dataUrl: string,
    durationSec: number,
    mimeType: string
  ) => {
    if (!currentUser || !activeChat) return;
    const ext = mimeType.includes('mp4')
      ? 'm4a'
      : mimeType.includes('ogg')
        ? 'ogg'
        : 'webm';
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const fileName = `pesan-suara-${now.getHours()}${String(now.getMinutes()).padStart(2, '0')}.${ext}`;
    const msg: Message = {
      id: `m_vn_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text: `🎤 Pesan suara (${durationSec} dtk)`,
      fileName,
      fileUrl: dataUrl,
      audioDurationSec: durationSec,
      time: timeStr,
      sentAt: now.toISOString(),
      readBy: [currentUser.id],
      type: 'audio',
      replyTo: replyTarget ? { ...replyTarget } : null,
    };
    if (pushMessageAndNotify(activeChat, msg, `🎤 Pesan suara (${durationSec} dtk)`)) {
      setReplyTarget(null);
      showToast('Pesan suara terkirim!', 'success');
    }
  };

  const handleTogglePush = async () => {
    const perm = getNotificationPermission();
    setPushPermission(perm);
    if (perm === 'unsupported') {
      showToast('Browser ini belum mendukung notifikasi push.', 'error');
      return;
    }
    if (perm === 'denied') {
      showToast(
        'Izin notifikasi diblokir. Aktifkan lewat pengaturan situs browser.',
        'error'
      );
      return;
    }
    if (pushEnabled && perm === 'granted') {
      setPushEnabled(false);
      savePushEnabled(false);
      showToast('Notifikasi push dinonaktifkan.', 'info');
      return;
    }
    const nextPerm = perm === 'granted' ? 'granted' : await requestNotificationPermission();
    setPushPermission(nextPerm);
    if (nextPerm === 'granted') {
      setPushEnabled(true);
      savePushEnabled(true);
      showToast('Notifikasi push di HP/perangkat diaktifkan!', 'success');
      void sendLocalPushNotification({
        title: 'MyNotify Aktif',
        body: 'Notifikasi tag @mention & pengingat jadwal shift siap diterima.',
        tag: 'mynotify-welcome',
      });
    } else {
      setPushEnabled(false);
      savePushEnabled(false);
      showToast('Izin notifikasi tidak diberikan.', 'info');
    }
  };

  const handleTestPush = async () => {
    const sent = await sendLocalPushNotification({
      title: 'Tes Notifikasi MyNotify',
      body: 'Notifikasi push HP berfungsi dengan baik!',
      tag: `mynotify-test-${Date.now()}`,
    });
    if (sent) {
      showToast('Notifikasi tes dikirim!', 'success');
    } else {
      showToast('Pastikan izin notifikasi aktif di browser Anda.', 'error');
    }
  };

  const handleAddReminder = (item: ShiftReminder) => {
    setReminders((prev) => {
      const next = [...prev, item];
      warnIfStorageFailed(saveShiftReminders(next));
      return next;
    });
  };

  const handleAddRemindersBulk = (items: ShiftReminder[]) => {
    setReminders((prev) => {
      const next = [...prev, ...items];
      warnIfStorageFailed(saveShiftReminders(next));
      return next;
    });
  };

  const handleToggleReminder = (id: string) => {
    setReminders((prev) => {
      const next = prev.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      );
      saveShiftReminders(next);
      return next;
    });
  };

  const handleResetReminder = (id: string) => {
    setReminders((prev) => {
      const next = prev.map((r) =>
        r.id === id ? { ...r, enabled: true, notifiedAt: undefined } : r
      );
      saveShiftReminders(next);
      return next;
    });
    showToast('Pengingat diaktifkan ulang.', 'info');
  };

  const handleDeleteReminder = (id: string) => {
    setReminders((prev) => {
      const next = prev.filter((r) => r.id !== id);
      saveShiftReminders(next);
      return next;
    });
    showToast('Pengingat dihapus.', 'info');
  };

  const handleExportWorkspaceReport = () => {
    const fileName = exportWorkspaceSummaryXlsx(chats, wfmSchedules, reminders);
    showToast(`Laporan "${fileName}" berhasil diunduh!`, 'success');
  };

  const handleSyncNow = async () => {
    if (!cloudConnected) {
      await handleToggleCloudAuth();
      return;
    }
    const syncingMeta: CloudSyncMeta = {
      ...cloudSyncMeta,
      lastStatus: 'syncing',
    };
    setCloudSyncMeta(syncingMeta);
    try {
      const res = await cloudSync.syncWorkspaceSnapshot({
        appUser: currentUser,
        chats,
        dashboardLinks,
        schedules: wfmSchedules,
        onDutySheet,
      });
      const stamp = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const nextMeta: CloudSyncMeta = {
        lastSyncedAt: stamp,
        lastStatus: 'ok',
        syncedChannels: res.syncedChannels,
        syncedMessages: res.syncedMessages,
        syncedSchedules: res.syncedSchedules,
      };
      setCloudSyncMeta(nextMeta);
      saveCloudSyncMeta(nextMeta);
      showToast(
        `Cloud tersinkronisasi (${res.syncedChannels} ruang, ${res.syncedMessages} pesan baru, ${res.syncedSchedules} jadwal).`,
        'success'
      );
    } catch {
      const errMeta: CloudSyncMeta = {
        ...cloudSyncMeta,
        lastStatus: 'error',
      };
      setCloudSyncMeta(errMeta);
      saveCloudSyncMeta(errMeta);
      showToast('Gagal sinkronisasi ke cloud. Periksa koneksi & izin akun.', 'error');
    }
  };

  const handleTogglePin = (messageId: string) => {
    if (!activeChat) return;
    const isUnpinning = activeChat.pinnedMessageId === messageId;
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === activeChat.id
          ? { ...c, pinnedMessageId: isUnpinning ? null : messageId }
          : c
      );
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    if (cloudConnected && activeChat.type !== 'dm') {
      void cloudSync
        .syncChannelMeta(
          { ...activeChat, pinnedMessageId: isUnpinning ? null : messageId },
          dashboardLinks[activeChat.id]
        )
        .catch((err) => console.warn('Cloud sync pin skipped:', err));
    }
    showToast(isUnpinning ? 'Pin pesan dilepas' : 'Pesan berhasil disematkan! 📌', 'success');
  };

  const handleUnpin = () => {
    if (!activeChat) return;
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === activeChat.id ? { ...c, pinnedMessageId: null } : c
      );
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    if (cloudConnected && activeChat.type !== 'dm') {
      void cloudSync
        .syncChannelMeta(
          { ...activeChat, pinnedMessageId: null },
          dashboardLinks[activeChat.id]
        )
        .catch((err) => console.warn('Cloud sync unpin skipped:', err));
    }
    showToast('Pin pesan dilepas', 'info');
  };

  const handleToggleReaction = (messageId: string, emoji: string) => {
    if (!currentUser || !activeChat) return;
    let updatedReactions: Record<string, string[]> | undefined;
    setChats((prev) => {
      const next = prev.map((c) => {
        if (c.id !== activeChat.id) return c;
        return {
          ...c,
          messages: c.messages.map((m) => {
            if (m.id !== messageId) return m;
            const reactions = { ...(m.reactions || {}) };
            const currentList = Array.isArray(reactions[emoji])
              ? [...reactions[emoji]]
              : [];
            const idx = currentList.indexOf(currentUser.id);
            if (idx === -1) currentList.push(currentUser.id);
            else currentList.splice(idx, 1);
            if (currentList.length === 0) delete reactions[emoji];
            else reactions[emoji] = currentList;
            updatedReactions = Object.keys(reactions).length > 0 ? reactions : undefined;
            return { ...m, reactions };
          }),
        };
      });
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    if (cloudReady) {
      void cloudSync
        .updateMessageReactions(
          activeChat.id,
          messageId,
          updatedReactions,
          activeChat.type === 'dm'
        )
        .catch((err) => console.warn('Cloud reaction sync skipped:', err));
    }
  };

  const handleEditMessage = (messageId: string, newText: string) => {
    if (!activeChat) return;
    setChats((prev) => {
      const next = prev.map((c) => {
        if (c.id !== activeChat.id) return c;
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id === messageId ? { ...m, text: newText, edited: true } : m
          ),
        };
      });
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    if (cloudReady) {
      void cloudSync
        .updateMessageText(activeChat.id, messageId, newText, activeChat.type === 'dm')
        .catch((err) => console.warn('Cloud edit sync skipped:', err));
    }
    showToast('Pesan berhasil diperbarui', 'success');
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!activeChat) return;
    setChats((prev) => {
      const next = prev.map((c) => {
        if (c.id !== activeChat.id) return c;
        return {
          ...c,
          messages: c.messages.filter((m) => m.id !== messageId),
          pinnedMessageId: c.pinnedMessageId === messageId ? null : c.pinnedMessageId,
        };
      });
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    if (cloudReady) {
      void cloudSync
        .deleteMessage(activeChat.id, messageId, activeChat.type === 'dm')
        .catch((err) => console.warn('Cloud delete sync skipped:', err));
    }
    showToast('Pesan dihapus', 'success');
  };

  const handleCreateChat = (name: string, type: 'group' | 'channel') => {
    if (!currentUser) return;
    const newChat: ChatRoom = {
      id: `${type === 'channel' ? 'ch_' : 'grp_'}${Date.now()}`,
      name,
      type,
      adminId: currentUser.id,
      desc: type === 'channel' ? 'Channel umum baru' : 'Grup tim private baru',
      members: type === 'group' ? [currentUser.id] : undefined,
      locked: false,
      messages: [],
    };
    setChats((prev) => {
      const next = [...prev, newChat];
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    if (cloudConnected) {
      void cloudSync
        .syncChannelMeta(newChat, '')
        .catch((err) => console.warn('Cloud sync channel skipped:', err));
    }
    setActiveChatId(newChat.id);
    setMobileChatOpen(true);
    showToast(`${name} berhasil dibuat!`, 'success');
  };

  const handleSaveGroupSettings = (updates: {
    name: string;
    avatar: string;
    locked: boolean;
    members: string[];
  }) => {
    if (!activeChat || !currentUser || !isChatAdmin(activeChat, currentUser)) return;
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === activeChat.id
          ? {
              ...c,
              name: updates.name,
              avatar: updates.avatar || undefined,
              locked: updates.locked,
              members: updates.members,
            }
          : c
      );
      warnIfStorageFailed(persistChats(next));
      return next;
    });
    showToast('Pengaturan grup berhasil diperbarui!', 'success');
  };

  const handleDeleteGroup = () => {
    if (!activeChat || !currentUser || !isChatAdmin(activeChat, currentUser)) return;
    const deletedName = activeChat.name;
    const remaining = chats.filter((c) => c.id !== activeChat.id);
    setChats(remaining);
    warnIfStorageFailed(persistChats(remaining));
    const nextChat = remaining.find((c) => c.type !== 'dm') || remaining[0];
    setActiveChatId(nextChat?.id || '');
    setMobileChatOpen(false);
    showToast(`"${deletedName}" telah dihapus.`, 'success');
  };

  const handleSaveDashboardUrlForRoom = (chatId: string, url: string) => {
    const targetRoom = chats.find((c) => c.id === chatId);
    const next = { ...dashboardLinks };
    if (url) next[chatId] = url;
    else delete next[chatId];
    setDashboardLinks(next);
    warnIfStorageFailed(persistDashboardLinks(next));
    if (cloudConnected && targetRoom && targetRoom.type !== 'dm') {
      void cloudSync
        .syncChannelMeta(targetRoom, url)
        .catch((err) => console.warn('Cloud sync dashboard URL skipped:', err));
    }
    showToast(
      url ? 'Link dashboard grup berhasil disimpan!' : 'Link dashboard grup dihapus.',
      'success'
    );
  };

  const handleSaveDashboardUrl = (url: string) => {
    if (!activeChat) return;
    handleSaveDashboardUrlForRoom(activeChat.id, url);
  };

  const handleSaveOnDutySheet = (sheet: OnDutySheetData | null) => {
    const normalizedSheet = sheet ? { ...sheet, autoRefreshSec: 0 as const } : null;
    const res = saveOnDutySheet(normalizedSheet);
    if (!res.ok) {
      warnIfStorageFailed(res);
      return;
    }
    setOnDutySheet(normalizedSheet);
    if (!cloudReady) return;
    const nextUrl = normalizedSheet?.sourceUrl?.trim() || '';
    const agentsSig = `${normalizedSheet?.agents.length || 0}`;
    const syncKey = `${nextUrl}|0|${agentsSig}`;
    if (syncKey !== lastSyncedOnDutyKeyRef.current) {
      lastSyncedOnDutyKeyRef.current = syncKey;
      void cloudSync
        .syncOnDutyConfig({
          sourceUrl: nextUrl,
          autoRefreshSec: 0,
          updatedBy: currentUser?.name || 'Anggota',
        })
        .catch((err) => console.warn('Cloud sync On Duty config skipped:', err));
    }
    // Sync parsed schedule rows realtime on explicit user action (Tarik Data / Perbarui / Hapus)
    void cloudSync
      .replaceOnDutyAgents(normalizedSheet?.agents || [])
      .catch((err) => console.warn('Cloud sync On Duty agents skipped:', err));
  };

  const handleOpenDashboard = (chatId?: string) => {
    setDashboardChatId(chatId || activeChat?.id || null);
    setDashboardOpen(true);
    setActiveTab('dashboard');
  };

  const handleCloseDashboard = () => {
    setDashboardOpen(false);
    setActiveTab('chat');
  };

  const handleSaveProfile = (updated: User) => {
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === updated.id ? updated : u));
      warnIfStorageFailed(persistUsers(next));
      return next;
    });
    showToast('Profil berhasil diperbarui!', 'success');
  };

  const handleChangeRole = (userId: string, role: UserRole) => {
    if (!isMainAdmin(currentUser)) return;
    const target = users.find((u) => u.id === userId);
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === userId ? { ...u, role } : u));
      warnIfStorageFailed(persistUsers(next));
      return next;
    });
    if (target) showToast(`Role ${target.name} diubah ke ${role}`, 'success');
  };

  const handleApproveUser = (userId: string) => {
    if (!isMainAdmin(currentUser)) return;
    const target = users.find((u) => u.id === userId);
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === userId ? { ...u, status: 'approved' as const } : u));
      warnIfStorageFailed(persistUsers(next));
      return next;
    });
    if (target) showToast(`${target.name} telah disetujui!`, 'success');
  };

  const handleDeleteUser = (userId: string) => {
    if (!isMainAdmin(currentUser) || userId === 'mainadmin') return;
    const target = users.find((u) => u.id === userId);
    setUsers((prev) => {
      const next = prev.filter((u) => u.id !== userId);
      warnIfStorageFailed(persistUsers(next));
      return next;
    });
    if (target) showToast(`Pendaftaran ${target.name} dihapus.`, 'info');
  };

  const handleUploadBg = (dataUrl: string) => {
    const next: BgConfig = { ...bgConfig, global: dataUrl };
    const res = saveBgConfig(next);
    if (!res.ok) {
      warnIfStorageFailed(res);
      return;
    }
    setBgConfig(next);
    showToast('Background diperbarui!', 'success');
  };

  const handleResetBg = () => {
    const next: BgConfig = { global: 'default', groups: {} };
    saveBgConfig(next);
    setBgConfig(next);
    showToast('Kembali ke background default', 'success');
  };

  const handleSaveWfmSchedule = (data: WfmScheduleData) => {
    if (!activeChat) return;
    const next = { ...wfmSchedules, [activeChat.id]: data };
    const res = persistWfmSchedules(next);
    if (!res.ok) {
      warnIfStorageFailed(res);
      return;
    }
    setWfmSchedules(next);
    if (cloudConnected && activeChat.type !== 'dm') {
      void cloudSync
        .syncScheduleMeta(activeChat.id, data)
        .catch((err) => console.warn('Cloud sync schedule skipped:', err));
    }
  };

  const handleClearWfmSchedule = () => {
    if (!activeChat) return;
    const next = { ...wfmSchedules };
    delete next[activeChat.id];
    persistWfmSchedules(next);
    setWfmSchedules(next);
    showToast('Jadwal Schedule dihapus.', 'info');
  };

  const handleOpenNotification = (notif: NotificationItem) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n));
      persistNotifications(next);
      return next;
    });
    if (cloudReady) {
      void cloudSync.markNotificationRead(notif.id);
    }
    setTagPopups((prev) => prev.filter((p) => p.id !== notif.id));
    setActiveChatId(notif.chatId);
    setNotifOpen(false);
    setActiveTab('chat');
    setMobileChatOpen(true);
  };

  const handleMarkAllNotifRead = () => {
    if (!currentUser) return;
    const unreadIds = notifications
      .filter((n) => n.toUserId === currentUser.id && !n.read)
      .map((n) => n.id);
    setNotifications((prev) => {
      const next = prev.map((n) =>
        n.toUserId === currentUser.id ? { ...n, read: true } : n
      );
      persistNotifications(next);
      return next;
    });
    if (cloudReady) {
      unreadIds.slice(0, 30).forEach((id) => {
        void cloudSync.markNotificationRead(id);
      });
    }
    showToast('Semua notifikasi ditandai dibaca', 'success');
  };

  const handleSelectTab = (tab: TabKey) => {
    if (tab === 'chat') {
      setDashboardOpen(false);
      setActiveTab('chat');
      setMobileChatOpen(false);
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    } else if (tab === 'contacts') {
      setDashboardOpen(false);
      setActiveTab('contacts');
      setMobileChatOpen(false);
    } else if (tab === 'dashboard') {
      handleOpenDashboard(activeChat?.type !== 'dm' ? activeChat?.id : undefined);
    } else if (tab === 'schedule') {
      setDashboardOpen(false);
      setActiveTab('schedule');
      setMobileChatOpen(false);
    } else if (tab === 'settings') {
      setActiveTab('settings');
      setSettingsHubOpen(true);
    }
  };

  const userNotifications = useMemo(
    () =>
      currentUser
        ? notifications.filter((n) => n.toUserId === currentUser.id)
        : [],
    [notifications, currentUser]
  );

  const unreadNotifsTotal = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const onDutyActiveCount = useMemo(
    () => (onDutySheet?.agents || []).filter((a) => !a.isOff).length,
    [onDutySheet]
  );

  const unreadChatsTotal = useMemo(() => {
    if (!currentUser) return 0;
    return chats.reduce((sum, c) => {
      if (c.id === activeChatId) return sum;
      return sum + getUnreadCountForChat(c, currentUser.id);
    }, 0);
  }, [chats, activeChatId, currentUser]);

  const customBgUrl = useMemo(() => {
    if (isDark) return null;
    const candidate =
      (activeChat && bgConfig.groups[activeChat.id]) || bgConfig.global;
    if (!candidate || candidate === 'default') return null;
    return isSafeImageUrl(candidate) ? candidate : null;
  }, [isDark, activeChat, bgConfig]);

  return (
    <>
      <div
        className="ambient-bg"
        style={
          customBgUrl
            ? { backgroundImage: `url("${customBgUrl.replace(/"/g, '\\"')}")` }
            : undefined
        }
      />
      <div
        className="ambient-overlay"
        style={customBgUrl && !isDark ? { opacity: 0.85 } : undefined}
      />

      <ToastContainer
        toasts={toasts}
        tagPopups={tagPopups}
        onDismissToast={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
        onDismissTagPopup={(id) =>
          setTagPopups((prev) => prev.filter((p) => p.id !== id))
        }
        onOpenTagPopup={handleOpenNotification}
      />
      <OfflineIndicator />

      {!currentUser ? (
        <AuthScreen
          users={users}
          isDark={isDark}
          cloudConnected={cloudReady}
          cloudConnecting={cloudConnecting}
          cloudError={cloudError}
          onToggleTheme={handleToggleTheme}
          onConnectCloud={handleToggleCloudAuth}
          onLoginSuccess={handleLoginSuccess}
          onRegisterUser={handleRegisterUser}
          onResetPassword={handleResetPassword}
          onAuthVerified={() => setAuthRefreshNonce((n) => n + 1)}
          onToast={showToast}
        />
      ) : dashboardOpen ? (
        <DashboardFullView
          currentUser={currentUser}
          chats={chats}
          dashboardLinks={dashboardLinks}
          initialChatId={dashboardChatId}
          unreadChatsTotal={unreadChatsTotal}
          onDutySheet={onDutySheet}
          onBack={handleCloseDashboard}
          onSaveDashboardUrl={handleSaveDashboardUrlForRoom}
          onOpenOnDutyTab={() => {
            setDashboardOpen(false);
            setActiveTab('schedule');
          }}
          onToast={showToast}
        />
      ) : (
        <>
          <div className="safe-app-shell w-full flex gap-3">
            {activeTab === 'contacts' ? (
              <ContactsView
                currentUser={currentUser}
                users={users}
                presence={presence}
                onDutySheet={onDutySheet}
                unreadNotifsTotal={unreadNotifsTotal}
                subTab={contactsSubTab}
                onChangeSubTab={setContactsSubTab}
                onSelectDm={handleSelectDm}
                onOpenNotif={() => setNotifOpen(true)}
                onSaveOnDutySheet={handleSaveOnDutySheet}
                onToast={showToast}
              />
            ) : activeTab === 'schedule' ? (
              <ScheduleAgentOnDutyView
                currentUser={currentUser}
                onDutySheet={onDutySheet}
                unreadNotifsTotal={unreadNotifsTotal}
                onOpenNotif={() => setNotifOpen(true)}
                onSaveOnDutySheet={handleSaveOnDutySheet}
                onToast={showToast}
              />
            ) : (
              <>
                <Sidebar
                  currentUser={currentUser}
                  users={users}
                  chats={chats}
                  activeChatId={activeChat?.id || ''}
                  notifications={notifications}
                  presence={presence}
                  searchQuery={searchQuery}
                  mobileChatOpen={mobileChatOpen}
                  cloudConnected={cloudReady}
                  cloudConnecting={cloudConnecting}
                  cloudError={cloudError}
                  searchInputRef={searchInputRef}
                  unreadNotifsTotal={unreadNotifsTotal}
                  onSearchChange={setSearchQuery}
                  onSelectChat={handleSelectChat}
                  onSelectSearchMessage={handleSelectSearchMessage}
                  onSelectDm={handleSelectDm}
                  onOpenNewChat={() => setNewChatOpen(true)}
                  onOpenNotif={() => setNotifOpen(true)}
                  onToggleCloudAuth={handleToggleCloudAuth}
                  onOpenSettings={() => setSettingsHubOpen(true)}
                />

                {activeChat && (
                  <ChatPanel
                    chat={activeChat}
                    currentUser={currentUser}
                    users={users}
                    presence={presence}
                    dashboardUrl={dashboardLinks[activeChat.id] || ''}
                    replyTarget={replyTarget}
                    mobileChatOpen={mobileChatOpen}
                    jumpToMessageId={jumpToMessageId}
                    onClearJumpToMessage={handleClearJumpToMessage}
                    onBackMobile={() => setMobileChatOpen(false)}
                    onSaveDashboardUrl={handleSaveDashboardUrl}
                    onSendMessage={handleSendMessage}
                    onUploadFile={handleUploadFile}
                    onSendVoiceNote={handleSendVoiceNote}
                    onSetReply={setReplyTarget}
                    onTogglePin={handleTogglePin}
                    onUnpin={handleUnpin}
                    onToggleReaction={handleToggleReaction}
                    onEditMessage={handleEditMessage}
                    onDeleteMessage={handleDeleteMessage}
                    onOpenReadInfo={(msg) => setReadInfoMessage(msg)}
                    onOpenHistory={() => setHistoryOpen(true)}
                    onOpenWfm={() => setWfmOpen(true)}
                    onOpenGroupSettings={() => setGroupSettingsOpen(true)}
                    onOpenDashboard={() => handleOpenDashboard(activeChat.id)}
                    onToast={showToast}
                  />
                )}
              </>
            )}
          </div>

          <BottomTabBar
            activeTab={activeTab}
            unreadChatsTotal={unreadChatsTotal}
            onDutyActiveCount={onDutyActiveCount}
            onSelectTab={handleSelectTab}
          />

          <NewChatModal
            open={newChatOpen}
            onClose={() => setNewChatOpen(false)}
            onCreate={handleCreateChat}
          />

          {activeChat && (
            <>
              <GroupSettingsModal
                open={groupSettingsOpen}
                chat={activeChat}
                users={users}
                currentUser={currentUser}
                canDeleteMoreRooms={chats.filter((c) => c.type !== 'dm').length > 1}
                onClose={() => setGroupSettingsOpen(false)}
                onSave={handleSaveGroupSettings}
                onDelete={handleDeleteGroup}
                onToast={showToast}
              />

              <HistoryModal
                open={historyOpen}
                chat={activeChat}
                schedule={wfmSchedules[activeChat.id] || null}
                onClose={() => setHistoryOpen(false)}
                onToast={showToast}
              />

              <WfmScheduleModal
                open={wfmOpen}
                chat={activeChat}
                currentUser={currentUser}
                schedule={wfmSchedules[activeChat.id] || null}
                onClose={() => setWfmOpen(false)}
                onSaveSchedule={handleSaveWfmSchedule}
                onClearSchedule={handleClearWfmSchedule}
                onOpenReminders={() => {
                  setWfmOpen(false);
                  setRemindersOpen(true);
                }}
                onToast={showToast}
              />
            </>
          )}

          <ReadInfoModal
            message={readInfoMessage}
            users={users}
            onClose={() => setReadInfoMessage(null)}
          />

          <OwnerProfileModal
            open={profileOpen}
            currentUser={currentUser}
            users={users}
            onClose={() => setProfileOpen(false)}
            onSave={handleSaveProfile}
            onToast={showToast}
          />

          <AdminModal
            open={adminOpen}
            users={users}
            currentUser={currentUser}
            presence={presence}
            onClose={() => setAdminOpen(false)}
            onChangeRole={handleChangeRole}
            onApproveUser={handleApproveUser}
            onDeleteUser={handleDeleteUser}
          />

          <BgModal
            open={bgOpen}
            onClose={() => setBgOpen(false)}
            onUploadBg={handleUploadBg}
            onResetBg={handleResetBg}
            onToast={showToast}
          />

          <NotifModal
            open={notifOpen}
            notifications={userNotifications}
            onClose={() => setNotifOpen(false)}
            onMarkAllRead={handleMarkAllNotifRead}
            onOpenNotification={handleOpenNotification}
          />

          <ShiftRemindersModal
            open={remindersOpen}
            reminders={reminders}
            activeChat={activeChat}
            activeSchedule={activeChat ? wfmSchedules[activeChat.id] || null : null}
            onClose={() => setRemindersOpen(false)}
            onAddReminder={handleAddReminder}
            onAddRemindersBulk={handleAddRemindersBulk}
            onToggleReminder={handleToggleReminder}
            onResetReminder={handleResetReminder}
            onDeleteReminder={handleDeleteReminder}
            onToast={showToast}
          />

          <SettingsHubModal
            open={settingsHubOpen}
            currentUser={currentUser}
            isDark={isDark}
            pushEnabled={pushEnabled}
            pushPermission={pushPermission}
            activeReminderCount={reminders.filter((r) => r.enabled && !r.notifiedAt).length}
            cloudConnected={cloudReady}
            cloudSyncMeta={cloudSyncMeta}
            onClose={() => setSettingsHubOpen(false)}
            onToggleTheme={handleToggleTheme}
            onTogglePush={() => void handleTogglePush()}
            onTestPush={() => void handleTestPush()}
            onOpenReminders={() => setRemindersOpen(true)}
            onExportWorkspaceReport={handleExportWorkspaceReport}
            onSyncNow={() => void handleSyncNow()}
            onConnectCloud={() => void handleToggleCloudAuth()}
            onOpenBg={() => setBgOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            onOpenNotif={() => setNotifOpen(true)}
            onOpenAdmin={() => setAdminOpen(true)}
            onLogout={handleLogout}
          />
        </>
      )}
    </>
  );
}
