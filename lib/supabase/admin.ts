import { createClient } from '@supabase/supabase-js';
import { supabaseSecretKey, supabaseUrl } from '@/lib/env';

// Klien dengan secret key (melewati RLS). HANYA untuk kode server: ingest, cron, dan health check.
// Jangan pernah diimpor dari komponen client atau diberi prefiks NEXT_PUBLIC_.
export function createAdminClient() {
  return createClient(supabaseUrl(), supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
