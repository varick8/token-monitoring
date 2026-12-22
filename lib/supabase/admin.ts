import { createClient } from '@supabase/supabase-js';

// Klien dengan secret key (melewati RLS). HANYA untuk kode server: ingest, cron, dan health check.
// Jangan pernah diimpor dari komponen client atau diberi prefiks NEXT_PUBLIC_.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY harus diisi.');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
