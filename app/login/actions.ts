'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function signIn(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const sb = await createClient();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?err=${encodeURIComponent('Email atau kata sandi salah.')}`);
  redirect('/dashboard');
}

export async function signOut() {
  const sb = await createClient();
  await sb.auth.signOut();
  redirect('/login');
}
