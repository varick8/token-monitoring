import { createAdminClient } from '@/lib/supabase/admin';
import { RETENTION_DAYS } from '@/lib/quota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Dipanggil harian oleh Vercel Cron. Vercel mengirim Authorization: Bearer <CRON_SECRET>.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 3600_000).toISOString();
  const sb = createAdminClient();

  const usage = await sb.from('tam_usage_event').delete({ count: 'exact' }).lt('occurred_at', cutoff);
  if (usage.error) return Response.json({ error: usage.error.message }, { status: 500 });
  const readings = await sb.from('tam_quota_reading').delete({ count: 'exact' }).lt('recorded_at', cutoff);
  if (readings.error) return Response.json({ error: readings.error.message }, { status: 500 });

  return Response.json({
    ok: true,
    cutoff,
    deleted: { usage: usage.count ?? 0, readings: readings.count ?? 0 },
  });
}
