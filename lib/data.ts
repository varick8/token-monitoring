import type { createClient } from '@/lib/supabase/server';
import type { Reading, QuotaType } from '@/lib/quota';

export type Sb = Awaited<ReturnType<typeof createClient>>;

/** Mengambil semua baris dengan paging (PostgREST membatasi 1000 baris per permintaan). */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  maxRows = 50_000,
): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; from < maxRows; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

export async function loadReadings(sb: Sb, since: Date): Promise<Reading[]> {
  const rows = await fetchAll<{ quota_type: QuotaType; percent: number | string; reset_at: string; recorded_at: string }>(
    (from, to) =>
      sb
        .from('tam_quota_reading')
        .select('quota_type,percent,reset_at,recorded_at')
        .gte('recorded_at', since.toISOString())
        .order('recorded_at', { ascending: true })
        .range(from, to),
  );
  return rows.map((r) => ({
    quotaType: r.quota_type,
    percent: Number(r.percent),
    resetAt: new Date(r.reset_at),
    recordedAt: new Date(r.recorded_at),
  }));
}

export interface Settings {
  warn: number;
  critical: number;
  brake: boolean;
}

export async function loadSettings(sb: Sb): Promise<Settings> {
  const { data } = await sb
    .from('tam_settings')
    .select('warn_threshold,critical_threshold,brake_enabled')
    .maybeSingle();
  return {
    warn: data?.warn_threshold ?? 70,
    critical: data?.critical_threshold ?? 90,
    brake: data?.brake_enabled ?? false,
  };
}

export interface Project {
  id: string;
  name: string;
  priority: 'tinggi' | 'rendah';
}

export async function loadProjects(sb: Sb): Promise<Project[]> {
  const { data, error } = await sb
    .from('tam_project')
    .select('id,name,priority')
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Project[];
}
