// Uji integrasi: menjalankan pengumpul sungguhan, lalu penerima tiruan untuk /api/ingest dan /api/brake-status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_PORT = 19431;
const COLLECTOR_PORT = 19432;
const LOCAL = 'local-test-token';
const INGEST = 'ingest-test-token';

const received = { ingest: [] };

const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const ok = req.headers.authorization === `Bearer ${INGEST}`;
    if (!ok) {
      res.writeHead(401).end();
      return;
    }
    if (req.url === '/api/brake-status') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ braked: true, lowPriority: ['eksperimen'], quota: 'Kuota 5 jam', percent: 92 }));
      return;
    }
    if (req.url === '/api/ingest') {
      received.ingest.push(JSON.parse(body));
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      return;
    }
    res.writeHead(404).end();
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-collector-'));
const cfgFile = path.join(dir, 'config.json');
fs.writeFileSync(
  cfgFile,
  JSON.stringify({ appUrl: `http://127.0.0.1:${APP_PORT}`, ingestToken: INGEST, localToken: LOCAL, port: COLLECTOR_PORT, flushSeconds: 1 }),
);
const env = { ...process.env, TM_CONFIG: cfgFile };

async function post(p, body, token = LOCAL) {
  const r = await fetch(`http://127.0.0.1:${COLLECTOR_PORT}${p}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let collector;
test.before(async () => {
  await new Promise((r) => fake.listen(APP_PORT, '127.0.0.1', r));
  collector = spawn(process.execPath, [path.join(here, 'server.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${COLLECTOR_PORT}/health`);
      if (r.ok) break;
    } catch {}
    await sleep(100);
  }
});

test.after(() => {
  collector?.kill();
  fake.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('penerima OTLP menolak token salah dan menerima token benar', async () => {
  const bad = await post('/v1/metrics', { resourceMetrics: [] }, 'salah');
  assert.equal(bad.status, 401);
  const good = await post('/v1/metrics', { resourceMetrics: [] });
  assert.equal(good.status, 200);
});

test('hook: SessionStart memetakan sesi ke proyek, lalu usage ikut ter-ingest', async () => {
  await post('/hook', { hook_event_name: 'SessionStart', session_id: 'sess-1', cwd: 'C:\\Kerja\\klien-a' });
  await post('/v1/metrics', {
    resourceMetrics: [
      {
        scopeMetrics: [
          {
            metrics: [
              {
                name: 'claude_code.token.usage',
                sum: {
                  aggregationTemporality: 1,
                  dataPoints: [
                    {
                      asInt: '120',
                      timeUnixNano: '1798000000000000000',
                      attributes: [
                        { key: 'type', value: { stringValue: 'input' } },
                        { key: 'model', value: { stringValue: 'claude-x' } },
                        { key: 'session.id', value: { stringValue: 'sess-1' } },
                      ],
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  });
  await sleep(1500);
  const usage = received.ingest.flatMap((b) => b.usage);
  const row = usage.find((u) => u.session_id === 'sess-1');
  assert.ok(row, 'baris usage harus terkirim');
  assert.equal(row.input_tokens, 120);
  assert.equal(row.project_name, 'klien-a');
});

test('hook: rem menahan proyek prioritas rendah dengan exit 2 lewat stdin', async () => {
  const hook = path.join(here, 'hook.mjs');
  const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's2', cwd: '/w/eksperimen', prompt: 'rahasia' });
  // Tunggu status rem pertama diambil.
  await sleep(300);
  const r = spawnSync(process.execPath, [hook], { input: payload, env, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Rem otomatis aktif/);
  const allowed = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's3', cwd: '/w/klien-a' }),
    env,
    encoding: 'utf8',
  });
  assert.equal(allowed.status, 0);
});

test('hook: StopFailure rate_limit tercatat sebagai kejadian tanpa jenis kuota', async () => {
  await post('/hook', { hook_event_name: 'StopFailure', session_id: 'sess-1', cwd: 'C:\\Kerja\\klien-a', error: 'rate_limit' });
  await sleep(1500);
  const incidents = received.ingest.flatMap((b) => b.incidents);
  const inc = incidents.find((i) => i.project_name === 'klien-a');
  assert.ok(inc, 'kejadian harus terkirim');
  assert.equal(inc.quota_type, null);
  assert.equal(inc.source, 'hook');
});

test('hook: pengumpul mati tidak menahan prompt (exit 0)', () => {
  const r = spawnSync(process.execPath, [path.join(here, 'hook.mjs')], {
    input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's9', cwd: '/x' }),
    env: { ...env, TM_CONFIG: path.join(dir, 'tidak-ada.json') },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
});
