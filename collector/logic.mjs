// Logika murni pengumpul lokal: membaca OTLP/JSON, membersihkan payload hook, dan keputusan rem.
// Tidak ada I/O di sini supaya mudah diuji.

// Tipe token dari atribut claude_code.token.usage -> kolom tam_usage_event.
const TOKEN_FIELD = {
  input: 'input_tokens',
  output: 'output_tokens',
  cacheRead: 'cache_read_tokens',
  cacheCreation: 'cache_write_tokens',
};

const TEMPORALITY_CUMULATIVE = 2;

function attrMap(attributes = []) {
  const out = {};
  for (const a of attributes) {
    const v = a.value ?? {};
    out[a.key] = v.stringValue ?? v.intValue ?? v.doubleValue ?? v.boolValue;
  }
  return out;
}

function nanoToIso(nano) {
  if (nano === undefined || nano === null) return new Date().toISOString();
  return new Date(Number(BigInt(nano) / 1_000_000n)).toISOString();
}

/**
 * Mengubah body OTLP/JSON (metrik) menjadi baris pemakaian token.
 * state.cumulative: Map seri -> nilai terakhir, untuk temporalitas kumulatif.
 * state.sessionProject: Map session_id -> nama proyek (dari hook).
 */
export function usageRowsFromOtlp(body, state) {
  const rows = [];
  for (const rm of body?.resourceMetrics ?? []) {
    for (const sm of rm.scopeMetrics ?? []) {
      for (const metric of sm.metrics ?? []) {
        if (metric.name !== 'claude_code.token.usage') continue;
        const sum = metric.sum ?? metric.gauge ?? {};
        const cumulative = sum.aggregationTemporality === TEMPORALITY_CUMULATIVE;
        for (const dp of sum.dataPoints ?? []) {
          const a = attrMap(dp.attributes);
          const field = TOKEN_FIELD[a.type];
          if (!field) continue;
          const sessionId = a['session.id'] ?? null;
          const model = a.model ?? 'unknown';
          const value = Number(dp.asInt ?? dp.asDouble ?? 0);
          if (!Number.isFinite(value)) continue;

          let delta = value;
          if (cumulative) {
            const key = `${sessionId}|${model}|${a.type}`;
            const prev = state.cumulative.get(key);
            state.cumulative.set(key, value);
            // Nilai turun berarti hitungan ulang (sesi baru). Pakai nilai baru sebagai selisih.
            delta = prev === undefined || value < prev ? value : value - prev;
          }
          if (delta <= 0) continue;

          rows.push({
            session_id: sessionId,
            model: String(model).slice(0, 100),
            occurred_at: nanoToIso(dp.timeUnixNano),
            project_name: sessionId ? (state.sessionProject.get(sessionId) ?? null) : null,
            input_tokens: 0,
            output_tokens: 0,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
            [field]: Math.round(delta),
          });
        }
      }
    }
  }
  return rows;
}

/** Nama proyek = nama folder terakhir dari cwd. Isi cwd lainnya tidak disimpan. */
export function projectNameFromCwd(cwd) {
  if (typeof cwd !== 'string' || cwd.trim() === '') return null;
  // Pisah dengan / dan \ supaya path Windows juga benar saat diuji di OS lain.
  const base = cwd.split(/[\\/]+/).filter(Boolean).at(-1) ?? '';
  const clean = base.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 100);
  return clean || null;
}

/**
 * Hanya bidang yang dibutuhkan yang diambil dari payload hook.
 * Prompt, jawaban, dan isi tool tidak pernah ikut.
 */
export function sanitizeHook(payload) {
  const p = payload ?? {};
  return {
    event: typeof p.hook_event_name === 'string' ? p.hook_event_name : '',
    session_id: typeof p.session_id === 'string' ? p.session_id.slice(0, 100) : null,
    project_name: projectNameFromCwd(p.cwd),
    rate_limited: JSON.stringify(p).includes('rate_limit'),
  };
}

/** Keputusan rem untuk satu prompt. Hanya proyek prioritas rendah yang ditahan saat rem aktif. */
export function decideBrake(status, projectName) {
  if (!status?.braked || !projectName) return { block: false };
  if (!(status.lowPriority ?? []).includes(projectName)) return { block: false };
  return {
    block: true,
    message:
      `Rem otomatis aktif: kuota sudah mencapai ${status.percent ?? 90}% (${status.quota ?? 'kuota'}). ` +
      `Proyek "${projectName}" berprioritas rendah sehingga prompt ditahan. ` +
      'Proyek lain tetap berjalan. Untuk mematikan rem, ubah pengaturan di Token AI Monitor.',
  };
}

/** Antrean dengan batas ukuran. Item terlama dibuang jika penuh. */
const KINDS = ['usage', 'incidents', 'readings'];

/** Bacaan kuota dari JSON status line Claude Code. Hanya ada untuk pelanggan Pro/Max dan setelah respons pertama. */
export function readingsFromStatusline(payload, now = Date.now()) {
  const rl = payload?.rate_limits;
  if (!rl || typeof rl !== 'object') return [];
  const out = [];
  for (const [key, quotaType] of [['five_hour', '5h'], ['seven_day', 'weekly']]) {
    const w = rl[key];
    if (!w || typeof w !== 'object') continue;
    const percent = Number(w.used_percentage);
    const resetsAt = Number(w.resets_at);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) continue;
    if (!Number.isFinite(resetsAt) || resetsAt <= 0) continue;
    out.push({
      quota_type: quotaType,
      percent: Math.round(percent * 100) / 100,
      reset_at: new Date(resetsAt * 1000).toISOString(),
      recorded_at: new Date(now).toISOString(),
    });
  }
  return out;
}

export class Outbox {
  constructor(max = 20000) {
    this.max = max;
    this.q = Object.fromEntries(KINDS.map((k) => [k, []]));
    this.dropped = 0;
  }
  size() {
    return KINDS.reduce((n, k) => n + this.q[k].length, 0);
  }
  push(kind, rows) {
    this.q[kind].push(...rows);
    this.trim();
  }
  /** Buang item terlama dari jenis yang paling banyak antrean-nya. */
  trim() {
    while (this.size() > this.max) {
      const biggest = KINDS.reduce((a, b) => (this.q[b].length > this.q[a].length ? b : a));
      this.q[biggest].shift();
      this.dropped += 1;
    }
  }
  /** Ambil paling banyak `limit` item per jenis untuk satu kiriman. */
  take(limit = 500) {
    return Object.fromEntries(KINDS.map((k) => [k, this.q[k].splice(0, limit)]));
  }
  restore(batch) {
    for (const k of KINDS) this.q[k].unshift(...(batch[k] ?? []));
    this.trim();
  }
  get usage() {
    return this.q.usage;
  }
  get incidents() {
    return this.q.incidents;
  }
}
