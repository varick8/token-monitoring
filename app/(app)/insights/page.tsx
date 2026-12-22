import { createClient } from '@/lib/supabase/server';
import { fetchAll, loadProjects } from '@/lib/data';
import { totalTokens } from '@/lib/quota';

export const dynamic = 'force-dynamic';

type EventRow = {
  occurred_at: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  project_id: string | null;
};

const card = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200';

function Bars({ rows }: { rows: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="mt-3 text-sm text-slate-500">Belum ada data pemakaian.</p>;
  return (
    <ul className="mt-3 space-y-3 text-sm">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between gap-2">
            <span className="truncate">
              {r.label} {r.sub ? <span className="text-xs text-slate-500">· {r.sub}</span> : null}
            </span>
            <span className="tabular-nums text-slate-600">{r.value.toLocaleString('id-ID')}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-blue-600" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function InsightsPage() {
  const sb = await createClient();
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const [events, projects] = await Promise.all([
    fetchAll<EventRow>((from, to) =>
      sb
        .from('tam_usage_event')
        .select('occurred_at,model,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens,project_id')
        .gte('occurred_at', since.toISOString())
        .order('occurred_at', { ascending: false })
        .range(from, to),
    ),
    loadProjects(sb),
  ]);

  const projectName = new Map<string, (typeof projects)[number]>(projects.map((p) => [p.id, p] as const));
  const byProject = new Map<string, number>();
  const byModel = new Map<string, number>();
  const byHour = new Array<number>(24).fill(0);
  let grand = 0;
  let input = 0;
  let output = 0;
  let cache = 0;

  for (const e of events) {
    const t = totalTokens(e);
    grand += t;
    input += e.input_tokens;
    output += e.output_tokens;
    cache += e.cache_read_tokens + e.cache_write_tokens;
    const pKey = e.project_id ?? '(tanpa proyek)';
    byProject.set(pKey, (byProject.get(pKey) ?? 0) + t);
    byModel.set(e.model, (byModel.get(e.model) ?? 0) + t);
    const hourWib = (new Date(e.occurred_at).getUTCHours() + 7) % 24;
    byHour[hourWib] += t;
  }

  const projectRows = [...byProject.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, value]) => {
      const p = projectName.get(id);
      return {
        label: p ? p.name : 'Tanpa proyek',
        value,
        sub: p ? (p.priority === 'rendah' ? 'prioritas rendah' : 'prioritas tinggi') : undefined,
      };
    });
  const modelRows = [...byModel.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, value]) => ({ label, value }));
  const hourRows = byHour.map((value, h) => ({ label: `${String(h).padStart(2, '0')}.00`, value }));

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Insight</h1>
        <p className="text-sm text-slate-500">
          30 hari terakhir. Total = input + output + cache baca + cache tulis. Pemakaian di chat tidak termasuk.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          ['Total token', grand],
          ['Input', input],
          ['Output', output],
          ['Cache', cache],
        ].map(([label, value]) => (
          <div key={label as string} className={card}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{(value as number).toLocaleString('id-ID')}</p>
          </div>
        ))}
      </div>

      {events.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">
          Belum ada data pemakaian. Data muncul setelah pengumpul lokal mengirim telemetri ke endpoint /api/ingest.
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className={card}>
          <h2 className="font-semibold">Proyek terboros</h2>
          <Bars rows={projectRows} />
        </section>
        <section className={card}>
          <h2 className="font-semibold">Model</h2>
          <Bars rows={modelRows} />
        </section>
        <section className={`${card} md:col-span-2`}>
          <h2 className="font-semibold">Jam sibuk (WIB)</h2>
          <div className="mt-3 grid grid-cols-6 gap-2 text-xs md:grid-cols-12">
            {hourRows.map((h) => (
              <div key={h.label} className="text-center">
                <div className="mx-auto flex h-16 w-4 flex-col justify-end rounded bg-slate-100">
                  <div
                    className="w-4 rounded bg-blue-600"
                    style={{ height: `${(h.value / Math.max(1, ...byHour)) * 100}%` }}
                  />
                </div>
                <span className="text-slate-500">{h.label.slice(0, 2)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
