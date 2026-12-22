import { signIn } from './actions';
import { LogoMark } from '@/components/logo';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { err } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-slate-200 md:grid-cols-2">
        <div className="hidden flex-col justify-between bg-gradient-to-br from-blue-100 via-indigo-100 to-blue-200 p-10 md:flex">
          <div>
            <p className="text-sm font-medium text-blue-800">Never run out of tokens again</p>
            <h2 className="mt-3 text-3xl font-bold text-slate-900">Smart monitoring. Zero disruption.</h2>
            <p className="mt-3 text-sm text-slate-600">
              Lihat sisa kuota 5 jam dan mingguan, perkiraan jam habis, dan peringatan sebelum kerja terhenti.
            </p>
          </div>
          <div className="rounded-2xl bg-white/70 p-4 text-sm shadow-sm">
            <p className="font-medium text-slate-800">Token usage</p>
            <p className="text-2xl font-bold text-blue-700">Pantau sisa kuota</p>
            <p className="text-xs text-slate-500">dari desktop dan mobile</p>
          </div>
        </div>

        <div className="p-8 md:p-10">
          <div className="flex flex-col items-center text-center">
            <LogoMark className="h-14 w-14" />
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Token AI Monitor</h1>
            <p className="mt-1 text-sm text-slate-500">Never run out of tokens again</p>
          </div>
          <form action={signIn} className="mt-8 space-y-4">
            <label className="block">
              <span className="sr-only">Email</span>
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="Email Address"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-600"
              />
            </label>
            <label className="block">
              <span className="sr-only">Kata sandi</span>
              <input
                name="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Password"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-600"
              />
            </label>
            {err ? <p className="text-sm text-red-600">{err}</p> : null}
            <button className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700">
              Masuk
            </button>
          </form>
          <p className="mt-8 text-center text-xs text-slate-400">Akun dibuat oleh admin. Pendaftaran publik dimatikan.</p>
        </div>
      </div>
    </main>
  );
}
