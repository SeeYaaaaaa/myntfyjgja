import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOnDutyFromFeedSnapshot,
  filterDashboardFeedRows,
  parseDashboardFeedPayload,
} from './dashboardFeed';
import {
  isBlockedHostname,
  isPrivateOrBlockedIp,
  normalizeDashboardDataUrl,
  validatePublicFetchUrl,
} from './urlSafety';

test('normalizeDashboardDataUrl converts Google Sheets edit/pub links to CSV export URLs', () => {
  const edit = normalizeDashboardDataUrl(
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit#gid=12345'
  );
  assert.equal(edit.ok, true);
  assert.equal(edit.kind, 'sheets');
  assert.equal(
    edit.normalizedUrl,
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/export?format=csv&gid=12345'
  );

  const pub = normalizeDashboardDataUrl(
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTest/pubhtml'
  );
  assert.equal(pub.ok, true);
  assert.equal(pub.kind, 'sheets');
  assert.equal(
    pub.normalizedUrl,
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTest/pub?output=csv'
  );

  const json = normalizeDashboardDataUrl('https://api.example.com/report.json');
  assert.equal(json.kind, 'json');

  const embed = normalizeDashboardDataUrl('https://lookerstudio.google.com/embed/reporting/abc');
  assert.equal(embed.kind, 'embed');

  assert.equal(normalizeDashboardDataUrl('file:///etc/passwd').ok, false);
  assert.equal(normalizeDashboardDataUrl('javascript:alert(1)').ok, false);
});

test('SSRF guards block loopback, private, metadata, and unsafe schemes', () => {
  assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrBlockedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('::1'), true);
  assert.equal(isPrivateOrBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('142.250.190.78'), false);

  assert.equal(isBlockedHostname('localhost'), true);
  assert.equal(isBlockedHostname('internal.local'), true);
  assert.equal(isBlockedHostname('docs.google.com'), false);

  assert.equal(validatePublicFetchUrl('file:///etc/passwd').ok, false);
  assert.equal(validatePublicFetchUrl('http://127.0.0.1:3000/api').ok, false);
  assert.equal(validatePublicFetchUrl('https://user:pass@example.com/a.csv').ok, false);
  assert.equal(validatePublicFetchUrl('https://docs.google.com/spreadsheets/d/abc/export?format=csv').ok, true);
});

test('parseDashboardFeedPayload parses CSV into KPI cards and detects On Duty columns', () => {
  const csv = [
    'Nama Agent,Tim,Kode Shift Duty,Jam Duty,Jam Break,Paket,Status',
    'Dina Larasati,Tim 1,S1-PAGI,07:00 - 15:00,11:30 - 12:00,45,On Duty',
    'Raka Pratama,Tim 2,S2-SIANG,14:00 - 22:00,17:30 - 18:00,55,On Duty',
    'Sinta Wijaya,Tim 1,OFF,-,-,0,Off',
  ].join('\n');

  const snapshot = parseDashboardFeedPayload('https://example.com/data.csv', {
    sourceType: 'csv',
    normalizedUrl: 'https://example.com/data.csv',
    text: csv,
    fetchedAt: '2026-12-29T04:00:00.000Z',
  });

  assert.equal(snapshot.headers.length, 7);
  assert.equal(snapshot.rows.length, 3);
  assert.equal(snapshot.hasOnDutyColumns, true);
  assert.equal(snapshot.kpis[0].value, '3');
  assert.ok(snapshot.kpis.some((k) => k.label === 'Total Paket' && k.value === '100'));

  const onDuty = buildOnDutyFromFeedSnapshot(snapshot, 'Google Sheet', 'Admin');
  assert.equal(onDuty.agents.length, 3);
  assert.equal(onDuty.agents[0].shiftCode, 'S1-PAGI');
  assert.equal(onDuty.agents[0].breakTime, '11:30 - 12:00');
  assert.equal(onDuty.agents[2].isOff, true);
});

test('parseDashboardFeedPayload handles wrapped JSON arrays and flat KPI objects', () => {
  const wrapped = parseDashboardFeedPayload('https://api.example.com/data.json', {
    sourceType: 'json',
    normalizedUrl: 'https://api.example.com/data.json',
    text: JSON.stringify({
      data: [
        { Tim: 'Pickup', Sukses: 90, Persen: '95%' },
        { Tim: 'Delivery', Sukses: 110, Persen: '85%' },
      ],
    }),
    fetchedAt: '2026-12-29T04:00:00.000Z',
  });
  assert.equal(wrapped.rows.length, 2);
  assert.ok(wrapped.kpis.some((k) => k.label === 'Total Sukses' && k.value === '200'));
  assert.ok(wrapped.kpis.some((k) => k.label === 'Rata-rata Persen' && k.value === '90%'));
  assert.equal(filterDashboardFeedRows(wrapped.rows, 'pickup').length, 1);

  const flat = parseDashboardFeedPayload('https://api.example.com/kpi.json', {
    sourceType: 'json',
    normalizedUrl: 'https://api.example.com/kpi.json',
    text: JSON.stringify({ TotalPickup: 140, SLA: '98%' }),
    fetchedAt: '2026-12-29T04:00:00.000Z',
  });
  assert.deepEqual(flat.headers, ['Metrik', 'Nilai']);
  assert.equal(flat.rows.length, 2);
});
