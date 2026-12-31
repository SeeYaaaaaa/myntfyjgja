import { useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  MessageCircle,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { OnDutySheetData, PresenceMap, User } from '../types/chat';
import { isSafeImageUrl, makeInitialsAvatar } from '../utils/chatLogic';
import { isUserOnlineStatus } from '../utils/storage';
import { AgentOnDutyPanel } from './AgentOnDutyView';

export type ContactsSubTab = 'list' | 'onduty';
type PresenceFilter = 'all' | 'online' | 'offline';

interface ContactsViewProps {
  currentUser: User;
  users: User[];
  presence: PresenceMap;
  onDutySheet: OnDutySheetData | null;
  unreadNotifsTotal: number;
  subTab: ContactsSubTab;
  onChangeSubTab: (tab: ContactsSubTab) => void;
  onSelectDm: (targetUser: User) => void;
  onOpenNotif: () => void;
  onSaveOnDutySheet: (sheet: OnDutySheetData | null) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function ContactsView({
  currentUser,
  users,
  presence,
  onDutySheet,
  unreadNotifsTotal,
  subTab,
  onChangeSubTab,
  onSelectDm,
  onOpenNotif,
  onSaveOnDutySheet,
  onToast,
}: ContactsViewProps) {
  const [contactQuery, setContactQuery] = useState('');
  const [presenceFilter, setPresenceFilter] = useState<PresenceFilter>('all');

  const approvedContacts = useMemo(
    () =>
      users
        .filter((u) => u.status === 'approved')
        .sort((a, b) => {
          if (a.id === currentUser.id) return -1;
          if (b.id === currentUser.id) return 1;
          const aOn = isUserOnlineStatus(a.id, currentUser.id, presence);
          const bOn = isUserOnlineStatus(b.id, currentUser.id, presence);
          if (aOn !== bOn) return aOn ? -1 : 1;
          return a.name.localeCompare(b.name, 'id-ID');
        }),
    [users, currentUser.id, presence]
  );

  const onlineTotal = useMemo(
    () =>
      approvedContacts.filter((u) =>
        isUserOnlineStatus(u.id, currentUser.id, presence)
      ).length,
    [approvedContacts, currentUser.id, presence]
  );
  const offlineTotal = approvedContacts.length - onlineTotal;

  const filteredContacts = useMemo(() => {
    const q = contactQuery.trim().toLowerCase();
    return approvedContacts.filter((u) => {
      const online = isUserOnlineStatus(u.id, currentUser.id, presence);
      if (presenceFilter === 'online' && !online) return false;
      if (presenceFilter === 'offline' && online) return false;
      if (!q) return true;
      const hay = `${u.name} ${u.email} ${u.role} ${u.position || ''} ${u.dept || ''} ${u.workId || ''}`.toLowerCase();
      return q.split(/\s+/).every((kw) => hay.includes(kw));
    });
  }, [approvedContacts, contactQuery, presenceFilter, currentUser.id, presence]);

  const dutyAgents = onDutySheet?.agents || [];
  const dutyActiveCount = useMemo(
    () => dutyAgents.filter((a) => !a.isOff).length,
    [dutyAgents]
  );

  return (
    <section
      id="contactsPanel"
      aria-label="Kontak dan Agent On Duty"
      className="flex-1 min-h-0 glass-strong rounded-3xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
    >
      {/* Header + Switcher Sub-Tab */}
      <div className="p-4 border-b border-slate-300/60 dark:border-white/15 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate">
              Kontak & Agent On Duty
            </h1>
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
              {onlineTotal} Online • {offlineTotal} Offline
              {onDutySheet ? ` • ${dutyActiveCount} Agent On Duty` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNotif}
            title="Notifikasi"
            aria-label={
              unreadNotifsTotal > 0
                ? `Notifikasi (${unreadNotifsTotal} belum dibaca)`
                : 'Notifikasi'
            }
            className="relative p-2 rounded-xl glass-subtle hover:bg-red-600 hover:text-white transition text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifsTotal > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-extrabold flex items-center justify-center shadow ring-2 ring-white/80 dark:ring-slate-900">
                {unreadNotifsTotal > 99 ? '99+' : unreadNotifsTotal}
              </span>
            )}
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Menu kontak"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/85 border border-slate-300/70 dark:border-white/15"
        >
          <button
            type="button"
            role="tab"
            id="contactsSubTabList"
            aria-selected={subTab === 'list'}
            onClick={() => onChangeSubTab('list')}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              subTab === 'list'
                ? 'bg-white dark:bg-slate-950 text-red-700 dark:text-red-400 shadow-sm ring-1 ring-slate-300/80 dark:ring-white/15'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            Daftar Kontak
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-extrabold">
              {approvedContacts.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            id="contactsSubTabOnDuty"
            aria-selected={subTab === 'onduty'}
            onClick={() => onChangeSubTab('onduty')}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              subTab === 'onduty'
                ? 'bg-white dark:bg-slate-950 text-red-700 dark:text-red-400 shadow-sm ring-1 ring-slate-300/80 dark:ring-white/15'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            Agent On Duty
            {dutyAgents.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-extrabold">
                {dutyActiveCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Konten Sub-Tab: DAFTAR KONTAK */}
      {subTab === 'list' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="p-3 sm:px-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 border-b border-slate-300/40 dark:border-white/10 shrink-0">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                placeholder="Cari nama, jabatan, divisi, atau ID..."
                aria-label="Cari kontak"
                className="w-full pl-9 pr-8 py-2 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/90 dark:border-white/20 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600 [&::-webkit-search-cancel-button]:hidden"
              />
              {contactQuery && (
                <button
                  type="button"
                  onClick={() => setContactQuery('')}
                  aria-label="Hapus pencarian kontak"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {(
                [
                  { key: 'all', label: `Semua (${approvedContacts.length})` },
                  { key: 'online', label: `Online (${onlineTotal})` },
                  { key: 'offline', label: `Offline (${offlineTotal})` },
                ] as { key: PresenceFilter; label: string }[]
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setPresenceFilter(pill.key)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                    presenceFilter === pill.key
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 xl:grid-cols-2 gap-2.5 content-start">
            {filteredContacts.length === 0 ? (
              <div className="col-span-full text-center py-10 text-xs text-slate-600 dark:text-slate-400">
                Tidak ada kontak yang sesuai filter.
              </div>
            ) : (
              filteredContacts.map((u) => {
                const online = isUserOnlineStatus(u.id, currentUser.id, presence);
                const isSelf = u.id === currentUser.id;
                return (
                  <div
                    key={u.id}
                    className="glass-subtle rounded-2xl p-3 flex items-center justify-between gap-3 hover:bg-white/90 dark:hover:bg-slate-800/80 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={
                            isSafeImageUrl(u.avatar)
                              ? u.avatar
                              : makeInitialsAvatar(u.name)
                          }
                          alt={u.name}
                          className="w-11 h-11 rounded-full object-cover border-2 border-white/80 dark:border-slate-700"
                        />
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                            online ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {u.name}
                            {isSelf ? ' (Anda)' : ''}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                              online
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                                : 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border border-slate-400/30'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                online ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            {online ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate mt-0.5">
                          {u.position || u.role}
                          {u.dept ? ` • ${u.dept}` : ''}
                        </div>
                        {u.workId && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            ID: {u.workId}
                          </div>
                        )}
                      </div>
                    </div>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => onSelectDm(u)}
                        className="px-3 py-2 rounded-xl bg-red-600/15 hover:bg-red-600 text-red-700 dark:text-red-300 hover:text-white text-[11px] font-bold flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Chat</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Konten Sub-Tab: AGENT ON DUTY */}
      {subTab === 'onduty' && (
        <AgentOnDutyPanel
          currentUser={currentUser}
          onDutySheet={onDutySheet}
          onSaveOnDutySheet={onSaveOnDutySheet}
          onToast={onToast}
        />
      )}
    </section>
  );
}
