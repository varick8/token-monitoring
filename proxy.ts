import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

// Next.js 16: berkas ini bernama proxy.ts (sebelumnya middleware.ts).
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

// Rute /api melakukan autentikasinya sendiri (token ingest, secret cron, atau sesi pengguna).
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|api/).*)'],
};
