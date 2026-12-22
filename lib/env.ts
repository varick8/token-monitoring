// Membaca konfigurasi Supabase dari nama standar aplikasi atau dari nama yang dibuat integrasi Supabase di Vercel.
// Nama standar didahulukan. Secret key tidak pernah dipakai di klien.
export function supabaseUrl(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  if (!v) throw new Error('NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_URL belum diatur.');
  return v;
}

export function supabasePublishableKey(): string {
  const v =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY;
  if (!v) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY atau SUPABASE_PUBLISHABLE_KEY belum diatur.');
  return v;
}

export function supabaseSecretKey(): string {
  const v = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!v) throw new Error('SUPABASE_SECRET_KEY atau SUPABASE_SERVICE_ROLE_KEY belum diatur.');
  return v;
}
