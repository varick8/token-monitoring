import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Nav } from '@/components/nav';
import { signOut } from '@/app/login/actions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect('/login');

  const logout = (
    <form action={signOut}>
      <button className="mt-2 w-full rounded-lg px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-100 md:mt-4">
        Keluar
      </button>
    </form>
  );

  return (
    <div className="min-h-screen md:flex">
      <Nav footer={logout} />
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-24 md:p-8 md:pb-8">{children}</main>
    </div>
  );
}
