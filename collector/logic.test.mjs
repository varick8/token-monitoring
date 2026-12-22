import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usageRowsFromOtlp, sanitizeHook, decideBrake, projectNameFromCwd, readingsFromStatusline, Outbox } from './logic.mjs';

const attrs = (o) =>
  Object.entries(o).map(([key, v]) => ({ key, value: typeof v === 'number' ? { intValue: String(v) } : { stringValue: v } }));

function body(temporality, points) {
  return {
    resourceMetrics: [
      {
        scopeMetrics: [
          {
            metrics: [
              {
                name: 'claude_code.token.usage',
                sum: {
                  aggregationTemporality: temporality,
                  dataPoints: points.map(([type, model, value, t]) => ({
                    asInt: String(value),
                    timeUnixNano: String(t * 1_000_000_000n),
                    attributes: attrs({ type, model, 'session.id': 's1' }),
                  })),
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

const T = 1_798_000_000n; // detik

test('delta temporality langsung dipakai sebagai pemakaian', () => {
  const state = { cumulative: new Map(), sessionProject: new Map([['s1', 'klien-a']]) };
  const rows = usageRowsFromOtlp(body(1, [['input', 'claude-x', 120, T], ['output', 'claude-x', 45, T]]), state);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].input_tokens, 120);
  assert.equal(rows[0].project_name, 'klien-a');
  assert.equal(rows[1].output_tokens, 45);
});

test('cumulative temporality hanya mengirim selisih', () => {
  const state = { cumulative: new Map(), sessionProject: new Map() };
  const first = usageRowsFromOtlp(body(2, [['cacheRead', 'm', 1000, T]]), state);
  const second = usageRowsFromOtlp(body(2, [['cacheRead', 'm', 1300, T + 60n]]), state);
  const again = usageRowsFromOtlp(body(2, [['cacheRead', 'm', 1300, T + 120n]]), state);
  assert.equal(first[0].cache_read_tokens, 1000);
  assert.equal(second[0].cache_read_tokens, 300);
  assert.equal(again.length, 0);
});

test('nilai kumulatif yang turun dianggap sesi baru', () => {
  const state = { cumulative: new Map(), sessionProject: new Map() };
  usageRowsFromOtlp(body(2, [['input', 'm', 500, T]]), state);
  const rows = usageRowsFromOtlp(body(2, [['input', 'm', 80, T + 60n]]), state);
  assert.equal(rows[0].input_tokens, 80);
});

test('tipe token tidak dikenal diabaikan', () => {
  const state = { cumulative: new Map(), sessionProject: new Map() };
  assert.equal(usageRowsFromOtlp(body(1, [['weird', 'm', 5, T]]), state).length, 0);
});

test('payload hook hanya menyimpan bidang yang diizinkan', () => {
  const s = sanitizeHook({
    hook_event_name: 'UserPromptSubmit',
    session_id: 'abc',
    cwd: 'C:\\Kerja\\klien-a\\',
    prompt: 'rahasia: sk-123 dan data pelanggan',
    transcript_path: '/x/y.jsonl',
  });
  assert.deepEqual(s, { event: 'UserPromptSubmit', session_id: 'abc', project_name: 'klien-a', rate_limited: false });
  assert.equal(JSON.stringify(s).includes('rahasia'), false);
});

test('StopFailure rate_limit terdeteksi', () => {
  const s = sanitizeHook({ hook_event_name: 'StopFailure', session_id: 's', cwd: '/w/p', error: 'rate_limit' });
  assert.equal(s.rate_limited, true);
  assert.equal(s.project_name, 'p');
});

test('nama proyek dibersihkan dari karakter kontrol', () => {
  assert.equal(projectNameFromCwd('/a/b\u0007c'), 'bc');
  assert.equal(projectNameFromCwd(''), null);
});

test('rem hanya menahan proyek prioritas rendah saat aktif', () => {
  const status = { braked: true, lowPriority: ['eksperimen'], percent: 92, quota: 'Kuota 5 jam' };
  assert.equal(decideBrake(status, 'eksperimen').block, true);
  assert.equal(decideBrake(status, 'klien-a').block, false);
  assert.equal(decideBrake({ braked: false, lowPriority: ['eksperimen'] }, 'eksperimen').block, false);
  assert.equal(decideBrake(status, null).block, false);
});

test('antrean membuang item terlama saat penuh dan bisa dikembalikan', () => {
  const box = new Outbox(3);
  box.push('usage', [{ n: 1 }, { n: 2 }]);
  box.push('incidents', [{ n: 3 }, { n: 4 }]);
  assert.equal(box.size(), 3);
  assert.equal(box.dropped, 1);
  const batch = box.take(10);
  box.restore(batch);
  assert.equal(box.size(), 3);
});

test('bacaan status line: rate_limits diubah menjadi bacaan 5 jam dan mingguan', () => {
  const now = Date.parse('2026-12-22T10:00:00Z');
  const rows = readingsFromStatusline(
    { rate_limits: { five_hour: { used_percentage: 78.4, resets_at: 1798000000 }, seven_day: { used_percentage: 42, resets_at: 1798500000 } } },
    now,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].quota_type, '5h');
  assert.equal(rows[0].percent, 78.4);
  assert.equal(rows[0].reset_at, new Date(1798000000 * 1000).toISOString());
  assert.equal(rows[1].quota_type, 'weekly');
});

test('bacaan status line: tanpa rate_limits atau nilai tidak valid diabaikan', () => {
  assert.deepEqual(readingsFromStatusline({}), []);
  assert.deepEqual(readingsFromStatusline({ rate_limits: { five_hour: { used_percentage: 130, resets_at: 1798000000 } } }), []);
  assert.deepEqual(readingsFromStatusline({ rate_limits: { seven_day: { used_percentage: 10 } } }), []);
});
