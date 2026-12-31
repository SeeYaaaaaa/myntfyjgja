import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatRoom, User } from '../types/chat';
import {
  filterAgentsForTeamName,
  filterOnDutyAgents,
  getUserTeamDashboards,
  isUserMemberOfRoom,
  parseOnDutyMatrix,
} from './onDutyParser';

const mainAdmin: User = {
  id: 'mainadmin',
  name: 'Main Admin',
  email: 'mainadmin',
  password: '1',
  role: 'Main Admin',
  status: 'approved',
  avatar: '',
};

const dina: User = {
  id: 'trainer_jogja',
  name: 'Dina Larasati',
  email: 'trainer@lionparcel.id',
  password: '1',
  role: 'Trainer',
  status: 'approved',
  avatar: '',
};

const rooms: ChatRoom[] = [
  { id: 'ch_general', name: 'Pengumuman Umum', type: 'channel', messages: [] },
  {
    id: 'grp_tim1',
    name: 'Tim 1 - Pickup & Drop',
    type: 'group',
    members: ['mainadmin', 'trainer_jogja', 'ops_jogja'],
    messages: [],
  },
  {
    id: 'grp_tim2',
    name: 'Tim 2 - Sorting Center',
    type: 'group',
    members: ['mainadmin', 'ops_jogja'],
    messages: [],
  },
  {
    id: 'dm_mainadmin__trainer_jogja',
    name: 'DM',
    type: 'dm',
    participants: ['mainadmin', 'trainer_jogja'],
    messages: [],
  },
];

test('isUserMemberOfRoom scopes groups by membership and excludes DMs', () => {
  assert.equal(isUserMemberOfRoom(rooms[0], dina), true);
  assert.equal(isUserMemberOfRoom(rooms[1], dina), true);
  assert.equal(isUserMemberOfRoom(rooms[2], dina), false);
  assert.equal(isUserMemberOfRoom(rooms[3], dina), false);
  assert.equal(isUserMemberOfRoom(rooms[2], mainAdmin), true);
  assert.equal(isUserMemberOfRoom(rooms[3], mainAdmin), false);
});

test('getUserTeamDashboards attaches URL only for followed teams', () => {
  const links = {
    grp_tim1: 'https://example.com/tim1',
    grp_tim2: 'https://example.com/tim2',
  };
  const dinaDashboards = getUserTeamDashboards(rooms, links, dina);
  assert.deepEqual(
    dinaDashboards.map((d) => d.chat.id),
    ['ch_general', 'grp_tim1']
  );
  assert.equal(dinaDashboards[1].dashboardUrl, 'https://example.com/tim1');

  const adminDashboards = getUserTeamDashboards(rooms, links, mainAdmin);
  assert.deepEqual(
    adminDashboards.map((d) => d.chat.id),
    ['ch_general', 'grp_tim1', 'grp_tim2']
  );
});

test('parseOnDutyMatrix detects Indonesian headers, shift code, break time, and OFF rows', () => {
  const matrix = [
    ['Jadwal Harian Lionparcel'],
    ['Nama Agent', 'Tim', 'Kode Shift Duty', 'Jam Duty', 'Jam Break', 'Tanggal', 'Status'],
    ['Dina Larasati', 'Tim 1 - Pickup & Drop', 'S1-PAGI', '07:00 - 15:00', '11:30 - 12:00', '2026-12-29', 'On Duty'],
    ['Raka Pratama', 'Tim 2 - Sorting Center', 'OFF', '-', '-', '2026-12-29', ''],
  ];
  const parsed = parseOnDutyMatrix(matrix, 'jadwal.xlsx', 'Main Admin');
  assert.equal(parsed.agents.length, 2);
  assert.equal(parsed.agents[0].name, 'Dina Larasati');
  assert.equal(parsed.agents[0].shiftCode, 'S1-PAGI');
  assert.equal(parsed.agents[0].shiftHours, '07:00 - 15:00');
  assert.equal(parsed.agents[0].breakTime, '11:30 - 12:00');
  assert.equal(parsed.agents[0].isOff, false);
  assert.equal(parsed.agents[1].isOff, true);
  assert.equal(parsed.agents[1].status, 'Off / Libur');
});

test('parseOnDutyMatrix combines Break 1 and Break 2 columns', () => {
  const matrix = [
    ['Agent', 'Team', 'Shift Code', 'Jam Kerja', 'Break 1', 'Break 2'],
    ['Budi', 'Pickup', 'M1', '08:00-16:00', '10:30', '13:00'],
  ];
  const parsed = parseOnDutyMatrix(matrix, 'b.xlsx', 'Admin');
  assert.equal(parsed.agents[0].breakTime, '10:30 • 13:00');
  assert.equal(parsed.agents[0].shiftCode, 'M1');
});

test('filterOnDutyAgents filters by keyword, team, and duty status', () => {
  const parsed = parseOnDutyMatrix(
    [
      ['Nama Agent', 'Tim', 'Kode Shift', 'Jam Duty', 'Jam Break', 'Tanggal', 'Status'],
      ['Dina', 'Tim 1', 'S1', '07:00-15:00', '11:30', '2026-12-29', 'On Duty'],
      ['Raka', 'Tim 2', 'S2', '14:00-22:00', '18:00', '2026-12-29', 'On Duty'],
      ['Sinta', 'Tim 1', 'OFF', '-', '-', '2026-12-29', 'Libur'],
    ],
    't.xlsx',
    'Admin'
  );

  assert.equal(filterOnDutyAgents(parsed.agents, '', 'all', 'duty').length, 2);
  assert.equal(filterOnDutyAgents(parsed.agents, '', 'all', 'off').length, 1);
  assert.equal(filterOnDutyAgents(parsed.agents, '11:30', 'Tim 1', 'all').length, 1);
  assert.equal(
    filterAgentsForTeamName(parsed.agents, 'Tim 1 - Pickup & Drop').length,
    2
  );
});
