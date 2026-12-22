import { createClient } from '@/lib/supabase/server';
import { loadReadings, loadSettings } from '@/lib/data';
import {
  QUOTA_LABEL,
  QUOTA_TYPES,
  alertsFor,
  forecast,
  formatDuration,
  formatWib,
  type Forecast,
  type QuotaType,
} from '@/lib/quota';
import { AlertNotifier, type NotifiableAlert } from '@/components/alert-notifier';

export const dynamic = 'force-dynamic';

function QuotaCard({ f, now }: { f: Forecast; now: Date }) {
  const label = QUOTA_LABEL[f.quotaType];
  const shown = f.estimatedPercent;
  const barColor = f.periodEnded
    ? 'bg-slate-300'
    : (shown ?? 0) >= 90
      ? 'bg-red-500'
      : (shown ?? 0) >= 70
        ? 'bg-amber-500'
        : 'bg-blue-600';

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{label}</h2>
        {f.latest && !f.periodEnded ? (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
            {f.dataLabel}
          </span>
        ) : null}
      </div>

      {f.periodEnded ? (
        <p className="mt-4 text-sm text-slate-600">
          Periode sebelumnya sudah reset. Isi bacaan baru dari halaman Usage Claude di menu Isian.
        </p>
      ) : (
        <>
          <p className="mt-3 text-4xl font-bold tabular-nums">{Math.round(shown ?? 0)}%</p>
          <p className="text-xs text-slate-500">
            {f.dataLabel === 'estimasi' ? 'Estimasi sekarang' : 'Perkiraan sekarang'} · sisa{' '}
            {Math.max(0, 100 - Math.round(shown ?? 0))}%
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, shown ?? 0)}%` }} />
          </div>

          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Bacaan terakhir</dt>
              <dd className="text-right">
                {f.latest ? `${f.latest.percent}% · ${formatWib(f.latest.recordedAt)}` : '-'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Reset</dt>
              <dd className="text-right">
                {f.latest
                  ? `${formatWib(f.latest.resetAt)} (${formatDuration(f.latest.resetAt.getTime() - now.getTime())} lagi)`
                  : '-'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Prediksi habis</dt>
              <dd className="text-right">
                {f.ratePerHour === null
                  ? 'Perlu minimal 2 bacaan'
                  : f.reachesResetFirst
                    ? 'Cukup sampai reset'
                    : `${formatWib(f.exhaustAt!)} (${f.dataLabel})`}
              </dd>
            </div>
          </dl>

          {f.needsRefresh ? (
            <p className="mt-4 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
              Bacaan sudah lebih dari 8 jam. Isi ulang agar estimasi akurat.
            </p>
          ) : null}
        </>
      )}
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
  const alerts: NotifiableAlert[] = forecasts.flatMap((f) =>
    alertsFor(f, { warn: settings.warn, critical: settings.critical }).map((a) => ({
      key: `${a.kind}-${f.quotaType}-${f.latest?.resetAt.toISOString() ?? 'none'}`,
      title: a.title,
      body: a.body,
    })),
  );

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Dasbor</h1>
        <p className="text-sm text-slate-500">Sisa kuota dalam WIB. Angka berlabel estimasi bukan bacaan asli.</p>
      </header>

      <AlertNotifier alerts={alerts} />

      <div className="grid gap-4 md:grid-cols-2">
        {forecasts.map((f) => (
          <QuotaCard key={f.quotaType} f={f} now={now} />
        ))}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-semibold">Peringatan aktif</h2>
          {alerts.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Tidak ada peringatan untuk periode ini.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {alerts.map((a) => (
                <li key={a.key} className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="font-medium">{a.title}</p>
                  <p className="text-slate-600">{a.body}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-semibold">Ringkasan</h2>
          <p className="mt-3 text-3xl font-bold tabular-nums">{incidents30d}</p>
          <p className="text-sm text-slate-500">Kejadian kuota habis dalam 30 hari terakhir.</p>
          <p className="mt-4 text-sm text-slate-600">
            Ambang peringatan: {settings.warn}% dan {settings.critical}%.{' '}
            {settings.brake ? 'Rem otomatis aktif.' : 'Rem otomatis mati.'}
          </p>
        </section>
      </div>
    </div>
  );
}
