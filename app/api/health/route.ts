import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Cek koneksi ke Supabase. Dipakai untuk memastikan deploy Vercel tersambung ke database.
export async function GET() {
  try {
    const sb = createAdminClient();
    const { error } = await sb.from('tam_settings').select('user_id', { count: 'exact', head: true });
    if (error) return Response.json({ ok: false, db: 'error', message: error.message }, { status: 503 });
    return Response.json({ ok: true, db: 'ok', time: new Date().toISOString() });
  } catch (e) {
    return Response.json({ ok: false, db: 'misconfigured', message: (e as Error).message }, { status: 503 });
  }
}
