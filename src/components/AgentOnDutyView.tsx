import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Clock,
  Coffee,
  Download,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { OnDutySheetData, User } from '../types/chat';
import {
  buildOnDutyFromFeedSnapshot,
  fetchDashboardFeedFromLink,
} from '../utils/dashboardFeed';
import {
  downloadOnDutyTemplateXlsx,
  exportOnDutyXlsx,
  filterOnDutyAgents,
  getOnDutyTeams,
  type OnDutyStatusFilter,
} from '../utils/onDutyParser';

export interface AgentOnDutyPanelProps {
  currentUser: User;
  onDutySheet: OnDutySheetData | null;
  onSaveOnDutySheet: (sheet: OnDutySheetData | null) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function AgentOnDutyPanel({
  currentUser,
  onDutySheet,
  onSaveOnDutySheet,
  onToast,
}: AgentOnDutyPanelProps) {
  const savedSourceUrl = onDutySheet?.sourceUrl?.trim() || '';

  const [dutyQuery, setDutyQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<OnDutyStatusFilter>('all');
  const [linkEditorOpen, setLinkEditorOpen] = useState(!savedSourceUrl);
  const [dutyLinkUrl, setDutyLinkUrl] = useState(savedSourceUrl);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');

  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const syncingRef = useRef(false);
  const onSaveRef = useRef(onSaveOnDutySheet);
  const onToastRef = useRef(onToast);
  const userNameRef = useRef(currentUser.name);

  onSaveRef.current = onSaveOnDutySheet;
  onToastRef.current = onToast;
  userNameRef.current = currentUser.name;

  useEffect(() => {
    setDutyLinkUrl(savedSourceUrl);
    if (!savedSourceUrl) {
      setLinkEditorOpen(true);
    }
  }, [savedSourceUrl]);

  const dutyAgents = onDutySheet?.agents || [];
  const dutyTeams = useMemo(() => getOnDutyTeams(dutyAgents), [dutyAgents]);
  const dutyActiveCount = useMemo(
    () => dutyAgents.filter((a) => !a.isOff).length,
    [dutyAgents]
  );
  const dutyOffCount = dutyAgents.length - dutyActiveCount;

  const filteredDutyAgents = useMemo(
    () => filterOnDutyAgents(dutyAgents, dutyQuery, teamFilter, statusFilter),
    [dutyAgents, dutyQuery, teamFilter, statusFilter]
  );

  const pullFromLink = useCallback(async (rawUrl: string) => {
    const targetUrl = rawUrl.trim();
    if (!targetUrl || syncingRef.current) return false;
    syncingRef.current = true;
    setSyncing(true);
    setSyncError('');
    try {
      const snapshot = await fetchDashboardFeedFromLink(targetUrl);
      const parsed = buildOnDutyFromFeedSnapshot(
        snapshot,
        targetUrl.includes('docs.google.com') ? 'Google Sheets' : 'Link Jadwal',
        userNameRef.current
      );
      if (parsed.agents.length === 0) {
        const msg =
          'Tidak ada data Agent On Duty yang terbaca dari link tersebut. Pastikan header kolom sesuai template.';
        setSyncError(msg);
        onToastRef.current(msg, 'error');
        return false;
      }
      const nextSheet: OnDutySheetData = {
        ...parsed,
        sourceUrl: targetUrl,
        autoRefreshSec: 0,
      };
      onSaveRef.current(nextSheet);
      setTeamFilter('all');
      setStatusFilter('all');
      setLinkEditorOpen(false);
      onToastRef.current(
        `${parsed.agents.length} data Agent On Duty berhasil dimuat dari link!`,
        'success'
      );
      return true;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menarik data dari link.';
      setSyncError(msg);
      onToastRef.current(msg, 'error');
      return false;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const handleSubmitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = dutyLinkUrl.trim();
    if (!url) {
      onToast('Masukkan link Google Sheets, CSV, Excel online, atau JSON terlebih dahulu.', 'error');
      return;
    }
    await pullFromLink(url);
  };

  const handleDownloadTemplate = () => {
    const name = downloadOnDutyTemplateXlsx();
    onToast(`Template "${name}" berhasil diunduh.`, 'success');
  };

  const handleExportOnDuty = () => {
    if (!onDutySheet || onDutySheet.agents.length === 0) return;
    const name = exportOnDutyXlsx(onDutySheet);
    onToast(`Data "${name}" berhasil diekspor.`, 'success');
  };

  const handleFocusLinkInput = () => {
    setLinkEditorOpen(true);
    window.setTimeout(() => linkInputRef.current?.focus(), 40);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Toolbar Link Jadwal / Template / Ekspor */}
      <div className="p-3 sm:px-4 border-b border-slate-300/45 dark:border-white/10 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {savedSourceUrl ? (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void pullFromLink(savedSourceUrl)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Memuat...' : 'Perbarui'}
                </button>
                <button
                  type="button"
                  onClick={() => setLinkEditorOpen((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    linkEditorOpen
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Ganti Link
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleFocusLinkInput}
                className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                Hubungkan Link
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="px-3 py-1.5 rounded-xl glass-subtle hover:bg-white dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Template
            </button>

            {onDutySheet && dutyAgents.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportOnDuty}
                  className="px-3 py-1.5 rounded-xl glass-subtle hover:bg-white dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Ekspor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveOnDutySheet(null);
                    setDutyLinkUrl('');
                    setSyncError('');
                    setLinkEditorOpen(true);
                    onToast('Link & data Agent On Duty dihapus.', 'info');
                  }}
                  title="Hapus link & data Agent On Duty"
                  aria-label="Hapus link dan data Agent On Duty"
                  className="p-2 rounded-xl glass-subtle hover:bg-red-600 hover:text-white text-slate-600 dark:text-slate-300 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {onDutySheet && (
            <div className="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate max-w-full">
              Sumber: <span className="font-bold">{onDutySheet.fileName}</span> •{' '}
              {onDutySheet.uploadedAt}
            </div>
          )}
        </div>

        {linkEditorOpen && (
          <form
            onSubmit={handleSubmitLink}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-0.5"
          >
            <input
              ref={linkInputRef}
              id="onDutyLinkInput"
              type="text"
              value={dutyLinkUrl}
              onChange={(e) => setDutyLinkUrl(e.target.value)}
              placeholder="Tempel link Google Sheets, CSV, Excel online, atau JSON..."
              aria-label="Link data Agent On Duty"
              className="flex-1 px-3 py-2 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-slate-300 dark:border-white/20 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600"
            />
            <button
              type="submit"
              disabled={syncing}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60 shrink-0"
            >
              {syncing ? 'Menarik...' : savedSourceUrl ? 'Simpan & Tarik' : 'Tarik Data'}
            </button>
          </form>
        )}

        {syncError && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] font-medium text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{syncError}</span>
          </div>
        )}

        {dutyAgents.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="glass-subtle rounded-2xl p-2.5 text-center">
                <div className="text-lg font-extrabold text-slate-900 dark:text-white leading-none">
                  {dutyAgents.length}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-1">
                  Total Data
                </div>
              </div>
              <div className="glass-subtle rounded-2xl p-2.5 text-center border border-emerald-500/30">
                <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 leading-none">
                  {dutyActiveCount}
                </div>
                <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                  On Duty
                </div>
              </div>
              <div className="glass-subtle rounded-2xl p-2.5 text-center">
                <div className="text-lg font-extrabold text-slate-600 dark:text-slate-300 leading-none">
                  {dutyOffCount}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400 mt-1">
                  Off / Libur
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={dutyQuery}
                  onChange={(e) => setDutyQuery(e.target.value)}
                  placeholder="Cari nama, kode shift, jam break..."
                  aria-label="Cari Agent On Duty"
                  className="w-full pl-9 pr-3 py-2 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/90 dark:border-white/20 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600"
                />
              </div>
              <select
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                aria-label="Filter tim"
                className="px-3 py-2 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/90 dark:border-white/20 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-600"
              >
                <option value="all">Semua Tim</option>
                {dutyTeams.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    { key: 'all', label: 'Semua' },
                    { key: 'duty', label: 'On Duty' },
                    { key: 'off', label: 'Off' },
                  ] as { key: OnDutyStatusFilter; label: string }[]
                ).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setStatusFilter(s.key)}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                      statusFilter === s.key
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'glass-subtle text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 sm:p-4">
        {dutyAgents.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center gap-3 p-6">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Link2 className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Hubungkan Link Jadwal Agent On Duty
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-sm">
                Tempel link Google Sheets (publik), CSV, Excel online, atau JSON API berisi
                Nama Agent, Tim, Kode Shift Duty, Jam Duty, Jam Break, Tanggal, dan Status,
                lalu klik Tarik Data atau Perbarui kapan saja.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleFocusLinkInput}
                className="px-4 py-2 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow cursor-pointer flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                Masukkan Link Jadwal
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-4 py-2 rounded-2xl glass-subtle text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                Unduh Template Format
              </button>
            </div>
          </div>
        ) : filteredDutyAgents.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-600 dark:text-slate-400">
            Tidak ada agent yang cocok dengan pencarian atau filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            {/* Desktop table */}
            <table className="hidden md:table w-full text-left border-separate border-spacing-y-1.5">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <th className="px-3 py-1.5">Agent</th>
                  <th className="px-3 py-1.5">Tim</th>
                  <th className="px-3 py-1.5">Kode Shift Duty</th>
                  <th className="px-3 py-1.5">Jam Duty</th>
                  <th className="px-3 py-1.5">Jam Break</th>
                  <th className="px-3 py-1.5">Tanggal</th>
                  <th className="px-3 py-1.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredDutyAgents.map((agent) => (
                  <tr
                    key={agent.id}
                    className={`text-xs ${agent.isOff ? 'opacity-70' : ''}`}
                  >
                    <td className="px-3 py-2.5 rounded-l-2xl glass-subtle font-bold text-slate-900 dark:text-white">
                      {agent.name}
                    </td>
                    <td className="px-3 py-2.5 glass-subtle text-slate-700 dark:text-slate-300">
                      {agent.team}
                    </td>
                    <td className="px-3 py-2.5 glass-subtle">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${
                          agent.isOff
                            ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                            : 'bg-red-600/15 text-red-700 dark:text-red-300 border border-red-500/35'
                        }`}
                      >
                        {agent.shiftCode}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 glass-subtle font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                        {agent.shiftHours}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 glass-subtle font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Coffee className="w-3.5 h-3.5" />
                        {agent.breakTime}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 glass-subtle text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {agent.date || '-'}
                    </td>
                    <td className="px-3 py-2.5 rounded-r-2xl glass-subtle">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold whitespace-nowrap ${
                          agent.isOff
                            ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            agent.isOff ? 'bg-slate-400' : 'bg-emerald-500'
                          }`}
                        />
                        {agent.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile cards */}
            <div className="md:hidden space-y-2">
              {filteredDutyAgents.map((agent) => (
                <div
                  key={agent.id}
                  className={`glass-subtle rounded-2xl p-3 space-y-2 ${
                    agent.isOff ? 'opacity-75' : 'border border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {agent.name}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        {agent.team}
                        {agent.date ? ` • ${agent.date}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold shrink-0 ${
                        agent.isOff
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                          : 'bg-red-600/15 text-red-700 dark:text-red-300 border border-red-500/35'
                      }`}
                    >
                      {agent.shiftCode}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-slate-800 dark:text-slate-200">
                      <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      {agent.shiftHours}
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300">
                      <Coffee className="w-3.5 h-3.5" />
                      Break: {agent.breakTime}
                    </span>
                    <span
                      className={`ml-auto px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        agent.isOff
                          ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {agent.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface ScheduleAgentOnDutyViewProps extends AgentOnDutyPanelProps {
  unreadNotifsTotal: number;
  onOpenNotif: () => void;
}

export function ScheduleAgentOnDutyView({
  currentUser,
  onDutySheet,
  unreadNotifsTotal,
  onOpenNotif,
  onSaveOnDutySheet,
  onToast,
}: ScheduleAgentOnDutyViewProps) {
  const activeCount = useMemo(
    () => (onDutySheet?.agents || []).filter((a) => !a.isOff).length,
    [onDutySheet]
  );
  const totalCount = onDutySheet?.agents.length || 0;

  return (
    <section
      id="scheduleOnDutyPanel"
      aria-label="Schedule Agent On Duty"
      className="flex-1 min-h-0 glass-strong rounded-3xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
    >
      <div className="p-4 border-b border-slate-300/60 dark:border-white/15 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate">
            Schedule Agent On Duty
          </h1>
          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
            {totalCount > 0
              ? `${activeCount} On Duty • ${totalCount - activeCount} Off / Libur • Total ${totalCount} agent`
              : 'Tarik jadwal dari link Google Sheets, CSV, Excel, atau JSON'}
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

      <AgentOnDutyPanel
        currentUser={currentUser}
        onDutySheet={onDutySheet}
        onSaveOnDutySheet={onSaveOnDutySheet}
        onToast={onToast}
      />
    </section>
  );
}
