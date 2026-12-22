-- Tabel tam_* tidak punya GRANT untuk peran API (authenticated dan service_role), sehingga
-- service_role mendapat 403 "permission denied". RLS tetap menjadi pembatas akses untuk authenticated.
-- Sudah diterapkan ke project frkhczftdphjmvlswrwr.
grant select, insert, update, delete on public.tam_project, public.tam_quota_reading, public.tam_usage_event, public.tam_incident, public.tam_settings to authenticated;
grant select, insert, update, delete on public.tam_project, public.tam_quota_reading, public.tam_usage_event, public.tam_incident, public.tam_settings to service_role;
