-- Kejadian dari hook StopFailure belum tahu kuota mana yang habis (sesi 5 jam atau mingguan).
-- quota_type null = belum ditentukan; pengguna memilihnya di halaman Isian.
alter table public.tam_incident alter column quota_type drop not null;
alter table public.tam_incident drop constraint if exists tam_incident_quota_type_check;
alter table public.tam_incident add constraint tam_incident_quota_type_check check (quota_type is null or quota_type in ('5h','weekly'));
