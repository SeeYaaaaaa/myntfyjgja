import { useMemo, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  MessageSquareText,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { ChatRoom, NotificationItem, PresenceMap, User } from '../types/chat';
import {
  getDmChatId,
  getUnreadCountForChat,
  isSafeImageUrl,
  makeInitialsAvatar,
  searchWorkspace,
} from '../utils/chatLogic';
import { isUserOnlineStatus } from '../utils/storage';

type SearchSplitTab = 'all' | 'chats' | 'users' | 'messages';

interface SidebarProps {
  currentUser: User;
  users: User[];
  chats: ChatRoom[];
  activeChatId: string;
  notifications: NotificationItem[];
  presence: PresenceMap;
  searchQuery: string;
  mobileChatOpen: boolean;
  cloudConnected: boolean;
  cloudConnecting: boolean;
  cloudError?: string | null;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (value: string) => void;
  onSelectChat: (chatId: string) => void;
  onSelectSearchMessage: (chatId: string, messageId: string) => void;
  onSelectDm: (targetUser: User) => void;
  unreadNotifsTotal: number;
  onOpenNewChat: () => void;
  onOpenNotif: () => void;
  onToggleCloudAuth: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  currentUser,
  users,
  chats,
  activeChatId,
  notifications,
  presence,
  searchQuery,
  mobileChatOpen,
  cloudConnected,
  cloudConnecting,
  cloudError = null,
  searchInputRef,
  onSearchChange,
  onSelectChat,
  onSelectSearchMessage,
  onSelectDm,
  unreadNotifsTotal,
  onOpenNewChat,
  onOpenNotif,
  onToggleCloudAuth,
  onOpenSettings,
}: SidebarProps) {
  const [chatListExpanded, setChatListExpanded] = useState(true);
  const [searchTab, setSearchTab] = useState<SearchSplitTab>('all');

  const q = searchQuery.trim();
  const { matchedChats, matchedUsers, matchedMessages } = useMemo(
    () => searchWorkspace(chats, users, currentUser.id, searchQuery),
    [chats, users, currentUser.id, searchQuery]
  );

  const unreadMentionsFor = (chatId: string) =>
    notifications.filter(
      (n) => n.toUserId === currentUser.id && n.chatId === chatId && !n.read
    ).length;

  const totalMatches = matchedChats.length + matchedUsers.length + matchedMessages.length;

  const showChatsSection = searchTab === 'all' || searchTab === 'chats';
  const showUsersSection =
    searchTab === 'users' || (searchTab === 'all' && Boolean(q) && matchedUsers.length > 0);
  const showMessagesSection =
    searchTab === 'messages' || (searchTab === 'all' && Boolean(q) && matchedMessages.length > 0);

  const splitTabs: { key: SearchSplitTab; label: string; count: number }[] = [
    { key: 'all', label: 'Semua', count: q ? totalMatches : matchedChats.length },
    { key: 'chats', label: 'Chat', count: matchedChats.length },
    { key: 'users', label: 'User', count: matchedUsers.length },
    { key: 'messages', label: 'Pesan', count: matchedMessages.length },
  ];

  const hasVisibleResults =
    (showChatsSection && matchedChats.length > 0) ||
    (showUsersSection && matchedUsers.length > 0) ||
    (showMessagesSection && matchedMessages.length > 0);

  return (
    <aside
      id="sidebarPanel"
      className={`${
        mobileChatOpen ? 'hidden md:flex' : 'flex'
      } glass-strong w-full md:w-72 lg:w-80 rounded-3xl flex-col shrink-0 overflow-hidden text-slate-900 dark:text-slate-100`}
    >
      <div className="p-4 border-b border-slate-300/60 dark:border-white/15 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600 to-rose-700 text-white font-extrabold text-sm flex items-center justify-center shadow shrink-0">
            MN
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-extrabold text-sm truncate text-slate-900 dark:text-white">
                MyNotify
              </h2>
              <button
                type="button"
                onClick={onToggleCloudAuth}
                disabled={cloudConnecting}
                role="status"
                aria-label={
                  cloudConnected
                    ? 'Online Realtime Aktif'
                    : cloudError || 'Mode Lokal — Hubungkan ke cloud'
                }
                title={
                  cloudConnected
                    ? 'Online • Cloud Realtime Aktif (klik untuk putuskan)'
                    : cloudError || 'Mode Lokal — Klik untuk hubungkan Google Cloud Realtime'
                }
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold border transition cursor-pointer disabled:opacity-50 shrink-0 ${
                  cloudConnected
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : cloudError
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-200/80 dark:bg-slate-800/80 border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:border-emerald-500/50'
                }`}
              >
                <span
                  className={`block w-1.5 h-1.5 rounded-full ${
                    cloudConnected
                      ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]'
                      : cloudError
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                  }`}
                />
                <span>
                  {cloudConnecting
                    ? 'Proses'
                    : cloudConnected
                      ? 'Online'
                      : cloudError
                        ? 'Ulangi'
                        : 'Lokal'}
                </span>
              </button>
            </div>
            <p className="text-[10px] font-bold text-red-700 dark:text-red-400 truncate">
              Lionparcel Jogjakarta
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            id="headerNotifBtn"
            onClick={onOpenNotif}
            title="Notifikasi"
            aria-label={
              unreadNotifsTotal > 0
                ? `Notifikasi (${unreadNotifsTotal} belum dibaca)`
                : 'Notifikasi'
            }
            className="relative p-2 rounded-xl glass-subtle hover:bg-red-600 hover:text-white transition text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifsTotal > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-extrabold flex items-center justify-center shadow ring-2 ring-white/80 dark:ring-slate-900">
                {unreadNotifsTotal > 99 ? '99+' : unreadNotifsTotal}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenNewChat}
            title="Tambah Channel / Grup"
            aria-label="Tambah Channel atau Grup"
            className="p-2 rounded-xl glass-subtle hover:bg-red-600 hover:text-white transition text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search bar dengan icon & split-tab */}
      <div className="p-3 space-y-2 border-b border-slate-300/45 dark:border-white/10">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-slate-600 dark:text-slate-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            ref={searchInputRef}
            id="searchChatInput"
            type="search"
            aria-label="Cari channel, grup, user, atau isi pesan"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari semua keyword..."
            className="w-full pl-9 pr-8 py-2 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/90 dark:border-white/20 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600 focus:border-red-600 shadow-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                searchInputRef.current?.focus();
              }}
              title="Hapus pencarian"
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-600 hover:text-red-700 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:text-red-400 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Kategori pencarian"
          className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/85 border border-slate-300/70 dark:border-white/15"
        >
          {splitTabs.map((tab) => {
            const active = searchTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSearchTab(tab.key)}
                className={`px-1 py-1.5 rounded-xl text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-950 text-red-700 dark:text-red-400 shadow-sm ring-1 ring-slate-300/80 dark:ring-white/15'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                {q && (
                  <span
                    className={`text-[9px] font-extrabold px-1 rounded-full ${
                      active
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-300/80 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        aria-expanded={chatListExpanded}
        onClick={() => setChatListExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-slate-200/50 dark:hover:bg-white/5 transition cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          {chatListExpanded ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          {searchTab === 'users'
            ? 'Daftar User'
            : searchTab === 'messages'
              ? 'Hasil Pesan'
              : 'Channel & Grup'}
        </span>
        <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
          {searchTab === 'users'
            ? matchedUsers.length
            : searchTab === 'messages'
              ? matchedMessages.length
              : matchedChats.length}
        </span>
      </button>

      {chatListExpanded && (
        <div className="flex-1 overflow-y-auto px-2.5 pb-2.5 space-y-1.5">
          {showChatsSection &&
            matchedChats.map((chat) => {
              const lastMsg = chat.messages[chat.messages.length - 1];
              const isActive = chat.id === activeChatId;
              const unreadCount = isActive ? 0 : getUnreadCountForChat(chat, currentUser.id);
              const mentionCount = isActive ? 0 : unreadMentionsFor(chat.id);
              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className={`w-full text-left p-3 rounded-2xl transition flex items-center gap-3 cursor-pointer ${
                    isActive
                      ? 'bg-red-600/15 border border-red-600/50 shadow-sm'
                      : 'glass-subtle hover:bg-white dark:hover:bg-slate-800/90'
                  }`}
                >
                  {chat.avatar && isSafeImageUrl(chat.avatar) ? (
                    <img
                      src={chat.avatar}
                      alt={chat.name}
                      className="w-10 h-10 rounded-xl object-cover border border-white/80 shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${
                        chat.trainerOnly
                          ? 'from-violet-600 to-purple-700'
                          : chat.type === 'channel'
                            ? 'from-red-600 to-rose-700'
                            : 'from-slate-700 to-slate-900'
                      } text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-sm`}
                    >
                      {chat.trainerOnly ? '🎓' : chat.type === 'channel' ? '#' : '👥'}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {chat.locked ? '🔒 ' : ''}
                        {chat.name}
                      </span>
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                        {lastMsg ? lastMsg.time : ''}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                        {lastMsg ? lastMsg.text || lastMsg.fileName || 'Lampiran' : 'Belum ada pesan'}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {mentionCount > 0 && (
                          <span
                            title="Anda di-mention"
                            className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow"
                          >
                            @
                          </span>
                        )}
                        {unreadCount > 0 && (
                          <span
                            title="Pesan belum dibaca"
                            className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow"
                          >
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}

          {showUsersSection && matchedUsers.length > 0 && (
            <>
              {searchTab === 'all' && (
                <div className="px-2 pt-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  User Ditemukan
                </div>
              )}
              {matchedUsers.map((u) => {
                const online = isUserOnlineStatus(u.id, currentUser.id, presence);
                const dmId = getDmChatId(currentUser.id, u.id);
                const isActive = activeChatId === dmId;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onSelectDm(u)}
                    className={`w-full text-left p-2.5 rounded-2xl transition flex items-center gap-3 cursor-pointer ${
                      isActive
                        ? 'bg-red-600/15 border border-red-600/50 shadow-sm'
                        : 'glass-subtle hover:bg-white dark:hover:bg-slate-800/90'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={isSafeImageUrl(u.avatar) ? u.avatar : makeInitialsAvatar(u.name)}
                        alt={u.name}
                        className="w-9 h-9 rounded-full object-cover border border-white/80"
                      />
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                          online ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {u.name}
                      </div>
                      <div className="text-[10px] text-slate-700 dark:text-slate-300 truncate">
                        {u.position || u.role} • {online ? 'Online' : 'Offline'}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-red-700 dark:text-red-400 shrink-0">
                      DM
                    </span>
                  </button>
                );
              })}
            </>
          )}

          {showMessagesSection && matchedMessages.length > 0 && (
            <>
              {searchTab === 'all' && (
                <div className="px-2 pt-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Pesan Ditemukan
                </div>
              )}
              {matchedMessages.map((item) => (
                <button
                  key={`${item.chatId}_${item.messageId}`}
                  type="button"
                  onClick={() => onSelectSearchMessage(item.chatId, item.messageId)}
                  className="w-full text-left p-2.5 rounded-2xl glass-subtle hover:bg-white dark:hover:bg-slate-800/90 transition flex items-start gap-2.5 cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-xl bg-red-600/15 text-red-700 dark:text-red-400 flex items-center justify-center shrink-0 mt-0.5">
                    <MessageSquareText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
                        {item.chatName}
                      </span>
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                        {item.time}
                      </span>
                    </div>
                    <div className="text-[10px] font-semibold text-red-700 dark:text-red-400 truncate">
                      {item.senderName}
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300 line-clamp-2">
                      {item.snippet}
                    </div>
                  </div>
                </button>
              ))}
            </>
          )}

          {searchTab === 'messages' && !q && (
            <div className="text-[11px] text-slate-600 dark:text-slate-300 text-center py-6 px-3">
              Ketik satu atau beberapa keyword di atas untuk mencari isi pesan, nama pengirim, atau lampiran.
            </div>
          )}

          {(q || searchTab !== 'messages') && !hasVisibleResults && (
            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 text-center py-6 px-3">
              {q
                ? `Tidak ada hasil cocok untuk semua keyword "${q}".`
                : 'Belum ada data di kategori ini.'}
            </div>
          )}
        </div>
      )}

      {!chatListExpanded && <div className="flex-1" />}

      <div className="p-3 border-t border-slate-300/60 dark:border-white/15">
        <button
          type="button"
          onClick={onOpenSettings}
          title="Buka Setting"
          aria-label="Buka pengaturan akun dan aplikasi"
          className="w-full p-2 rounded-2xl hover:bg-slate-200/60 dark:hover:bg-white/10 transition flex items-center justify-between gap-2.5 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={
                isSafeImageUrl(currentUser.avatar)
                  ? currentUser.avatar
                  : makeInitialsAvatar(currentUser.name)
              }
              alt={currentUser.name}
              className="w-9 h-9 rounded-full object-cover border border-white/80 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {currentUser.name}
              </div>
              <div className="text-[10px] font-medium text-slate-700 dark:text-slate-300 truncate">
                {currentUser.position || currentUser.role}
              </div>
            </div>
          </div>
          <span className="p-1.5 rounded-xl glass-subtle text-slate-600 dark:text-slate-300 shrink-0">
            <Settings className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>
    </aside>
  );
}
