'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseProjectName, parseThreshold } from '@/lib/quota';

function done(msg: string, ok = true): never {
  redirect(`/settings?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function updateThresholds(formData: FormData) {
  const warn = parseThreshold(formData.get('warn'), 'peringatan');
  if (!warn.ok) done(warn.error, false);
  const critical = parseThreshold(formData.get('critical'), 'kritis');
  if (!critical.ok) done(critical.error, false);
  if (warn.value >= critical.value) done('Ambang peringatan harus lebih kecil dari ambang kritis.', false);

  const sb = await createClient();
  const { error } = await sb.from('tam_settings').upsert({
    warn_threshold: warn.value,
    critical_threshold: critical.value,
    updated_at: new Date().toISOString(),
  });
  if (error) done(`Gagal menyimpan: ${error.message}`, false);
  revalidatePath('/dashboard');
  revalidatePath('/settings');
  done('Ambang disimpan.');
}

export async function setBrake(formData: FormData) {
  const enabled = formData.get('brake') === 'on';
  const sb = await createClient();
  const { error } = await sb.from('tam_settings').upsert({
    brake_enabled: enabled,
    updated_at: new Date().toISOString(),
  });
  if (error) done(`Gagal menyimpan: ${error.message}`, false);
  revalidatePath('/settings');
  revalidatePath('/dashboard');
  done(enabled ? 'Rem otomatis dinyalakan. Berlaku setelah pengumpul lokal membaca pengaturan ini.' : 'Rem otomatis dimatikan.');
}

export async function addProject(formData: FormData) {
  const name = parseProjectName(formData.get('name'));
  if (!name.ok) done(name.error, false);
  const priority = formData.get('priority') === 'rendah' ? 'rendah' : 'tinggi';
  const sb = await createClient();
  const { error } = await sb.from('tam_project').insert({ name: name.value, priority });
  if (error) done(`Gagal menambah proyek: ${error.message}`, false);
  revalidatePath('/settings');
  revalidatePath('/insights');
  done('Proyek ditambahkan.');
}

export async function setProjectPriority(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const priority = formData.get('priority') === 'rendah' ? 'rendah' : 'tinggi';
  if (!UUID.test(id)) done('ID proyek tidak valid.', false);
  const sb = await createClient();
  const { error } = await sb.from('tam_project').update({ priority }).eq('id', id);
  if (error) done(`Gagal memperbarui: ${error.message}`, false);
  revalidatePath('/settings');
  done('Prioritas proyek diperbarui.');
}

export async function deleteProject(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  if (!UUID.test(id)) done('ID proyek tidak valid.', false);
  const sb = await createClient();
  const { error: e1 } = await sb.from('tam_usage_event').delete().eq('project_id', id);
  if (e1) done(`Gagal menghapus data proyek: ${e1.message}`, false);
  const { error: e2 } = await sb.from('tam_project').delete().eq('id', id);
  if (e2) done(`Gagal menghapus proyek: ${e2.message}`, false);
  revalidatePath('/settings');
  revalidatePath('/insights');
  done('Proyek dan rincian pemakaiannya dihapus.');
}

export async function deleteAllData(formData: FormData) {
  if (String(formData.get('confirm') ?? '') !== 'HAPUS') done('Ketik HAPUS untuk mengonfirmasi.', false);
  const sb = await createClient();
  for (const table of ['tam_usage_event', 'tam_quota_reading', 'tam_incident', 'tam_project', 'tam_settings']) {
    const { error } = await sb.from(table).delete().not('user_id', 'is', null);
    if (error) done(`Gagal menghapus ${table}: ${error.message}`, false);
  }
  revalidatePath('/', 'layout');
  done('Semua data Anda dihapus. Pencarian sekarang menghasilkan 0 baris.');
}
