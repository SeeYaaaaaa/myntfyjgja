import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserSendInChat,
  extractHistoryItems,
  extractTaggedUsers,
  extractUrls,
  filterWfmRows,
  getDmChatId,
  getUnreadCountForChat,
  isDuplicateUserEmail,
  matchesAllKeywords,
  parseMentionSegments,
  sanitizeOtpInput,
  searchWorkspace,
  validateDashboardUrl,
} from './chatLogic';
import type { ChatRoom, User } from '../types/chat';

const mainAdmin: User = {
  id: 'mainadmin',
  name: 'Main Admin',
  email: 'mainadmin',
  password: '1234',
  role: 'Main Admin',
  status: 'approved',
  avatar: '',
};

const trainer: User = {
  id: 'trainer_jogja',
  name: 'Dina Larasati',
  email: 'trainer@lionparcel.id',
  password: '1234',
  role: 'Trainer',
  status: 'approved',
  avatar: '',
};

const staff: User = {
  id: 'ops_jogja',
  name: 'Raka Pratama',
  email: 'raka@lionparcel.id',
  password: '1234',
  role: 'Staff',
  status: 'approved',
  avatar: '',
};

const pendingUser: User = {
  id: 'u_pending',
  name: 'Budi Santoso',
  email: 'budi@lionparcel.id',
  password: '1234',
  role: 'Staff',
  status: 'pending',
  avatar: '',
};

const allUsers = [mainAdmin, trainer, staff, pendingUser];

test('parseMentionSegments does not highlight email domains as mentions', () => {
  const segs = parseMentionSegments('Hubungi budi@lionparcel.id atau @DinaLarasati dan @all');
  assert.deepEqual(segs, [
    { text: 'Hubungi budi@lionparcel.id atau ', mentionType: 'none' },
    { text: '@DinaLarasati', mentionType: 'user' },
    { text: ' dan ', mentionType: 'none' },
    { text: '@all', mentionType: 'all' },
  ]);
});

test('extractTaggedUsers ignores emails and pending users', () => {
  const tagged = extractTaggedUsers('Email raka@lionparcel.id, cc @DinaLarasati @BudiSantoso', allUsers, 'mainadmin');
  assert.deepEqual(
    tagged.map((u) => u.id),
    ['trainer_jogja']
  );

  const taggedAll = extractTaggedUsers('Mohon perhatian @all', allUsers, 'mainadmin');
  assert.deepEqual(
    taggedAll.map((u) => u.id).sort(),
    ['ops_jogja', 'trainer_jogja']
  );
});

test('canUserSendInChat enforces trainerOnly and locked group rules', () => {
  const trainerChannel: ChatRoom = {
    id: 'ch_trainer',
    name: 'Trainer',
    type: 'channel',
    trainerOnly: true,
    messages: [],
  };
  assert.equal(canUserSendInChat(trainerChannel, staff).ok, false);
  assert.equal(canUserSendInChat(trainerChannel, trainer).ok, true);
  assert.equal(canUserSendInChat(trainerChannel, mainAdmin).ok, true);

  const lockedGroup: ChatRoom = {
    id: 'grp_1',
    name: 'Ops',
    type: 'group',
    adminId: 'trainer_jogja',
    locked: true,
    messages: [],
  };
  assert.equal(canUserSendInChat(lockedGroup, staff).ok, false);
  assert.equal(canUserSendInChat(lockedGroup, trainer).ok, true);
  assert.equal(canUserSendInChat(lockedGroup, mainAdmin).ok, true);
});

test('validateDashboardUrl blocks unsafe protocols and normalizes https', () => {
  assert.equal(validateDashboardUrl('').ok, true);
  assert.equal(validateDashboardUrl('javascript:alert(1)').ok, false);
  assert.deepEqual(validateDashboardUrl('lionparcel.com/dash'), {
    ok: true,
    normalized: 'https://lionparcel.com/dash',
  });
});

test('getUnreadCountForChat counts unread messages accurately even after deletions', () => {
  const chat: ChatRoom = {
    id: 'c1',
    name: 'Test',
    type: 'group',
    messages: [
      { id: '1', senderId: 'mainadmin', senderName: 'MA', text: 'Hi', time: '09:00', sentAt: '', readBy: ['mainadmin', 'ops_jogja'], type: 'text' },
      { id: '2', senderId: 'ops_jogja', senderName: 'RP', text: 'Own msg', time: '09:01', sentAt: '', readBy: ['ops_jogja'], type: 'text' },
      { id: '3', senderId: 'trainer_jogja', senderName: 'DL', text: 'New msg', time: '09:02', sentAt: '', readBy: ['trainer_jogja'], type: 'text' },
    ],
  };
  assert.equal(getUnreadCountForChat(chat, 'ops_jogja'), 1);
  assert.equal(getUnreadCountForChat(chat, 'mainadmin'), 2);
});

test('extractUrls trims trailing punctuation and skips unsafe schemes', () => {
  assert.deepEqual(extractUrls('Lihat https://example.com/a, dan javascript:alert(1)!'), [
    'https://example.com/a',
  ]);
});

test('extractHistoryItems separates images, files, and links newest-first', () => {
  const chat: ChatRoom = {
    id: 'c1',
    name: 'Hist',
    type: 'group',
    messages: [
      { id: 'm1', senderId: 'mainadmin', senderName: 'MA', text: 'Cek https://lionparcel.com', time: '09:00', sentAt: '', readBy: [], type: 'text' },
      { id: 'm2', senderId: 'mainadmin', senderName: 'MA', text: 'foto.png', fileName: 'foto.png', fileUrl: 'data:image/png;base64,AAAA', time: '09:01', sentAt: '', readBy: [], type: 'file' },
      { id: 'm3', senderId: 'mainadmin', senderName: 'MA', text: 'sop.pdf', fileName: 'sop.pdf', fileUrl: 'data:application/pdf;base64,BBBB', time: '09:02', sentAt: '', readBy: [], type: 'file' },
    ],
  };
  const items = extractHistoryItems(chat);
  assert.deepEqual(
    items.map((i) => i.kind),
    ['file', 'image', 'link']
  );
});

test('getDmChatId is symmetric', () => {
  assert.equal(getDmChatId('a', 'b'), getDmChatId('b', 'a'));
});

test('sanitizeOtpInput keeps at most 6 digits', () => {
  assert.equal(sanitizeOtpInput('12a34-5678'), '123456');
});

test('isDuplicateUserEmail respects excludeUserId', () => {
  assert.equal(isDuplicateUserEmail(allUsers, 'raka@lionparcel.id'), true);
  assert.equal(isDuplicateUserEmail(allUsers, 'raka@lionparcel.id', 'ops_jogja'), false);
  assert.equal(isDuplicateUserEmail(allUsers, 'baru@lionparcel.id'), false);
});

test('filterWfmRows searches case-insensitively with multi-keyword matching', () => {
  const data = {
    fileName: 'wfm.xlsx',
    uploadedAt: '',
    uploadedBy: 'Main Admin',
    headers: ['Nama', 'Shift', 'Tanggal'],
    rows: [
      ['Raka Pratama', 'Pagi', '28 Des'],
      ['Dina Larasati', 'Siang', '28 Des'],
    ],
  };
  assert.equal(filterWfmRows(data, 'pagi').length, 1);
  assert.equal(filterWfmRows(data, 'raka pagi').length, 1);
  assert.equal(filterWfmRows(data, 'dina pagi').length, 0);
  assert.equal(filterWfmRows(data, '28 des').length, 2);
  assert.equal(filterWfmRows(data, 'malam').length, 0);
});

test('matchesAllKeywords requires every keyword regardless of order', () => {
  assert.equal(matchesAllKeywords('Koordinator Operasional Hub Jogja', 'jogja operasional'), true);
  assert.equal(matchesAllKeywords('Koordinator Operasional Hub Jogja', 'jogja bandung'), false);
  assert.equal(matchesAllKeywords('Apa saja', '   '), true);
});

test('searchWorkspace matches chats, users, and messages across all keywords', () => {
  const chats: ChatRoom[] = [
    {
      id: 'ch_1',
      name: 'Pengumuman Umum',
      type: 'channel',
      desc: 'Operasional Jogja',
      messages: [
        {
          id: 'm1',
          senderId: 'mainadmin',
          senderName: 'Main Admin',
          text: 'Laporan pickup Sleman pagi 92%',
          time: '09:00',
          sentAt: '2026-12-28T09:00:00Z',
          readBy: ['mainadmin'],
          type: 'text',
        },
      ],
    },
    {
      id: 'dm_other',
      name: 'Private Lain',
      type: 'dm',
      participants: ['trainer_jogja', 'ops_jogja'],
      messages: [
        {
          id: 'm2',
          senderId: 'trainer_jogja',
          senderName: 'Dina Larasati',
          text: 'Pesan rahasia sleman pickup',
          time: '09:05',
          sentAt: '2026-12-28T09:05:00Z',
          readBy: ['trainer_jogja'],
          type: 'text',
        },
      ],
    },
  ];
  const usersWithMeta: User[] = [
    mainAdmin,
    { ...trainer, position: 'Trainer Operasional', dept: 'Learning' },
    { ...staff, position: 'Koordinator Hub', dept: 'Hub Jogja' },
  ];

  const msgRes = searchWorkspace(chats, usersWithMeta, 'mainadmin', 'sleman pickup');
  assert.deepEqual(
    msgRes.matchedChats.map((c) => c.id),
    ['ch_1']
  );
  assert.deepEqual(
    msgRes.matchedMessages.map((m) => m.messageId),
    ['m1']
  );

  const userRes = searchWorkspace(chats, usersWithMeta, 'mainadmin', 'hub raka');
  assert.deepEqual(
    userRes.matchedUsers.map((u) => u.id),
    ['ops_jogja']
  );
});
