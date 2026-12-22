import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Cek koneksi ke Supabase. Dipakai untuk memastikan deploy Vercel tersambung ke database.
export async function GET() {
  try {
    const sb = createAdminClient();
    const { error, status } = await sb.from('tam_settings').select('user_id', { count: 'exact', head: true });
    if (error) {
      // Tidak ada nilai rahasia di respons. Hanya kode dan status untuk diagnosis.
      return Response.json(
        {
          ok: false,
          db: 'error',
          status,
          code: error.code ?? null,
          message: error.message || null,
          hint: status === 401 || status === 403 ? 'Periksa SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY).' : null,
        },
        { status: 503 },
      );
    }
    return Response.json({ ok: true, db: 'ok', time: new Date().toISOString() });
  } catch (e) {
    return Response.json({ ok: false, db: 'misconfigured', message: (e as Error).message }, { status: 503 });
  }
}
