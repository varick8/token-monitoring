-- Token AI Monitor: skema awal. Sudah diterapkan ke project Supabase frkhczftdphjmvlswrwr.
-- Semua tabel berawalan tam_ agar tidak bentrok dengan aplikasi lain di project yang sama.

create table public.tam_project (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  priority text not null default 'tinggi' check (priority in ('tinggi','rendah')),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.tam_quota_reading (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quota_type text not null check (quota_type in ('5h','weekly')),
  percent numeric(5,2) not null check (percent >= 0 and percent <= 100),
  reset_at timestamptz not null,
  source text not null default 'manual' check (source in ('manual','hook')),
  recorded_at timestamptz not null default now()
);
create index tam_quota_reading_user_type_idx on public.tam_quota_reading (user_id, quota_type, recorded_at desc);

create table public.tam_usage_event (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  session_id text check (session_id is null or char_length(session_id) <= 100),
  project_id uuid references public.tam_project(id) on delete set null,
  model text not null default 'unknown' check (char_length(model) <= 100),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  cache_read_tokens bigint not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens bigint not null default 0 check (cache_write_tokens >= 0)
);
create index tam_usage_event_user_time_idx on public.tam_usage_event (user_id, occurred_at desc);

create table public.tam_incident (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quota_type text not null check (quota_type in ('5h','weekly')),
  exhausted_at timestamptz not null,
  reset_at timestamptz,
  resumed_at timestamptz,
  project_id uuid references public.tam_project(id) on delete set null,
  source text not null default 'manual' check (source in ('manual','hook')),
  created_at timestamptz not null default now()
);
create index tam_incident_user_time_idx on public.tam_incident (user_id, exhausted_at desc);

create table public.tam_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  warn_threshold int not null default 70 check (warn_threshold between 0 and 100),
  critical_threshold int not null default 90 check (critical_threshold between 0 and 100),
  brake_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  check (warn_threshold < critical_threshold)
);

alter table public.tam_project enable row level security;
alter table public.tam_quota_reading enable row level security;
alter table public.tam_usage_event enable row level security;
alter table public.tam_incident enable row level security;
alter table public.tam_settings enable row level security;

create policy "tam_project_owner" on public.tam_project for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tam_quota_reading_owner" on public.tam_quota_reading for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tam_usage_event_owner" on public.tam_usage_event for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tam_incident_owner" on public.tam_incident for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tam_settings_owner" on public.tam_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
