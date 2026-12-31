import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Coffee,
  ExternalLink,
  Link2,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { ChatRoom, OnDutySheetData, User } from '../types/chat';
import { isSafeHttpUrl, validateDashboardUrl } from '../utils/chatLogic';
import {
  filterAgentsForTeamName,
  getUserTeamDashboards,
} from '../utils/onDutyParser';

interface DashboardFullViewProps {
  currentUser: User;
  chats: ChatRoom[];
  dashboardLinks: Record<string, string>;
  initialChatId: string | null;
  unreadChatsTotal: number;
  onDutySheet: OnDutySheetData | null;
  onBack: () => void;
  onSaveDashboardUrl: (chatId: string, url: string) => void;
  onOpenOnDutyTab: () => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function DashboardFullView({
  currentUser,
  chats,
  dashboardLinks,
  initialChatId,
  unreadChatsTotal,
  onDutySheet,
  onBack,
  onSaveDashboardUrl,
  onOpenOnDutyTab,
  onToast,
}: DashboardFullViewProps) {
  const teamDashboards = useMemo(
    () => getUserTeamDashboards(chats, dashboardLinks, currentUser),
    [chats, dashboardLinks, currentUser]
  );

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialChatId && teamDashboards.some((d) => d.chat.id === initialChatId)) {
      return initialChatId;
    }
    const firstWithUrl = teamDashboards.find((d) => Boolean(d.dashboardUrl));
    return firstWithUrl?.chat.id || teamDashboards[0]?.chat.id || '';
  });

  const [reloadNonce, setReloadNonce] = useState(0);
  const [urlEditorOpen, setUrlEditorOpen] = useState(false);
  const [showDutyDrawer, setShowDutyDrawer] = useState(true);

  useEffect(() => {
    if (!teamDashboards.some((d) => d.chat.id === selectedId)) {
      setSelectedId(teamDashboards[0]?.chat.id || '');
    }
  }, [teamDashboards, selectedId]);

  const activeItem =
    teamDashboards.find((d) => d.chat.id === selectedId) || teamDashboards[0] || null;
  const activeUrl =
    activeItem && isSafeHttpUrl(activeItem.dashboardUrl) ? activeItem.dashboardUrl : '';

  const [urlDraft, setUrlDraft] = useState(activeUrl);

  useEffect(() => {
    setUrlDraft(activeItem?.dashboardUrl || '');
  }, [activeItem?.chat.id, activeItem?.dashboardUrl]);

  const allowedTeamNames = useMemo(
    () => new Set(teamDashboards.map((d) => d.chat.name.trim().toLowerCase())),
    [teamDashboards]
  );

  const teamAgents = useMemo(() => {
    if (!onDutySheet || !activeItem) return [];
    const matched = filterAgentsForTeamName(onDutySheet.agents, activeItem.chat.name);
    if (matched.length > 0) return matched;
    if (activeItem.chat.type === 'channel') {
      return onDutySheet.agents.filter((agent) => {
        const teamLower = agent.team.trim().toLowerCase();
        if (!teamLower || teamLower === 'umum') return true;
        return Array.from(allowedTeamNames).some(
          (room) => room.includes(teamLower) || teamLower.includes(room)
        );
      });
    }
    return [];
  }, [onDutySheet, activeItem, allowedTeamNames]);

  const onDutyCount = teamAgents.filter((a) => !a.isOff).length;

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const res = validateDashboardUrl(urlDraft);
    if (!res.ok) {
      onToast(res.error || 'URL dashboard tidak valid.', 'error');
      return;
    }
    onSaveDashboardUrl(activeItem.chat.id, res.normalized);
    setUrlEditorOpen(false);
    setReloadNonce((n) => n + 1);
  };

  return (
    <div
      id="dashboardFullView"
      role="region"
      aria-label="Dashboard Tim"
      className="fixed top-0 left-0 right-0 z-[55] flex flex-col safe-fullscreen-overlay gap-2.5 text-slate-900 dark:text-slate-100"
      style={{ height: 'var(--vvh, 100dvh)' }}
    >
      {/* Header bar dengan tombol Kembali + badge chat belum dibaca */}
      <header className="glass-strong rounded-3xl px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            id="dashboardBackBtn"
            onClick={onBack}
            aria-label={
              unreadChatsTotal > 0
                ? `Kembali ke chat, ${unreadChatsTotal} pesan belum dibaca`
                : 'Kembali ke chat'
            }
            className="relative flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/85 dark:bg-slate-900/80 hover:bg-red-600 hover:text-white border border-slate-300/80 dark:border-white/20 text-xs font-extrabold text-slate-900 dark:text-white shadow-sm transition shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
            {unreadChatsTotal > 0 && (
              <span
                id="dashboardUnreadBadge"
                className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow ring-2 ring-white dark:ring-slate-900"
              >
                {unreadChatsTotal > 99 ? '99+' : unreadChatsTotal}
              </span>
            )}
          </button>

          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold truncate text-slate-900 dark:text-white leading-tight">
              Dashboard<span className="hidden sm:inline"> Tim</span>
            </h1>
            <p className="text-[10px] sm:text-[11px] font-semibold text-red-700 dark:text-red-400 truncate">
              {activeItem ? `${teamDashboards.length} tim Anda` : 'Tidak ada tim'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeItem && (
            <button
              type="button"
              id="dashboardLinkConfigBtn"
              onClick={() => setUrlEditorOpen((prev) => !prev)}
              title="Atur link dashboard tim ini"
              aria-label="Atur link dashboard"
              className={`p-2 rounded-xl transition cursor-pointer ${
                urlEditorOpen
                  ? 'bg-red-600 text-white'
                  : 'glass-subtle hover:bg-red-600 hover:text-white text-slate-700 dark:text-slate-200'
              }`}
            >
              <Link2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDutyDrawer((prev) => !prev)}
            title="Tampilkan atau sembunyikan Agent On Duty"
            aria-pressed={showDutyDrawer}
            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
              showDutyDrawer
                ? 'bg-emerald-600/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40'
                : 'glass-subtle text-slate-700 dark:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">On Duty</span>
            {teamAgents.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold leading-none">
                {onDutyCount}
              </span>
            )}
          </button>
          {activeUrl && (
            <>
              <button
                type="button"
                id="dashboardRefreshBtn"
                onClick={() => setReloadNonce((n) => n + 1)}
                title="Muat ulang halaman dashboard"
                aria-label="Muat ulang dashboard"
                className="p-2 rounded-xl glass-subtle hover:bg-white dark:hover:bg-slate-800 transition text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <a
                href={activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka di tab baru"
                aria-label="Buka dashboard di tab baru"
                className="hidden sm:flex p-2 rounded-xl glass-subtle hover:bg-white dark:hover:bg-slate-800 transition text-slate-700 dark:text-slate-200"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </>
          )}
        </div>
      </header>

      {/* Strip pemilih tim yang diikuti user */}
      <div
        role="tablist"
        aria-label="Daftar tim yang Anda ikuti"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0"
      >
        {teamDashboards.map(({ chat, dashboardUrl }) => {
          const isSelected = activeItem?.chat.id === chat.id;
          return (
            <button
              key={chat.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setSelectedId(chat.id);
                setUrlEditorOpen(false);
              }}
              className={`px-3 py-1.5 rounded-2xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
                isSelected
                  ? 'bg-red-600 text-white shadow-md shadow-red-600/25'
                  : 'glass-strong text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800/90'
              }`}
            >
              <span>{chat.trainerOnly ? '🎓' : chat.type === 'channel' ? '#' : '👥'}</span>
              <span className="truncate max-w-[180px]">{chat.name}</span>
              {dashboardUrl && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                  }`}
                  title="Dashboard terhubung"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Form inline edit URL dashboard tim */}
      {urlEditorOpen && activeItem && (
        <form
          onSubmit={handleSaveUrl}
          className="glass-strong rounded-2xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0"
        >
          <input
            id="dashboardUrlInput"
            type="text"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="Tempel link Looker Studio, Power BI, Google Sheets, atau halaman web..."
            aria-label="Link dashboard tim"
            className="flex-1 px-3 py-2 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-slate-300 dark:border-white/20 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition cursor-pointer"
            >
              Simpan Link
            </button>
            <button
              type="button"
              onClick={() => setUrlEditorOpen(false)}
              className="px-3 py-2 rounded-xl glass-subtle text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Konten utama: Embed halaman web dashboard + Ringkasan Agent On Duty tim */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2.5">
        <div className="flex-1 min-h-0 glass-strong rounded-3xl overflow-hidden flex flex-col">
          {!activeItem ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Belum ada tim yang Anda ikuti.
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Hubungi Admin untuk ditambahkan ke grup tim Anda.
              </p>
            </div>
          ) : !activeUrl ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-red-600/15 text-red-700 dark:text-red-400 flex items-center justify-center">
                <Link2 className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Dashboard {activeItem.chat.name} Belum Diatur
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-md">
                  Tempel link dashboard tim seperti Looker Studio, Power BI, Google
                  Sheets, atau halaman web lainnya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUrlEditorOpen(true)}
                className="px-4 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-lg shadow-red-600/25 transition cursor-pointer"
              >
                + Atur Link Dashboard
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-[260px] bg-white/90 dark:bg-slate-950/70 relative">
                <iframe
                  key={`${activeItem.chat.id}-${reloadNonce}-${activeUrl}`}
                  src={activeUrl}
                  title={`Dashboard ${activeItem.chat.name}`}
                  className="w-full h-full border-0"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
              <div className="px-4 py-2 border-t border-slate-300/50 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                <span className="truncate">Sumber: {activeUrl}</span>
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-red-700 dark:text-red-400 hover:underline flex items-center gap-1"
                >
                  Buka di tab baru
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </>
          )}
        </div>

        {/* Panel Agent On Duty sesuai tim yang dipilih */}
        {showDutyDrawer && (
          <aside className="w-full lg:w-80 max-h-[38vh] lg:max-h-none glass-strong rounded-3xl flex flex-col overflow-hidden shrink-0">
            <div className="px-4 py-3 border-b border-slate-300/50 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100 truncate">
                  Agent On Duty
                </h2>
                <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                  {onDutySheet
                    ? `${onDutyCount} aktif dari ${teamAgents.length} data`
                    : 'Belum ada link jadwal'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenOnDutyTab}
                className="px-2.5 py-1.5 rounded-xl bg-red-600/15 hover:bg-red-600 text-red-700 dark:text-red-300 hover:text-white text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
              >
                <Link2 className="w-3 h-3" />
                Kelola
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {!onDutySheet ? (
                <div className="text-center py-6 px-3">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Data jadwal belum tersedia.
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    Klik Kelola untuk menghubungkan link Google Sheets, CSV, atau Excel online.
                  </p>
                </div>
              ) : teamAgents.length === 0 ? (
                <div className="text-center py-6 px-3 text-[11px] text-slate-600 dark:text-slate-400">
                  Tidak ada data agent yang cocok dengan tim{' '}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {activeItem?.chat.name}
                  </span>
                  .
                </div>
              ) : (
                teamAgents.map((agent) => (
                  <div
                    key={agent.id}
                    className={`p-2.5 rounded-2xl border transition ${
                      agent.isOff
                        ? 'glass-subtle opacity-75 border-slate-300/60 dark:border-white/10'
                        : 'glass-subtle border-emerald-500/30 dark:border-emerald-400/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {agent.name}
                        </div>
                        <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                          {agent.team}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold shrink-0 ${
                          agent.isOff
                            ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                            : 'bg-red-600/15 text-red-700 dark:text-red-300 border border-red-500/30'
                        }`}
                      >
                        {agent.shiftCode}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                        {agent.shiftHours}
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300">
                        <Coffee className="w-3 h-3" />
                        Break: {agent.breakTime}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
