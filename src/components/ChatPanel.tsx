import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  FolderOpen,
  Paperclip,
  Pin,
  Settings,
  SmilePlus,
  X,
} from 'lucide-react';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { VoiceRecorderButton } from './VoiceRecorderButton';
import type {
  ChatRoom,
  Message,
  PresenceMap,
  ReplyReference,
  User,
} from '../types/chat';
import {
  canUserSendInChat,
  formatExactTimestamp,
  isChatAdmin,
  isImageMessage,
  isSafeDownloadUrl,
  isSafeHttpUrl,
  isSafeImageUrl,
  makeInitialsAvatar,
  parseMentionSegments,
  validateDashboardUrl,
} from '../utils/chatLogic';
import { isUserOnlineStatus } from '../utils/storage';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '😮', '🎉'];

interface ChatPanelProps {
  chat: ChatRoom;
  currentUser: User;
  users: User[];
  presence: PresenceMap;
  dashboardUrl: string;
  replyTarget: ReplyReference | null;
  mobileChatOpen: boolean;
  jumpToMessageId: string | null;
  onClearJumpToMessage: () => void;
  onBackMobile: () => void;
  onSaveDashboardUrl: (url: string) => void;
  onSendMessage: (text: string) => void;
  onUploadFile: (file: File) => void;
  onSendVoiceNote: (dataUrl: string, durationSec: number, mimeType: string) => void;
  onSetReply: (reply: ReplyReference | null) => void;
  onTogglePin: (messageId: string) => void;
  onUnpin: () => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onEditMessage: (messageId: string, newText: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onOpenReadInfo: (message: Message) => void;
  onOpenHistory: () => void;
  onOpenWfm: () => void;
  onOpenGroupSettings: () => void;
  onOpenDashboard: () => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function ChatPanel({
  chat,
  currentUser,
  users,
  presence,
  dashboardUrl,
  replyTarget,
  mobileChatOpen,
  jumpToMessageId,
  onClearJumpToMessage,
  onBackMobile,
  onSaveDashboardUrl,
  onSendMessage,
  onUploadFile,
  onSendVoiceNote,
  onSetReply,
  onTogglePin,
  onUnpin,
  onToggleReaction,
  onEditMessage,
  onDeleteMessage,
  onOpenReadInfo,
  onOpenHistory,
  onOpenWfm,
  onOpenGroupSettings,
  onOpenDashboard,
  onToast,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [dashboardDraft, setDashboardDraft] = useState(dashboardUrl);
  const [openPickerMsgId, setOpenPickerMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const lastChatIdRef = useRef<string>(chat.id);
  const lastMsgCountRef = useRef<number>(chat.messages.length);

  useEffect(() => {
    setDashboardDraft(dashboardUrl);
  }, [dashboardUrl, chat.id]);

  // Close transient menus & scroll to bottom only when switching chats or receiving a new message
  useEffect(() => {
    if (lastChatIdRef.current !== chat.id) {
      setOpenPickerMsgId(null);
      setEditingMsgId(null);
      setMentionOpen(false);
      lastChatIdRef.current = chat.id;
      lastMsgCountRef.current = chat.messages.length;
      if (!jumpToMessageId) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }
      return;
    }
    if (chat.messages.length > lastMsgCountRef.current && !jumpToMessageId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    lastMsgCountRef.current = chat.messages.length;
  }, [chat.id, chat.messages.length, jumpToMessageId]);

  useEffect(() => {
    if (!jumpToMessageId) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(`msg-${jumpToMessageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(jumpToMessageId);
        window.setTimeout(() => setHighlightedMsgId(null), 1900);
      }
      onClearJumpToMessage();
    }, 60);
    return () => window.clearTimeout(t);
  }, [jumpToMessageId, chat.id, onClearJumpToMessage]);

  // Click outside closes emoji picker & mention popup
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (openPickerMsgId && !target.closest('[data-emoji-zone]')) {
        setOpenPickerMsgId(null);
      }
      if (mentionOpen && composerRef.current && !composerRef.current.contains(target)) {
        setMentionOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPickerMsgId(null);
        setMentionOpen(false);
        setEditingMsgId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openPickerMsgId, mentionOpen]);

  const isDm = chat.type === 'dm';
  const admin = isChatAdmin(chat, currentUser);
  const sendPerm = canUserSendInChat(chat, currentUser);

  const otherId = isDm
    ? (chat.participants || []).find((id) => id !== currentUser.id)
    : undefined;
  const otherUser = otherId ? users.find((u) => u.id === otherId) : undefined;
  const otherOnline = otherUser
    ? isUserOnlineStatus(otherUser.id, currentUser.id, presence)
    : false;

  const pinnedMsg = chat.pinnedMessageId
    ? chat.messages.find((m) => m.id === chat.pinnedMessageId) || null
    : null;

  const mentionMatch = draft.match(/(?:^|\s)@([A-Za-z0-9_.\-]*)$/);
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : '';
  const approvedUsers = users.filter((u) => u.status === 'approved');
  const mentionCandidates = mentionMatch
    ? approvedUsers.filter(
        (u) =>
          u.name.toLowerCase().includes(mentionQuery) ||
          u.id.toLowerCase().includes(mentionQuery) ||
          u.email.toLowerCase().includes(mentionQuery)
      )
    : [];
  const showAllMention =
    Boolean(mentionMatch) &&
    ('all'.includes(mentionQuery) ||
      'semua'.includes(mentionQuery) ||
      'everyone'.includes(mentionQuery));

  const insertMention = (handle: string) => {
    setDraft((prev) => prev.replace(/@([A-Za-z0-9_.\-]*)$/, `@${handle} `));
    setMentionOpen(false);
    messageInputRef.current?.focus();
  };

  const handleSaveDashboard = () => {
    const res = validateDashboardUrl(dashboardDraft);
    if (!res.ok) {
      onToast(res.error || 'URL dashboard tidak valid.', 'error');
      return;
    }
    setDashboardDraft(res.normalized);
    onSaveDashboardUrl(res.normalized);
  };

  const handleSubmitMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!sendPerm.ok) {
      onToast(sendPerm.reason, 'error');
      return;
    }
    onSendMessage(trimmed);
    setDraft('');
    setMentionOpen(false);
  };

  const handleJumpToPinned = () => {
    if (!pinnedMsg) return;
    const el = document.getElementById(`msg-${pinnedMsg.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(pinnedMsg.id);
      window.setTimeout(() => setHighlightedMsgId(null), 1900);
    }
  };

  const handleCommitEdit = (msgId: string) => {
    const trimmed = editingDraft.trim();
    if (!trimmed) {
      onToast('Pesan tidak boleh kosong.', 'error');
      return;
    }
    onEditMessage(msgId, trimmed);
    setEditingMsgId(null);
    setEditingDraft('');
  };

  const descText = (() => {
    const memberCount = Array.isArray(chat.members) ? chat.members.length : 0;
    const parts = [chat.desc || 'Ruang kolaborasi tim'];
    if (chat.type === 'group' && memberCount > 0) parts.push(`${memberCount} anggota`);
    if (chat.trainerOnly) parts.push('Khusus Trainer');
    return parts.join(' • ');
  })();

  const safeDashboardHref = dashboardUrl && isSafeHttpUrl(dashboardUrl) ? dashboardUrl : '';

  return (
    <main
      id="chatMainPanel"
      className={`${
        mobileChatOpen ? 'flex' : 'hidden md:flex'
      } flex-1 glass-strong rounded-3xl flex-col overflow-hidden min-w-0 text-slate-900 dark:text-slate-100`}
    >
      {/* Header */}
      <div className="p-3 sm:p-4 border-b border-slate-300/60 dark:border-white/15 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            title="Kembali ke Daftar Chat"
            aria-label="Kembali ke Daftar Chat"
            className="md:hidden p-2 rounded-xl glass-subtle hover:scale-105 transition shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="relative shrink-0">
            {isDm ? (
              otherUser?.avatar && isSafeImageUrl(otherUser.avatar) ? (
                <img
                  src={otherUser.avatar}
                  alt={otherUser.name}
                  className="w-10 h-10 rounded-xl object-cover border border-white/70 shadow-sm"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-rose-600 text-white font-bold text-sm flex items-center justify-center shadow-sm">
                  👤
                </div>
              )
            ) : chat.avatar && isSafeImageUrl(chat.avatar) ? (
              <img
                src={chat.avatar}
                alt={chat.name}
                className="w-10 h-10 rounded-xl object-cover border border-white/70 shadow-sm"
              />
            ) : (
              <div
                className={`w-10 h-10 rounded-xl bg-gradient-to-br ${
                  chat.trainerOnly
                    ? 'from-violet-500 to-purple-600'
                    : 'from-red-500 to-rose-600'
                } text-white font-bold text-sm flex items-center justify-center shadow-sm`}
              >
                {chat.trainerOnly ? '🎓' : chat.type === 'channel' ? '#' : '👥'}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-extrabold text-sm sm:text-base truncate">
              {isDm
                ? otherUser?.name || chat.name
                : `${chat.locked ? '🔒 ' : ''}${chat.name}`}
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate flex items-center gap-1">
              {isDm ? (
                <>
                  <span
                    className={`inline-block w-2 h-2 rounded-full ${
                      otherOnline ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {otherOnline ? 'Online' : 'Offline'} • Chat Pribadi
                </>
              ) : (
                descText
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenHistory}
            title="History"
            aria-label="History"
            className="w-8 h-8 rounded-xl glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-700 hover:text-red-700 dark:hover:text-red-400 transition flex items-center justify-center cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
          </button>
          {!isDm && (
            <button
              type="button"
              onClick={onOpenWfm}
              title="Schedule"
              aria-label="Schedule"
              className="w-8 h-8 rounded-xl glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-700 hover:text-red-700 dark:hover:text-red-400 transition flex items-center justify-center cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
            </button>
          )}
          {!isDm && admin && (
            <button
              type="button"
              onClick={onOpenGroupSettings}
              title="Pengaturan"
              aria-label="Pengaturan"
              className="w-8 h-8 rounded-xl glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-700 hover:text-red-700 dark:hover:text-red-400 transition flex items-center justify-center cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
          <span className="hidden xl:inline-flex px-2 py-1 rounded-full bg-slate-200/80 dark:bg-slate-800/85 border border-slate-300/60 dark:border-white/15 text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 shrink-0">
            {isDm
              ? 'DM'
              : chat.trainerOnly
                ? 'Trainer'
                : chat.type === 'channel'
                  ? 'Channel'
                  : chat.locked
                    ? 'Terkunci'
                    : 'Grup'}
          </span>
        </div>
      </div>

      {/* Dashboard link bar */}
      {!isDm && (
        <div className="px-4 py-2 border-b border-slate-300/45 dark:border-white/10 flex items-center gap-2">
          <input
            type="url"
            aria-label="Link dashboard grup"
            value={dashboardDraft}
            onChange={(e) => setDashboardDraft(e.target.value)}
            placeholder="Tempel link dashboard grup (https://...)"
            className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/85 dark:border-white/20 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
          />
          <button
            type="button"
            onClick={handleSaveDashboard}
            className="px-3 py-1.5 rounded-xl glass-subtle text-[11px] font-bold hover:scale-105 transition shrink-0 cursor-pointer"
          >
            Simpan
          </button>
          {safeDashboardHref && (
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-3 py-1.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-[11px] font-bold shrink-0 transition cursor-pointer"
            >
              Buka
            </button>
          )}
        </div>
      )}

      {/* Pinned message bar */}
      {pinnedMsg && (
        <div className="px-4 py-2 border-b border-white/25 dark:border-white/10 bg-amber-500/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleJumpToPinned}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Pesan Disematkan
              </div>
              <div className="text-xs truncate opacity-90">
                {pinnedMsg.senderName}: {pinnedMsg.text || pinnedMsg.fileName || 'Lampiran'}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={onUnpin}
            title="Lepas Pin"
            aria-label="Lepas pin pesan"
            className="p-1.5 rounded-xl glass-subtle text-[10px] font-bold hover:bg-red-500/20 text-red-600 dark:text-red-400 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div id="messagesContainer" className="flex-1 overflow-y-auto p-4 space-y-3">
        {chat.messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-70 py-10">
            <div className="w-12 h-12 rounded-2xl glass-subtle flex items-center justify-center text-xl mb-2">
              💬
            </div>
            <div className="text-xs font-bold">Belum ada pesan di sini</div>
            <p className="text-[11px] mt-0.5">
              Mulai percakapan atau ketik @ untuk menyebut rekan tim.
            </p>
          </div>
        ) : (
          chat.messages.map((msg) => {
            const isMe = msg.senderId === currentUser.id;
            const isPinned = chat.pinnedMessageId === msg.id;
            const isHighlighted = highlightedMsgId === msg.id;
            const sender = users.find((u) => u.id === msg.senderId);
            const avatarUrl =
              sender?.avatar && isSafeImageUrl(sender.avatar)
                ? sender.avatar
                : makeInitialsAvatar(msg.senderName);
            const reactions = Object.entries(msg.reactions || {}).filter(
              ([, list]) => Array.isArray(list) && list.length > 0
            );
            const exactTime = formatExactTimestamp(msg);
            const readByList = Array.isArray(msg.readBy)
              ? msg.readBy
              : msg.senderId
                ? [msg.senderId]
                : [];
            const isImg = isImageMessage(msg) && isSafeImageUrl(msg.fileUrl);

            return (
              <div
                key={msg.id}
                id={`msg-${msg.id}`}
                className={`flex items-end gap-2 animate-bubble-pop ${
                  isMe ? 'justify-end' : 'justify-start'
                }`}
              >
                {!isMe && (
                  <img
                    src={avatarUrl}
                    alt={msg.senderName}
                    className="w-8 h-8 rounded-full object-cover border border-white/60 shrink-0"
                  />
                )}
                <div
                  data-emoji-zone
                  className={`relative max-w-[82%] sm:max-w-[76%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                    isMe
                      ? 'bg-gradient-to-br from-red-500 to-rose-600 text-white rounded-br-sm'
                      : 'glass-subtle rounded-bl-sm'
                  } ${isPinned ? 'ring-2 ring-amber-400/80' : ''} ${
                    isHighlighted ? 'animate-pinned-pulse' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-0.5">
                    <span className="text-[11px] font-bold opacity-90">
                      {msg.senderName}{' '}
                      {isPinned && (
                        <span className="ml-1" title="Disematkan">
                          📌
                        </span>
                      )}
                    </span>
                    <span
                      title={`Terkirim: ${exactTime}`}
                      className="text-[10px] opacity-75 cursor-help whitespace-nowrap"
                    >
                      {msg.time}
                      {msg.edited ? ' • diedit' : ''}
                    </span>
                  </div>

                  {msg.replyTo && (
                    <div className="mb-1.5 px-2.5 py-1 rounded-xl bg-black/10 dark:bg-white/10 border-l-2 border-white/70 text-[11px]">
                      <div className="font-bold">{msg.replyTo.senderName}</div>
                      <div className="opacity-85 truncate">{msg.replyTo.text}</div>
                    </div>
                  )}

                  {editingMsgId === msg.id ? (
                    <div className="space-y-1.5 mt-1">
                      <input
                        type="text"
                        aria-label="Edit pesan"
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCommitEdit(msg.id);
                          } else if (e.key === 'Escape') {
                            setEditingMsgId(null);
                          }
                        }}
                        autoFocus
                        className="w-full min-w-[200px] px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="px-2 py-1 rounded-lg bg-black/20 text-[10px] font-bold cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCommitEdit(msg.id)}
                          className="px-2.5 py-1 rounded-lg bg-white text-red-600 text-[10px] font-bold cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  ) : msg.type === 'audio' && msg.fileUrl && isSafeDownloadUrl(msg.fileUrl) ? (
                    <AudioMessagePlayer
                      src={msg.fileUrl}
                      fileName={msg.fileName}
                      durationSec={msg.audioDurationSec}
                      isMe={isMe}
                    />
                  ) : msg.type === 'file' && msg.fileUrl && isSafeDownloadUrl(msg.fileUrl) ? (
                    <div className="space-y-1.5">
                      {isImg && (
                        <img
                          src={msg.fileUrl}
                          alt={msg.fileName || 'Gambar'}
                          className="max-h-56 w-auto rounded-xl object-cover border border-white/40"
                        />
                      )}
                      <a
                        href={msg.fileUrl}
                        download={msg.fileName || 'file'}
                        className="inline-flex items-center gap-2 text-xs font-bold underline break-all"
                      >
                        {isImg ? '🖼️' : '📄'} {msg.fileName || 'Unduh File'}
                      </a>
                    </div>
                  ) : (
                    <div className="text-sm whitespace-pre-wrap break-words">
                      {parseMentionSegments(msg.text).map((seg, idx) =>
                        seg.mentionType === 'all' ? (
                          <span
                            key={idx}
                            className="px-1.5 py-0.5 rounded-lg bg-amber-300/35 font-extrabold underline decoration-amber-400"
                          >
                            {seg.text}
                          </span>
                        ) : seg.mentionType === 'user' ? (
                          <span
                            key={idx}
                            className="px-1.5 py-0.5 rounded-lg bg-black/15 dark:bg-white/20 font-bold underline"
                          >
                            {seg.text}
                          </span>
                        ) : (
                          <span key={idx}>{seg.text}</span>
                        )
                      )}
                    </div>
                  )}

                  {reactions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {reactions.map(([emoji, list]) => {
                        const reactedByMe = list.includes(currentUser.id);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => onToggleReaction(msg.id, emoji)}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                              reactedByMe
                                ? 'bg-amber-400/35 ring-1 ring-amber-400'
                                : 'bg-black/10 dark:bg-white/10 hover:bg-black/15'
                            }`}
                          >
                            <span>{emoji}</span>
                            <span>{list.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenReadInfo(msg)}
                      title="Lihat detail waktu & pembaca pesan"
                      className="text-[10px] font-semibold opacity-85 hover:opacity-100 underline cursor-pointer"
                    >
                      👁️ {readByList.length} dibaca
                    </button>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        aria-label="Tambah reaksi emoji"
                        onClick={() =>
                          setOpenPickerMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        className="opacity-85 hover:opacity-100 cursor-pointer"
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePin(msg.id)}
                        className="text-[10px] font-semibold opacity-85 hover:opacity-100 cursor-pointer"
                      >
                        {isPinned ? 'Lepas Pin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSetReply({
                            messageId: msg.id,
                            senderName: msg.senderName,
                            text: msg.text || msg.fileName || 'Lampiran',
                          });
                          messageInputRef.current?.focus();
                        }}
                        className="text-[10px] font-semibold opacity-85 hover:opacity-100 underline cursor-pointer"
                      >
                        Balas
                      </button>
                      {isMe && msg.type === 'text' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingDraft(msg.text);
                          }}
                          className="text-[10px] font-semibold opacity-85 hover:opacity-100 underline cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      {(isMe || admin) && (
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(msg.id)}
                          className="text-[10px] font-semibold opacity-85 hover:opacity-100 underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>

                  {openPickerMsgId === msg.id && (
                    <div className="mt-1.5 p-1 rounded-2xl glass-strong flex items-center gap-1 justify-center animate-popup-bounce">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            onToggleReaction(msg.id, em);
                            setOpenPickerMsgId(null);
                          }}
                          className="text-sm px-1.5 py-0.5 rounded-xl hover:bg-black/10 dark:hover:bg-white/15 transition cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {isMe && (
                  <img
                    src={avatarUrl}
                    alt={msg.senderName}
                    className="w-8 h-8 rounded-full object-cover border border-white/60 shrink-0"
                  />
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Reply Bar */}
      {replyTarget && (
        <div className="mx-4 mb-1 px-3 py-2 rounded-2xl glass-subtle border-l-4 border-red-500 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold truncate">{replyTarget.senderName}</div>
            <div className="text-[11px] opacity-80 truncate">{replyTarget.text}</div>
          </div>
          <button
            type="button"
            onClick={() => onSetReply(null)}
            aria-label="Batalkan balasan"
            className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <div ref={composerRef} className="p-3 border-t border-white/30 dark:border-white/10 relative">
        {mentionOpen && mentionMatch && (showAllMention || mentionCandidates.length > 0) && (
          <div className="absolute bottom-full left-3 mb-2 w-64 max-h-48 overflow-y-auto glass-strong rounded-2xl p-1.5 shadow-2xl z-30 animate-popup-bounce">
            {showAllMention && (
              <button
                type="button"
                onClick={() => insertMention('all')}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-red-500/15 flex items-center gap-2.5 text-left transition border-b border-white/25 dark:border-white/10 mb-1 cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-red-500 to-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                  ALL
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-red-600 dark:text-red-400 truncate">
                    @all (Semua Anggota)
                  </div>
                  <div className="text-[10px] text-slate-600 dark:text-slate-300 truncate">
                    Kirim notifikasi ke {approvedUsers.length} akun
                  </div>
                </div>
              </button>
            )}
            {mentionCandidates.map((u) => {
              const handle = u.name.replace(/\s+/g, '');
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => insertMention(handle)}
                  className="w-full px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-slate-800/70 flex items-center gap-2.5 text-left transition cursor-pointer"
                >
                  <img
                    src={isSafeImageUrl(u.avatar) ? u.avatar : makeInitialsAvatar(u.name)}
                    alt={u.name}
                    className="w-7 h-7 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{u.name}</div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-300 truncate">
                      @{handle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <form onSubmit={handleSubmitMessage} className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={!sendPerm.ok}
            onClick={() => fileInputRef.current?.click()}
            title="Unggah File"
            aria-label="Unggah File"
            className="p-2.5 rounded-2xl glass-subtle hover:scale-105 transition shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
          </button>
          <VoiceRecorderButton
            disabled={!sendPerm.ok}
            onSendVoiceNote={onSendVoiceNote}
            onToast={onToast}
          />
          <input
            ref={messageInputRef}
            id="messageInput"
            type="text"
            autoComplete="off"
            disabled={!sendPerm.ok}
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              setMentionOpen(/(?:^|\s)@([A-Za-z0-9_.\-]*)$/.test(val));
            }}
            placeholder="Tulis pesan... (ketik @ untuk tag user)"
            className="flex-1 min-w-0 px-4 py-2.5 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-300/85 dark:border-white/20 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600 disabled:opacity-60 shadow-sm"
          />
          <button
            type="submit"
            disabled={!sendPerm.ok}
            className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-xs shadow hover:scale-105 transition shrink-0 disabled:opacity-50 cursor-pointer"
          >
            Kirim
          </button>
        </form>

        {!sendPerm.ok && (
          <div className="mt-2 text-center text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded-xl py-1.5 px-3">
            {sendPerm.reason}
          </div>
        )}
      </div>
    </main>
  );
}
