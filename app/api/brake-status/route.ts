import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { QUOTA_LABEL, QUOTA_TYPES, forecast, type Reading, type QuotaType } from '@/lib/quota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Dipanggil pengumpul lokal tiap menit. Mengembalikan apakah rem aktif (F7) dan daftar proyek prioritas rendah.
// Rem aktif jika rem diaktifkan dan salah satu kuota sudah mencapai 90% (estimasi).
function authorized(req: Request): boolean {
  const expected = process.env.INGEST_TOKEN;
  if (!expected) return false;
  const header = req.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const userId = process.env.INGEST_USER_ID;
  if (!userId) return Response.json({ error: 'INGEST_USER_ID belum diatur' }, { status: 500 });

  const sb = createAdminClient();
  const now = new Date();
  const since = new Date(now.getTime() - 60 * 24 * 3600_000).toISOString();

  const [settingsRes, projectsRes, readingsRes] = await Promise.all([
    sb.from('tam_settings').select('critical_threshold,brake_enabled').eq('user_id', userId).maybeSingle(),
    sb.from('tam_project').select('name,priority').eq('user_id', userId),
    sb
      .from('tam_quota_reading')
      .select('quota_type,percent,reset_at,recorded_at')
      .eq('user_id', userId)
      .gte('recorded_at', since)
      .order('recorded_at', { ascending: true })
      .limit(5000),
  ]);
  if (settingsRes.error || projectsRes.error || readingsRes.error) {
    return Response.json({ error: 'gagal membaca database' }, { status: 500 });
  }

  const readings: Reading[] = (readingsRes.data ?? []).map((r) => ({
    quotaType: r.quota_type as QuotaType,
    percent: Number(r.percent),
    resetAt: new Date(r.reset_at),
    recordedAt: new Date(r.recorded_at),
  }));
  const forecasts = QUOTA_TYPES.map((q) => forecast(readings, q, now));
  const hot = forecasts.find((f) => f.estimatedPercent !== null && f.estimatedPercent >= 90);

  const braked = Boolean(settingsRes.data?.brake_enabled) && Boolean(hot);
  const lowPriority = (projectsRes.data ?? []).filter((p) => p.priority === 'rendah').map((p) => p.name as string);

  return Response.json({
    braked,
    lowPriority,
    quota: hot ? QUOTA_LABEL[hot.quotaType] : null,
    percent: hot ? Math.round(hot.estimatedPercent ?? 0) : null,
  });
}
