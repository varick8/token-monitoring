import { createClient } from '@/lib/supabase/server';
import { loadProjects } from '@/lib/data';
import { Flash } from '@/components/flash';
import { formatWib } from '@/lib/quota';
import { addReading, addIncident, markResumed, addProjectFromUsage, setIncidentQuota } from './actions';

export const dynamic = 'force-dynamic';

const input = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600';
const card = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200';

export default async function UsagePage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { ok, err } = await searchParams;
  const sb = await createClient();
  const [readingsRes, incidentsRes, projects] = await Promise.all([
    sb.from('tam_quota_reading').select('id,quota_type,percent,reset_at,recorded_at,source').order('recorded_at', { ascending: false }).limit(50),
    sb.from('tam_incident').select('id,quota_type,exhausted_at,reset_at,resumed_at,source').order('exhausted_at', { ascending: false }).limit(20),
    loadProjects(sb),
  ]);
  const readings = readingsRes.data ?? [];
  const incidents = incidentsRes.data ?? [];

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Isian</h1>
        <p className="text-sm text-slate-500">Isi persentase dari halaman Usage Claude sekitar tiga kali sehari.</p>
      </header>

      <Flash ok={ok} err={err} />

      <div className="grid gap-4 md:grid-cols-2">
        <form action={addReading} className={`${card} space-y-4`}>
          <h2 className="font-semibold">Bacaan kuota</h2>
          <label className="block text-sm">
            <span className="text-slate-600">Jenis kuota</span>
            <select name="quota_type" className={input} required defaultValue="5h">
              <option value="5h">Sesi 5 jam</option>
              <option value="weekly">Mingguan</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Persentase terpakai (0-100)</span>
            <input name="percent" inputMode="decimal" required className={input} placeholder="68,5" />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Waktu reset (WIB)</span>
            <input name="reset_at" type="datetime-local" required className={input} />
          </label>
          <button className="w-full rounded-xl bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700">
            Simpan bacaan
          </button>
        </form>

        <form action={addIncident} className={`${card} space-y-4`}>
          <h2 className="font-semibold">Catat kuota habis</h2>
          <label className="block text-sm">
            <span className="text-slate-600">Jenis kuota</span>
            <select name="quota_type" className={input} required defaultValue="5h">
              <option value="5h">Sesi 5 jam</option>
              <option value="weekly">Mingguan</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Waktu habis (WIB)</span>
            <input name="exhausted_at" type="datetime-local" required className={input} />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Waktu reset (opsional, WIB)</span>
            <input name="reset_at" type="datetime-local" className={input} />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Proyek (opsional)</span>
            <select name="project_id" className={input} defaultValue="">
              <option value="">-</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button className="w-full rounded-xl bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700">
            Catat kejadian
          </button>
        </form>
      </div>

      <form action={addProjectFromUsage} className={`${card} mt-4 flex flex-wrap items-end gap-3`}>
        <label className="block flex-1 text-sm">
          <span className="text-slate-600">Tambah proyek</span>
          <input name="name" required maxLength={100} className={input} placeholder="nama folder proyek" />
        </label>
        <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Tambah</button>
      </form>

      <section className={`${card} mt-4`}>
        <h2 className="font-semibold">Kejadian terakhir</h2>
        {incidents.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada kejadian tercatat.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {incidents.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {i.quota_type === null ? 'Kuota belum ditentukan' : i.quota_type === '5h' ? 'Sesi 5 jam' : 'Mingguan'}{' '}
                  habis {formatWib(new Date(i.exhausted_at))}
                  {i.source === 'hook' ? ' (dari hook)' : ''}
                  {i.resumed_at ? ` · lanjut ${formatWib(new Date(i.resumed_at))}` : ''}
                </span>
                {i.quota_type === null ? (
                  <form action={setIncidentQuota} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={i.id} />
                    <select name="quota_type" className="rounded-xl border border-slate-300 px-2 py-1 text-xs" defaultValue="5h">
                      <option value="5h">Sesi 5 jam</option>
                      <option value="weekly">Mingguan</option>
                    </select>
                    <button className="rounded-xl border border-slate-300 px-3 py-1 text-xs hover:bg-slate-50">Simpan</button>
                  </form>
                ) : null}
                {i.resumed_at ? null : (
                  <form action={markResumed}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="rounded-xl border border-slate-300 px-3 py-1 text-xs hover:bg-slate-50">
                      Tandai sudah lanjut
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="font-semibold">Riwayat bacaan (50 terakhir)</h2>
        {readings.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada bacaan.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Dicatat</th>
                  <th className="py-2 pr-4 font-medium">Kuota</th>
                  <th className="py-2 pr-4 font-medium">Persen</th>
                  <th className="py-2 font-medium">Reset</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readings.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-4 whitespace-nowrap">{formatWib(new Date(r.recorded_at))}</td>
                    <td className="py-2 pr-4">{r.quota_type === '5h' ? '5 jam' : 'Mingguan'}</td>
                    <td className="py-2 pr-4 tabular-nums">{Number(r.percent)}%</td>
                    <td className="py-2 whitespace-nowrap">{formatWib(new Date(r.reset_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
