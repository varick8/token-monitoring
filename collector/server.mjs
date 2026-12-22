// Pengumpul lokal Token AI Monitor. Hanya mendengar di 127.0.0.1.
// - POST /v1/metrics : penerima OTLP/JSON untuk claude_code.token.usage
// - POST /hook       : dipanggil hook Claude Code (SessionStart, UserPromptSubmit, StopFailure)
// - GET  /health     : status singkat
// Data dikirim berkala ke /api/ingest di Vercel. Jika gagal, data ditahan di memori dan dicoba lagi.
import http from 'node:http';
import { loadConfig } from './config.mjs';
import { usageRowsFromOtlp, sanitizeHook, decideBrake, readingsFromStatusline, Outbox } from './logic.mjs';

const cfg = loadConfig();
const state = { cumulative: new Map(), sessionProject: new Map(), lastReading: new Map() };
const READING_MIN_GAP_MS = 5 * 60_000; // bacaan yang sama tidak dikirim ulang sebelum ini
const outbox = new Outbox();
const BRAKE_MAX_AGE_MS = 10 * 60_000; // status rem lebih tua dari ini dianggap tidak aktif (fail open)
let brake = { braked: false, lowPriority: [] };
let brakeFetchedAt = 0;
let lastFlush = null;
let lastError = null;

function send(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function readBody(req, max = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const hostOk = (req) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '');
const authOk = (req) => req.headers.authorization === `Bearer ${cfg.localToken}`;

const server = http.createServer(async (req, res) => {
  try {
    if (!hostOk(req)) return send(res, 403, { error: 'host tidak diizinkan' });
    const url = new URL(req.url, 'http://127.0.0.1');

    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, {
        ok: true,
        queued: outbox.size(),
        dropped: outbox.dropped,
        lastFlush,
        lastError,
        brakeFetchedAt: brakeFetchedAt ? new Date(brakeFetchedAt).toISOString() : null,
      });
    }

    if (!authOk(req)) return send(res, 401, { error: 'unauthorized' });

    if (req.method === 'POST' && url.pathname === '/v1/metrics') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        // Protobuf tidak didukung. Atur OTEL_EXPORTER_OTLP_PROTOCOL=http/json.
        return send(res, 400, { error: 'hanya OTLP/JSON' });
      }
      const rows = usageRowsFromOtlp(body, state);
      outbox.push('usage', rows);
      return send(res, 200, {});
    }

    if (req.method === 'POST' && url.pathname === '/statusline') {
      let payload;
      try {
        payload = JSON.parse(await readBody(req, 64 * 1024));
      } catch {
        return send(res, 400, { error: 'json' });
      }
      const now = Date.now();
      const fresh = readingsFromStatusline(payload, now).filter((r) => {
        const last = state.lastReading.get(r.quota_type);
        const changed = !last || last.percent !== r.percent || last.reset_at !== r.reset_at;
        const due = !last || now - last.t >= READING_MIN_GAP_MS;
        if (!changed && !due) return false;
        state.lastReading.set(r.quota_type, { percent: r.percent, reset_at: r.reset_at, t: now });
        return true;
      });
      if (fresh.length > 0) outbox.push('readings', fresh);
      return send(res, 200, { accepted: fresh.length });
    }

    if (req.method === 'POST' && url.pathname === '/hook') {
      let payload;
      try {
        payload = JSON.parse(await readBody(req, 64 * 1024));
      } catch {
        return send(res, 400, { error: 'json' });
      }
      const s = sanitizeHook(payload);
      if (s.session_id && s.project_name) {
        if (state.sessionProject.size > 1000) state.sessionProject.clear();
        state.sessionProject.set(s.session_id, s.project_name);
      }
      if (s.event === 'StopFailure' && s.rate_limited) {
        outbox.push('incidents', [
          { quota_type: null, exhausted_at: new Date().toISOString(), reset_at: null, project_name: s.project_name, source: 'hook' },
        ]);
      }
      const current = Date.now() - brakeFetchedAt > BRAKE_MAX_AGE_MS ? { braked: false, lowPriority: [] } : brake;
      const decision = s.event === 'UserPromptSubmit' ? decideBrake(current, s.project_name) : { block: false };
      return send(res, 200, decision);
    }

    return send(res, 404, { error: 'tidak ditemukan' });
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
});

async function flush() {
  while (outbox.size() > 0) {
    const batch = outbox.take(500);
    try {
      const r = await fetch(`${cfg.appUrl}/api/ingest`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.ingestToken}` },
        body: JSON.stringify({ usage: batch.usage, incidents: batch.incidents, readings: batch.readings }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) throw new Error(`ingest HTTP ${r.status}`);
      lastFlush = new Date().toISOString();
      lastError = null;
    } catch (e) {
      outbox.restore(batch);
      lastError = e.message;
      break;
    }
  }
}

async function refreshBrake() {
  try {
    const r = await fetch(`${cfg.appUrl}/api/brake-status`, {
      headers: { authorization: `Bearer ${cfg.ingestToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`brake-status HTTP ${r.status}`);
    brake = await r.json();
    brakeFetchedAt = Date.now();
  } catch (e) {
    lastError = `rem: ${e.message}`;
  }
}

server.listen(cfg.port, '127.0.0.1', () => {
  console.log(`Pengumpul lokal jalan di http://127.0.0.1:${cfg.port}`);
});
refreshBrake();
setInterval(flush, cfg.flushSeconds * 1000);
setInterval(refreshBrake, 60_000);
