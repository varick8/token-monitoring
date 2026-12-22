import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { Wordmark, LogoMark } from '@/components/logo';
import { IconInsight, IconBell, IconHistory } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (user) redirect('/dashboard');

  const features = [
    { Icon: IconHistory, title: 'Pantau sisa kuota', text: 'Kuota 5 jam dan mingguan dalam satu layar, dengan waktu reset dalam WIB.' },
    { Icon: IconBell, title: 'Peringatan dini', text: 'Notifikasi sebelum kuota mencapai ambang, dan saat prediksi habis sebelum reset.' },
    { Icon: IconInsight, title: 'Insight pemakaian', text: 'Lihat pemakaian per proyek, model, dan jam untuk 30 hari terakhir.' },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 via-white to-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Wordmark />
        <Link href="/login" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          Masuk
        </Link>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-16 pt-10 md:grid-cols-2 md:pt-16">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 md:text-5xl">Token AI Monitor</h1>
          <p className="mt-3 text-2xl font-semibold text-slate-800">
            Smart monitoring. <span className="text-blue-600">Zero disruption.</span>
          </p>
          <p className="mt-4 max-w-md text-slate-600">
            Dapatkan peringatan lebih awal, pahami tren pemakaian, dan jaga kuota AI Anda untuk pekerjaan yang paling penting.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login" className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">
              Mulai memantau
            </Link>
            <a href="#fitur" className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Pelajari lebih lanjut
            </a>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-md rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">Penggunaan 5 jam</span>
            <LogoMark className="h-8 w-8" />
          </div>
          <p className="mt-4 text-4xl font-bold text-blue-700">78%</p>
          <p className="text-xs text-slate-500">Sekitar 4 jam sebelum reset</p>
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-[78%] bg-blue-600" />
          </div>
          <div className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            Penggunaan sudah di atas 70%. Pertimbangkan pekerjaan yang tidak mendesak.
          </div>
        </div>
      </main>

      <section id="fitur" className="mx-auto max-w-6xl scroll-mt-6 px-6 pb-20">
        <div className="grid gap-4 md:grid-cols-3">
          {features.map(({ Icon, title, text }) => (
            <div key={title} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Icon />
              </span>
              <h2 className="mt-4 font-semibold text-slate-900">{title}</h2>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
