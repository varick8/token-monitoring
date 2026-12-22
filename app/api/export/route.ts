import { createClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/data';
import { csvCell } from '@/lib/quota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DATASETS = {
  readings: {
    table: 'tam_quota_reading',
    select: 'recorded_at,quota_type,percent,reset_at,source',
    order: 'recorded_at',
    project: false,
  },
  incidents: {
    table: 'tam_incident',
    select: 'exhausted_at,quota_type,reset_at,resumed_at,source,tam_project(name)',
    order: 'exhausted_at',
    project: true,
  },
  usage: {
    table: 'tam_usage_event',
    select: 'occurred_at,session_id,model,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens,tam_project(name)',
    order: 'occurred_at',
    project: true,
  },
} as const;

type Dataset = keyof typeof DATASETS;

export async function GET(req: Request) {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return new Response('Unauthorized', { status: 401 });

  const dataset = new URL(req.url).searchParams.get('dataset') as Dataset | null;
  if (!dataset || !(dataset in DATASETS)) return new Response('dataset tidak dikenal', { status: 400 });
  const spec = DATASETS[dataset];

  const rows = await fetchAll<Record<string, unknown>>((from, to) =>
    sb.from(spec.table).select(spec.select).order(spec.order, { ascending: false }).range(from, to) as unknown as PromiseLike<{
      data: Record<string, unknown>[] | null;
      error: { message: string } | null;
    }>,
  );

  const header = spec.select
    .split(',')
    .map((c) => c.replace(/\(.*\)/, ''))
    .map((c) => (c === 'tam_project' ? 'project_name' : c));
  const lines = [header.join(',')];
  for (const r of rows) {
    const cells = header.map((col) => {
      if (col === 'project_name') {
        const p = r.tam_project as { name?: string } | null;
        return csvCell(p?.name ?? '');
      }
      return csvCell(r[col]);
    });
    lines.push(cells.join(','));
  }

  return new Response(lines.join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="token-monitor-${dataset}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
