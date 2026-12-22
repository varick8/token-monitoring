import { createClient } from '@/lib/supabase/server';
import { loadProjects, loadSettings } from '@/lib/data';
import { Flash } from '@/components/flash';
import {
  updateThresholds,
  setBrake,
  addProject,
  setProjectPriority,
  deleteProject,
  deleteAllData,
} from './actions';

export const dynamic = 'force-dynamic';

const input = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600';
const card = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200';
const btn = 'rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700';

const tabs = [
  { id: 'umum', label: 'Umum' },
  { id: 'peringatan', label: 'Peringatan' },
  { id: 'ambang', label: 'Ambang' },
  { id: 'notifikasi', label: 'Notifikasi' },
];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { ok, err } = await searchParams;
  const sb = await createClient();
  const [settings, projects, userRes] = await Promise.all([
    loadSettings(sb),
    loadProjects(sb),
    sb.auth.getUser(),
  ]);
  const email = userRes.data.user?.email ?? '';
  const initials = (email.split('@')[0] || 'TM').slice(0, 2).toUpperCase();

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Pengaturan</h1>
        <p className="text-sm text-slate-500">Ambang, prioritas proyek, rem otomatis, dan kontrol data.</p>
      </header>

      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200 text-sm">
        {tabs.map((t) => (
          <a
            key={t.id}
            href={`#${t.id}`}
            className="whitespace-nowrap border-b-2 border-transparent px-3 pb-2 text-slate-500 hover:text-blue-700 focus:border-blue-600 focus:text-blue-700 focus:outline-none"
          >
            {t.label}
          </a>
        ))}
      </nav>

      <Flash ok={ok} err={err} />

      <section id="umum" className={`${card} scroll-mt-6`}>
        <h2 className="font-semibold">Profil</h2>
        <div className="mt-4 flex items-center gap-4">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-100 text-lg font-semibold text-blue-700">
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{email}</p>
            <p className="text-xs text-slate-500">Akun dibuat oleh admin</p>
          </div>
        </div>

        <h3 className="mt-6 font-semibold">Proyek dan prioritas (F4)</h3>
        {projects.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada proyek.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {projects.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="break-all">{p.name}</span>
                <div className="flex items-center gap-2">
                  <form action={setProjectPriority} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <select name="priority" defaultValue={p.priority} className="rounded-xl border border-slate-300 px-2 py-1">
                      <option value="tinggi">Prioritas tinggi</option>
                      <option value="rendah">Prioritas rendah</option>
                    </select>
                    <button className="rounded-xl border border-slate-300 px-3 py-1 hover:bg-slate-50">Ubah</button>
                  </form>
                  <form action={deleteProject}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="rounded-xl px-3 py-1 text-red-600 hover:bg-red-50">Hapus</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
        <form action={addProject} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block flex-1 text-sm">
            <span className="text-slate-600">Nama proyek</span>
            <input name="name" required maxLength={100} className={input} />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Prioritas</span>
            <select name="priority" defaultValue="tinggi" className={input}>
              <option value="tinggi">Tinggi</option>
              <option value="rendah">Rendah</option>
            </select>
          </label>
          <button className={btn}>Tambah</button>
        </form>
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <form id="peringatan" action={setBrake} className={`${card} scroll-mt-6 space-y-4`}>
          <h2 className="font-semibold">Rem otomatis (F7)</h2>
          <p className="text-sm text-slate-600">
            Jika aktif dan salah satu kuota mencapai 90%, prompt dari proyek prioritas rendah ditahan. Proyek lain tetap
            berjalan. Rem hanya bekerja setelah pengumpul lokal terpasang.
          </p>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
            <span className="text-sm">Aktifkan rem otomatis</span>
            <label className="relative inline-flex cursor-pointer items-center">
              <input type="checkbox" name="brake" defaultChecked={settings.brake} className="peer sr-only" />
              <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition after:content-[''] peer-checked:after:translate-x-5" />
            </label>
          </div>
          <button className={btn}>Simpan</button>
        </form>

        <div id="notifikasi" className={`${card} scroll-mt-6 space-y-3`}>
          <h2 className="font-semibold">Notifikasi</h2>
          <p className="text-sm text-slate-600">
            Notifikasi desktop muncul saat halaman Dasbor terbuka. Izin diatur oleh browser Anda. Saat tab ditutup,
            peringatan tidak terkirim.
          </p>
          <p className="text-sm text-slate-600">Notifikasi Email dan Telegram belum tersedia.</p>
        </div>
      </div>

      <section id="ambang" className={`${card} mt-4 scroll-mt-6`}>
        <form action={updateThresholds} className="space-y-4">
          <h2 className="font-semibold">Ambang peringatan</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-slate-600">Peringatan (%)</span>
              <input name="warn" type="number" min={0} max={100} required defaultValue={settings.warn} className={input} />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Kritis (%)</span>
              <input name="critical" type="number" min={0} max={100} required defaultValue={settings.critical} className={input} />
            </label>
          </div>
          <button className={btn}>Simpan ambang</button>
        </form>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="font-semibold">Data (F9)</h2>
        <p className="mt-1 text-sm text-slate-600">
          Ekspor dalam format CSV. Isi prompt dan jawaban tidak pernah disimpan. Data lebih dari 90 hari dihapus otomatis
          setiap hari.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <a href="/api/export?dataset=readings" className="rounded-xl border border-slate-300 px-3 py-2 hover:bg-slate-50">
            Ekspor bacaan
          </a>
          <a href="/api/export?dataset=incidents" className="rounded-xl border border-slate-300 px-3 py-2 hover:bg-slate-50">
            Ekspor kejadian
          </a>
          <a href="/api/export?dataset=usage" className="rounded-xl border border-slate-300 px-3 py-2 hover:bg-slate-50">
            Ekspor pemakaian
          </a>
        </div>

        <form action={deleteAllData} className="mt-6 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
          <label className="block flex-1 text-sm">
            <span className="text-slate-600">Hapus semua data. Ketik HAPUS untuk konfirmasi.</span>
            <input name="confirm" required autoComplete="off" className={input} />
          </label>
          <button className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">
            Hapus semua
          </button>
        </form>
      </section>
    </div>
  );
}
