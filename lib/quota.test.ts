import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alertsFor,
  csvCell,
  estimateRate,
  forecast,
  parsePercent,
  parseProjectName,
  parseWibDateTime,
  type Reading,
} from './quota.ts';

const H = 3_600_000;
const T0 = Date.parse('2026-12-22T01:00:00Z');
const reset = new Date(T0 + 5 * H);

function r(percent: number, hoursFromT0: number, resetAt: Date = reset, quotaType: '5h' | 'weekly' = '5h'): Reading {
  return { quotaType, percent, resetAt, recordedAt: new Date(T0 + hoursFromT0 * H) };
}

test('parsePercent menerima koma desimal dan menolak di luar 0-100', () => {
  assert.deepEqual(parsePercent('68,5'), { ok: true, value: 68.5 });
  assert.deepEqual(parsePercent(0), { ok: true, value: 0 });
  assert.equal(parsePercent(101).ok, false);
  assert.equal(parsePercent(-1).ok, false);
  assert.equal(parsePercent('').ok, false);
  assert.equal(parsePercent('abc').ok, false);
});

test('parseWibDateTime memperlakukan isian sebagai WIB', () => {
  const v = parseWibDateTime('2026-12-22T14:30');
  assert.equal(v.ok, true);
  if (v.ok) assert.equal(v.value.toISOString(), '2026-12-22T07:30:00.000Z');
});

test('parseProjectName menolak nama kosong dan karakter kontrol', () => {
  assert.equal(parseProjectName('   ').ok, false);
  assert.equal(parseProjectName('a\u0007b').ok, false);
  assert.deepEqual(parseProjectName(' klien-a '), { ok: true, value: 'klien-a' });
});

test('estimateRate menghitung laju dari pasangan bacaan naik', () => {
  const rate = estimateRate([r(10, 0), r(20, 1)]);
  assert.ok(rate !== null);
  assert.ok(Math.abs(rate - 10) < 1e-9);
});

test('estimateRate melewati bacaan yang turun', () => {
  assert.equal(estimateRate([r(10, 0), r(5, 1)]), null);
});

test('forecast memprediksi habis dari laju terakhir', () => {
  const now = new Date(T0 + 1 * H);
  // 20% + 10%/jam: habis 9 jam sejak awal, melewati reset di jam ke-5, jadi cukup sampai reset
  const slow = forecast([r(10, 0), r(20, 1)], '5h', now);
  assert.equal(slow.reachesResetFirst, true);
  assert.ok(slow.exhaustAt !== null);
  // 70% + 20%/jam: habis sekitar jam ke-2,5 sebelum reset, jadi peringatan prediksi
  const fast = forecast([r(50, 0), r(70, 1)], '5h', now);
  assert.equal(fast.reachesResetFirst, false);
  assert.ok(Math.abs(fast.exhaustAt!.getTime() - (T0 + 2.5 * H)) < 1000);
});

test('forecast menandai periode berakhir saat reset sudah lewat', () => {
  const now = new Date(reset.getTime() + H);
  const f = forecast([r(40, 0)], '5h', now);
  assert.equal(f.periodEnded, true);
  assert.equal(f.estimatedPercent, null);
});

test('forecast memberi label perkiraan awal di bawah 14 hari data', () => {
  const now = new Date(T0 + 2 * H);
  assert.equal(forecast([r(10, 0), r(12, 1)], '5h', now).dataLabel, 'perkiraan awal');
});

test('forecast menandai bacaan lebih dari 8 jam untuk diisi ulang', () => {
  const now = new Date(T0 + 9 * H);
  const f = forecast([r(10, 0)], '5h', new Date(now.getTime()));
  assert.equal(f.needsRefresh, true);
});

test('alertsFor memunculkan peringatan 70% dan 90%', () => {
  const now = new Date(T0 + 1 * H);
  const f = forecast([r(75, 0), r(76, 0.5)], '5h', now);
  const kinds = alertsFor(f, { warn: 70, critical: 90 }).map((a) => a.kind);
  assert.deepEqual(kinds, ['warn']);
  const f2 = forecast([r(92, 0), r(93, 0.5)], '5h', now);
  assert.equal(alertsFor(f2, { warn: 70, critical: 90 })[0].kind, 'critical');
});

test('csvCell menetralisir rumus dan meng-escape tanda kutip', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell(null), '');
});
