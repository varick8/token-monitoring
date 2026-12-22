import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Nav } from '@/components/nav';
import { signOut } from '@/app/login/actions';
import { IconLogout } from '@/components/icons';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect('/login');

  const email = user.email ?? '';
  const initials = (email.split('@')[0] || 'TM').slice(0, 2).toUpperCase();

  const footer = (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <div className="flex items-center gap-3 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
          {initials}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{email}</span>
      </div>
      <form action={signOut}>
        <button className="mt-3 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-100">
          <IconLogout />
          Keluar
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <Nav footer={<div className="hidden md:block">{footer}</div>} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-4 md:p-8 md:pb-8">{children}</main>
    </div>
  );
}
