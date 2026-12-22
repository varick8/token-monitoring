import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseProjectName } from '@/lib/quota';

// Endpoint untuk pengumpul lokal (hook dan telemetri Claude Code). Hanya menerima jumlah token dan kejadian.
// Tidak ada kolom isi prompt, jawaban, atau token login yang diproses.
export const runtime = 'nodejs';

const MAX_ITEMS = 500;

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function authorized(req: Request): boolean {
  const expected = process.env.INGEST_TOKEN;
  if (!expected) return false;
  const header = req.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const isCount = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isIso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const optStr = (v: unknown, max: number) => (v === undefined || v === null ? null : typeof v === 'string' && v.length <= max ? v : undefined);

export async function POST(req: Request) {
  if (!authorized(req)) return json({ error: 'unauthorized' }, 401);
  const userId = process.env.INGEST_USER_ID;
  if (!userId) return json({ error: 'INGEST_USER_ID belum diatur' }, 500);

  let body: { usage?: unknown; incidents?: unknown; readings?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ error: 'JSON tidak valid' }, 400);
  }
  const usageIn = Array.isArray(body.usage) ? body.usage : [];
  const incidentsIn = Array.isArray(body.incidents) ? body.incidents : [];
  const readingsIn = Array.isArray(body.readings) ? body.readings : [];
  if (usageIn.length > MAX_ITEMS || incidentsIn.length > MAX_ITEMS || readingsIn.length > MAX_ITEMS) {
    return json({ error: `Maksimal ${MAX_ITEMS} item per jenis` }, 413);
  }

  // Validasi semua item dulu. Satu item salah membatalkan seluruh kiriman.
  const names = new Set<string>();
  const usageRows: Record<string, unknown>[] = [];
  for (const [i, raw] of usageIn.entries()) {
    const u = raw as Record<string, unknown>;
    const sessionId = optStr(u.session_id, 100);
    const model = u.model === undefined ? 'unknown' : optStr(u.model, 100);
    const occurred = u.occurred_at === undefined ? new Date().toISOString() : isIso(u.occurred_at) ? (u.occurred_at as string) : undefined;
    const counts = ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_write_tokens'].map((k) =>
      u[k] === undefined ? 0 : u[k],
    );
    if (sessionId === undefined || model === undefined || model === null || occurred === undefined || !counts.every(isCount)) {
      return json({ error: `usage[${i}] tidak valid` }, 400);
    }
    let projectName: string | null = null;
    if (u.project_name !== undefined && u.project_name !== null) {
      const p = parseProjectName(u.project_name);
      if (!p.ok) return json({ error: `usage[${i}]: ${p.error}` }, 400);
      projectName = p.value;
      names.add(projectName);
    }
    usageRows.push({
      session_id: sessionId,
      model,
      occurred_at: occurred,
      input_tokens: counts[0],
      output_tokens: counts[1],
      cache_read_tokens: counts[2],
      cache_write_tokens: counts[3],
      _project_name: projectName,
    });
  }

  const incidentRows: Record<string, unknown>[] = [];
  for (const [i, raw] of incidentsIn.entries()) {
    const c = raw as Record<string, unknown>;
    if ((c.quota_type !== null && c.quota_type !== undefined && c.quota_type !== '5h' && c.quota_type !== 'weekly') || !isIso(c.exhausted_at)) {
      return json({ error: `incidents[${i}] tidak valid` }, 400);
    }
    if (c.reset_at !== undefined && c.reset_at !== null && !isIso(c.reset_at)) {
      return json({ error: `incidents[${i}].reset_at tidak valid` }, 400);
    }
    let projectName: string | null = null;
    if (c.project_name !== undefined && c.project_name !== null) {
      const p = parseProjectName(c.project_name);
      if (!p.ok) return json({ error: `incidents[${i}]: ${p.error}` }, 400);
      projectName = p.value;
      names.add(projectName);
    }
    incidentRows.push({
      quota_type: c.quota_type ?? null, // null: dari hook, kuota belum ditentukan
      exhausted_at: c.exhausted_at,
      reset_at: c.reset_at ?? null,
      source: 'hook',
      _project_name: projectName,
    });
  }

  // Bacaan kuota dari status line Claude Code (pelanggan Pro/Max). Tidak ada proyek yang ikut.
  const readingRows: Record<string, unknown>[] = [];
  for (const [i, raw] of readingsIn.entries()) {
    const r = raw as Record<string, unknown>;
    if ((r.quota_type !== '5h' && r.quota_type !== 'weekly') || typeof r.percent !== 'number' || !(r.percent >= 0 && r.percent <= 100) || !isIso(r.reset_at)) {
      return json({ error: `readings[${i}] tidak valid` }, 400);
    }
    readingRows.push({
      user_id: userId,
      quota_type: r.quota_type,
      percent: r.percent,
      reset_at: r.reset_at,
      recorded_at: isIso(r.recorded_at) ? r.recorded_at : new Date().toISOString(),
      source: 'hook',
    });
  }

  const sb = createAdminClient();

  // Petakan nama proyek ke id, buat proyek yang belum ada.
  const projectIds = new Map<string, string>();
  if (names.size > 0) {
    const list = [...names];
    const { data: existing, error } = await sb.from('tam_project').select('id,name').eq('user_id', userId).in('name', list);
    if (error) return json({ error: error.message }, 500);
    for (const p of existing ?? []) projectIds.set(p.name, p.id);
    const missing = list.filter((n) => !projectIds.has(n));
    if (missing.length > 0) {
      const { data: created, error: insErr } = await sb
        .from('tam_project')
        .insert(missing.map((name) => ({ user_id: userId, name })))
        .select('id,name');
      if (insErr) return json({ error: insErr.message }, 500);
      for (const p of created ?? []) projectIds.set(p.name, p.id);
    }
  }

  const finalize = (rows: Record<string, unknown>[]) =>
    rows.map(({ _project_name, ...rest }) => ({
      ...rest,
      user_id: userId,
      project_id: _project_name ? (projectIds.get(_project_name as string) ?? null) : null,
    }));

  if (usageRows.length > 0) {
    const { error } = await sb.from('tam_usage_event').insert(finalize(usageRows));
    if (error) return json({ error: error.message }, 500);
  }
  if (incidentRows.length > 0) {
    const { error } = await sb.from('tam_incident').insert(finalize(incidentRows));
    if (error) return json({ error: error.message }, 500);
  }

  if (readingRows.length > 0) {
    const { error } = await sb.from('tam_quota_reading').insert(readingRows);
    if (error) return json({ error: error.message }, 500);
  }

  return json({ ok: true, usage: usageRows.length, incidents: incidentRows.length, readings: readingRows.length });
}
