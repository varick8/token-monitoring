import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { loadReadings, loadSettings } from '@/lib/data';
import {
  QUOTA_TYPES,
  alertsFor,
  forecast,
  formatDuration,
  formatWib,
  type Forecast,
  type QuotaType,
  type Reading,
} from '@/lib/quota';
import { IconClock, IconCalendar, IconAlert } from '@/components/icons';
import { AlertNotifier, type NotifiableAlert } from '@/components/alert-notifier';

export const dynamic = 'force-dynamic';

const TREND_DAYS = 7;

function ring(percent: number) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return { r, c, offset: c - (p / 100) * c };
}

function barColor(p: number) {
  if (p >= 90) return 'text-red-500';
  if (p >= 70) return 'text-amber-500';
  return 'text-blue-600';
}

function StatCard({
  title,
  icon,
  tone,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  tone: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex items-center gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{title}</p>
        {children}
      </div>
    </section>
  );
}

function UsageRing({ f }: { f: Forecast }) {
  const p = f.estimatedPercent ?? 0;
  const { r, c, offset } = ring(p);
  return (
    <div className="relative h-20 w-20 shrink-0">
      <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" className="stroke-slate-100" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={`stroke-current ${barColor(p)}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums">
        {Math.round(p)}%
      </span>
    </div>
  );
}

function Trend({ readings, now }: { readings: Reading[]; now: Date }) {
  const W = 600;
  const H = 200;
  const start = now.getTime() - TREND_DAYS * 24 * 3600_000;
  const series: { q: QuotaType; color: string; pts: string }[] = (
    [
      ['5h', '#2563eb'],
      ['weekly', '#8b5cf6'],
    ] as const
  ).map(([q, color]) => {
    const rows = readings
      .filter((r) => r.quotaType === q && r.recordedAt.getTime() >= start)
      .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
    const pts = rows
      .map((r) => {
        const x = ((r.recordedAt.getTime() - start) / (TREND_DAYS * 24 * 3600_000)) * W;
        const y = H - (Math.min(100, r.percent) / 100) * H;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return { q, color, pts };
  });
  const hasData = series.some((s) => s.pts.length > 0);

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Tren penggunaan</h2>
        <div className="flex gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-blue-600" />5 jam</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />Mingguan</span>
        </div>
      </div>
      {hasData ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 h-52 w-full overflow-visible" preserveAspectRatio="none">
          {[0, 50, 100].map((g) => (
            <line key={g} x1="0" x2={W} y1={H - (g / 100) * H} y2={H - (g / 100) * H} className="stroke-slate-100" />
          ))}
          {series.map((s) =>
            s.pts ? (
              <polyline
                key={s.q}
                points={s.pts}
                fill="none"
                strokeWidth="3"
                strokeLinejoin="round"
                strokeLinecap="round"
                style={{ stroke: s.color }}
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}
        </svg>
      ) : (
        <p className="mt-6 text-sm text-slate-500">Belum ada bacaan 7 hari terakhir. Isi di menu Isian.</p>
      )}
      <div className="mt-2 flex justify-between text-xs text-slate-400">
        <span>{formatWib(new Date(start))}</span>
        <span>{formatWib(now)}</span>
      </div>
    </section>
  );
}

export default async function DashboardPage() {
  const sb = await createClient();
  const now = new Date();
  const since = new Date(now.getTime() - 60 * 24 * 3600_000);
  const incidentSince = new Date(now.getTime() - 30 * 24 * 3600_000);

  const [readings, settings, incidentRes] = await Promise.all([
    loadReadings(sb, since),
    loadSettings(sb),
    sb.from('tam_incident').select('id', { count: 'exact', head: true }).gte('exhausted_at', incidentSince.toISOString()),
  ]);
  const incidents30d = incidentRes.count ?? 0;

  const forecasts = QUOTA_TYPES.map((q: QuotaType) => forecast(readings, q, now));
  const fiveH = forecasts.find((f) => f.quotaType === '5h')!;
  const weekly = forecasts.find((f) => f.quotaType === 'weekly')!;
  const alerts: NotifiableAlert[] = forecasts.flatMap((f) =>
    alertsFor(f, { warn: settings.warn, critical: settings.critical }).map((a) => ({
      key: `${a.kind}-${f.quotaType}-${f.latest?.resetAt.toISOString() ?? 'none'}`,
      title: a.title,
      body: a.body,
    })),
  );

  const resetLeft = fiveH.latest ? fiveH.latest.resetAt.getTime() - now.getTime() : null;

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dasbor</h1>
          <p className="text-sm text-slate-500">Sisa kuota dalam WIB. Angka berlabel estimasi bukan bacaan asli.</p>
        </div>
        <p className="rounded-full bg-white px-3 py-1 text-xs text-slate-500 ring-1 ring-slate-200">
          Diperbarui {formatWib(now)}
        </p>
      </header>

      <AlertNotifier alerts={alerts} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Penggunaan 5 jam" tone="bg-blue-50" icon={<UsageRing f={fiveH} />}>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {fiveH.periodEnded || !fiveH.latest ? '-' : `${(fiveH.estimatedPercent ?? 0).toFixed(1)}%`}
          </p>
          <p className="text-xs text-slate-500">{fiveH.dataLabel}</p>
        </StatCard>

        <StatCard title="Reset berikutnya" tone="bg-violet-50" icon={<IconClock className="text-violet-600" />}>
          <p className="mt-1 text-2xl font-bold">
            {resetLeft !== null && resetLeft > 0 ? `${formatDuration(resetLeft)}` : '-'}
          </p>
          <p className="text-xs text-slate-500">
            {fiveH.latest ? `(${formatWib(fiveH.latest.resetAt)})` : 'Belum ada bacaan'}
          </p>
        </StatCard>

        <StatCard title="Penggunaan mingguan" tone="bg-emerald-50" icon={<IconCalendar className="text-emerald-600" />}>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {weekly.periodEnded || !weekly.latest ? '-' : `${(weekly.estimatedPercent ?? 0).toFixed(1)}%`}
          </p>
          <p className="text-xs text-slate-500">{weekly.dataLabel}</p>
        </StatCard>

        <StatCard title="Kejadian kuota habis" tone="bg-amber-50" icon={<IconAlert className="text-amber-500" />}>
          <p className="mt-1 text-2xl font-bold tabular-nums">{incidents30d}</p>
          <p className="text-xs text-slate-500">30 hari terakhir</p>
        </StatCard>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Trend readings={readings} now={now} />
        </div>

        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Peringatan</h2>
            <Link href="/insights" className="text-xs text-blue-600 hover:underline">Lihat semua</Link>
          </div>
          {alerts.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Tidak ada peringatan untuk periode ini.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {alerts.map((a) => (
                <li key={a.key} className="flex gap-3 rounded-xl bg-slate-50 p-3 text-sm">
                  <IconAlert className="mt-0.5 shrink-0 text-amber-500" />
                  <div>
                    <p className="font-medium">{a.title}</p>
                    <p className="text-slate-600">{a.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Ambang: {settings.warn}% dan {settings.critical}%. {settings.brake ? 'Rem otomatis aktif.' : 'Rem otomatis mati.'}
          </p>
        </section>
      </div>

      <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">Aksi cepat</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Link href="/usage" className="rounded-xl bg-blue-50 p-4 text-sm font-medium text-blue-700 hover:bg-blue-100">
            Isi bacaan
            <span className="mt-1 block text-xs font-normal text-slate-500">Catat sisa kuota sekarang</span>
          </Link>
          <Link href="/insights" className="rounded-xl bg-violet-50 p-4 text-sm font-medium text-violet-700 hover:bg-violet-100">
            Lihat insight
            <span className="mt-1 block text-xs font-normal text-slate-500">Pola pemakaian 30 hari</span>
          </Link>
          <Link href="/settings" className="rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700 hover:bg-emerald-100">
            Atur ambang
            <span className="mt-1 block text-xs font-normal text-slate-500">Peringatan dan rem otomatis</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
