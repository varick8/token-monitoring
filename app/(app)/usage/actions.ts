'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseQuotaType, parsePercent, parseWibDateTime, parseProjectName } from '@/lib/quota';

function done(msg: string, ok = true): never {
  redirect(`/usage?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addReading(formData: FormData) {
  const q = parseQuotaType(formData.get('quota_type'));
  if (!q.ok) done(q.error, false);
  const p = parsePercent(formData.get('percent'));
  if (!p.ok) done(p.error, false);
  const r = parseWibDateTime(formData.get('reset_at'));
  if (!r.ok) done(r.error, false);

  const sb = await createClient();
  const { error } = await sb.from('tam_quota_reading').insert({
    quota_type: q.value,
    percent: p.value,
    reset_at: r.value.toISOString(),
    source: 'manual',
  });
  if (error) done(`Gagal menyimpan: ${error.message}`, false);
  revalidatePath('/dashboard');
  revalidatePath('/usage');
  done('Bacaan tersimpan.');
}

export async function addIncident(formData: FormData) {
  const q = parseQuotaType(formData.get('quota_type'));
  if (!q.ok) done(q.error, false);
  const ex = parseWibDateTime(formData.get('exhausted_at'));
  if (!ex.ok) done(ex.error, false);
  const rsRaw = String(formData.get('reset_at') ?? '');
  let resetAt: string | null = null;
  if (rsRaw) {
    const rs = parseWibDateTime(rsRaw);
    if (!rs.ok) done(rs.error, false);
    resetAt = rs.value.toISOString();
  }
  const projectRaw = String(formData.get('project_id') ?? '');
  const projectId = projectRaw && UUID.test(projectRaw) ? projectRaw : null;

  const sb = await createClient();
  const { error } = await sb.from('tam_incident').insert({
    quota_type: q.value,
    exhausted_at: ex.value.toISOString(),
    reset_at: resetAt,
    project_id: projectId,
    source: 'manual',
  });
  if (error) done(`Gagal menyimpan: ${error.message}`, false);
  revalidatePath('/dashboard');
  revalidatePath('/usage');
  done('Kejadian kuota habis dicatat.');
}

export async function markResumed(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  if (!UUID.test(id)) done('ID kejadian tidak valid.', false);
  const sb = await createClient();
  const { error } = await sb.from('tam_incident').update({ resumed_at: new Date().toISOString() }).eq('id', id);
  if (error) done(`Gagal memperbarui: ${error.message}`, false);
  revalidatePath('/usage');
  done('Pekerjaan dicatat sudah dilanjutkan.');
}

export async function setIncidentQuota(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  if (!UUID.test(id)) done('ID kejadian tidak valid.', false);
  const q = parseQuotaType(formData.get('quota_type'));
  if (!q.ok) done(q.error, false);
  const sb = await createClient();
  const { error } = await sb.from('tam_incident').update({ quota_type: q.value }).eq('id', id);
  if (error) done(`Gagal memperbarui: ${error.message}`, false);
  revalidatePath('/usage');
  revalidatePath('/dashboard');
  done('Jenis kuota kejadian disimpan.');
}

export async function addProjectFromUsage(formData: FormData) {
  const name = parseProjectName(formData.get('name'));
  if (!name.ok) done(name.error, false);
  const sb = await createClient();
  const { error } = await sb.from('tam_project').insert({ name: name.value });
  if (error) done(`Gagal menyimpan proyek: ${error.message}`, false);
  revalidatePath('/usage');
  revalidatePath('/settings');
  done('Proyek ditambahkan.');
}
