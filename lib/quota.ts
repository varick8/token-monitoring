// Logika inti Token AI Monitor: validasi isian, estimasi, prediksi, peringatan, dan format.
// Berkas ini murni (tanpa dependensi) supaya bisa diuji langsung dengan node:test.

export type QuotaType = '5h' | 'weekly';

export const QUOTA_TYPES: readonly QuotaType[] = ['5h', 'weekly'];

export const QUOTA_LABEL: Record<QuotaType, string> = {
  '5h': 'Kuota 5 jam',
  weekly: 'Kuota mingguan',
};

const HOUR_MS = 3_600_000;
export const STALE_MS = 8 * HOUR_MS; // PRD F3: bacaan > 8 jam minta diisi ulang
export const MIN_HISTORY_MS = 14 * 24 * HOUR_MS; // PRD F5: di bawah 14 hari = "perkiraan awal"
export const RETENTION_DAYS = 90; // PRD bagian 11
const EWMA_ALPHA = 0.3;

export interface Reading {
  quotaType: QuotaType;
  percent: number;
  resetAt: Date;
  recordedAt: Date;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseQuotaType(input: unknown): Validation<QuotaType> {
  if (input === '5h' || input === 'weekly') return { ok: true, value: input };
  return { ok: false, error: 'Jenis kuota harus "5h" (5 jam) atau "weekly" (mingguan).' };
}

export function parsePercent(input: unknown): Validation<number> {
  let raw = NaN;
  if (typeof input === 'number') raw = input;
  if (typeof input === 'string' && input.trim() !== '') raw = Number(input.trim().replace(',', '.'));
  if (!Number.isFinite(raw)) return { ok: false, error: 'Persentase harus berupa angka.' };
  if (raw < 0 || raw > 100) {
    return { ok: false, error: 'Nilai di luar 0-100 ditolak. Isi persentase dari halaman Usage Claude.' };
  }
  return { ok: true, value: Math.round(raw * 100) / 100 };
}

export function parseThreshold(input: unknown, name: string): Validation<number> {
  const r = parsePercent(input);
  if (!r.ok) return { ok: false, error: `Ambang ${name} ${r.error.toLowerCase()}` };
  return { ok: true, value: Math.round(r.value) };
}

// Waktu dari isian datetime-local dianggap WIB (UTC+7).
export function parseWibDateTime(input: unknown): Validation<Date> {
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(input)) {
    return { ok: false, error: 'Waktu harus diisi dengan format tanggal dan jam (WIB).' };
  }
  const d = new Date(`${input.length === 16 ? `${input}:00` : input}+07:00`);
  if (Number.isNaN(d.getTime())) return { ok: false, error: 'Waktu tidak valid.' };
  return { ok: true, value: d };
}

export function parseProjectName(input: unknown): Validation<string> {
  const name = typeof input === 'string' ? input.trim() : '';
  if (name.length < 1 || name.length > 100) return { ok: false, error: 'Nama proyek 1 sampai 100 karakter.' };
  if (/[\u0000-\u001f]/.test(name)) return { ok: false, error: 'Nama proyek tidak boleh berisi karakter kontrol.' };
  return { ok: true, value: name };
}

/** Laju kenaikan persen per jam. Pasangan bacaan yang turun dilewati (perlu konfirmasi pengguna). */
export function estimateRate(periodReadings: Reading[]): number | null {
  let rate: number | null = null;
  for (let i = 1; i < periodReadings.length; i++) {
    const prev = periodReadings[i - 1];
    const cur = periodReadings[i];
    const dtHours = (cur.recordedAt.getTime() - prev.recordedAt.getTime()) / HOUR_MS;
    const dp = cur.percent - prev.percent;
    if (dtHours <= 0 || dp < 0) continue;
    const pairRate = dp / dtHours;
    rate = rate === null ? pairRate : EWMA_ALPHA * pairRate + (1 - EWMA_ALPHA) * rate;
  }
  return rate;
}

export interface Forecast {
  quotaType: QuotaType;
  latest: Reading | null;
  periodEnded: boolean;
  needsRefresh: boolean;
  estimatedPercent: number | null;
  ratePerHour: number | null;
  exhaustAt: Date | null;
  reachesResetFirst: boolean;
  dataLabel: 'perkiraan awal' | 'estimasi';
}

export function forecast(readings: Reading[], quotaType: QuotaType, now: Date): Forecast {
  const mine = readings
    .filter((r) => r.quotaType === quotaType)
    .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
  const latest = mine.length > 0 ? mine[mine.length - 1] : null;
  const historyMs = mine.length > 0 ? now.getTime() - mine[0].recordedAt.getTime() : 0;
  const dataLabel = historyMs < MIN_HISTORY_MS ? 'perkiraan awal' : 'estimasi';

  if (!latest || latest.resetAt.getTime() <= now.getTime()) {
    return {
      quotaType,
      latest,
      periodEnded: true,
      needsRefresh: true,
      estimatedPercent: null,
      ratePerHour: null,
      exhaustAt: null,
      reachesResetFirst: true,
      dataLabel,
    };
  }

  const period = mine.filter((r) => r.resetAt.getTime() === latest.resetAt.getTime());
  const rate = estimateRate(period);
  const ageMs = Math.max(0, now.getTime() - latest.recordedAt.getTime());
  const estimatedPercent =
    rate === null ? latest.percent : Math.min(100, latest.percent + rate * (ageMs / HOUR_MS));

  let exhaustAt: Date | null = null;
  if (rate !== null && rate > 0) {
    const hoursLeft = (100 - latest.percent) / rate;
    exhaustAt = new Date(latest.recordedAt.getTime() + hoursLeft * HOUR_MS);
    if (exhaustAt.getTime() < now.getTime()) exhaustAt = now;
  }

  return {
    quotaType,
    latest,
    periodEnded: false,
    needsRefresh: ageMs > STALE_MS,
    estimatedPercent,
    ratePerHour: rate,
    exhaustAt,
    reachesResetFirst: exhaustAt === null || exhaustAt.getTime() >= latest.resetAt.getTime(),
    dataLabel,
  };
}

export type AlertKind = 'warn' | 'critical' | 'prediksi';

export interface AlertItem {
  kind: AlertKind;
  quotaType: QuotaType;
  title: string;
  body: string;
}

export function alertsFor(f: Forecast, t: { warn: number; critical: number }): AlertItem[] {
  if (f.periodEnded || f.estimatedPercent === null) return [];
  const label = QUOTA_LABEL[f.quotaType];
  const pct = Math.round(f.estimatedPercent);
  const items: AlertItem[] = [];
  if (f.estimatedPercent >= t.critical) {
    items.push({
      kind: 'critical',
      quotaType: f.quotaType,
      title: `${label} hampir habis`,
      body: `Sudah sekitar ${pct}% (ambang ${t.critical}%). Tunda pekerjaan yang tidak mendesak.`,
    });
  } else if (f.estimatedPercent >= t.warn) {
    items.push({
      kind: 'warn',
      quotaType: f.quotaType,
      title: `${label} mulai terpakai`,
      body: `Sudah sekitar ${pct}% (ambang ${t.warn}%).`,
    });
  }
  if (f.exhaustAt && !f.reachesResetFirst) {
    items.push({
      kind: 'prediksi',
      quotaType: f.quotaType,
      title: `${label} diperkirakan habis sebelum reset`,
      body: `Perkiraan habis ${formatWib(f.exhaustAt)} (${f.dataLabel}).`,
    });
  }
  return items;
}

const wibFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatWib(d: Date): string {
  return `${wibFormatter.format(d)} WIB`;
}

export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} menit`;
  if (h >= 24) return `${Math.floor(h / 24)} hari ${h % 24} jam`;
  return `${h} jam ${m} menit`;
}

/** Satu sel CSV. Sel yang diawali = + - @ atau tab/CR diberi awalan ' supaya tidak dijalankan sebagai rumus. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function totalTokens(e: {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}): number {
  return e.input_tokens + e.output_tokens + e.cache_read_tokens + e.cache_write_tokens;
}
