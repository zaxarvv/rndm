-- RANDOM: schema for curated map routes + username authentication profile.
-- Passwords are handled only by Supabase Auth (bcrypt in auth.users).
-- app_users.password_hash is retained as a nullable compatibility column and is never populated/exposed.

create extension if not exists pgcrypto;

create table if not exists public.districts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null
);

create table if not exists public.route_sets (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete cascade,
  title text not null,
  sort_order integer not null,
  unique (district_id, sort_order)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.route_sets(id) on delete cascade,
  place_title text not null,
  description text not null default '',
  lat double precision,
  lng double precision,
  needs_coord_check boolean not null default false,
  sort_order integer not null,
  check ((lat is null and lng is null) or (lat between -90 and 90 and lng between -180 and 180))
);

create table if not exists public.app_users (
  id uuid primary key references auth.users(id) on delete cascade,
  login text not null unique,
  password_hash text,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_active_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_set_id uuid references public.route_sets(id) on delete set null,
  current_task_id uuid references public.tasks(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_task_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','completed','skipped')),
  updated_at timestamptz not null default now(),
  unique (user_id, task_id)
);

create index if not exists route_sets_district_sort_idx on public.route_sets(district_id, sort_order);
create index if not exists tasks_set_sort_idx on public.tasks(set_id, sort_order);
create index if not exists user_task_progress_user_idx on public.user_task_progress(user_id);

alter table public.districts enable row level security;
alter table public.route_sets enable row level security;
alter table public.tasks enable row level security;
alter table public.app_users enable row level security;
alter table public.user_active_sessions enable row level security;
alter table public.user_task_progress enable row level security;

grant select on public.districts, public.route_sets, public.tasks to anon, authenticated;
grant select, insert, update, delete on public.user_active_sessions, public.user_task_progress to authenticated;

drop policy if exists "districts are readable" on public.districts;
create policy "districts are readable" on public.districts for select to anon, authenticated using (true);
drop policy if exists "route sets are readable" on public.route_sets;
create policy "route sets are readable" on public.route_sets for select to anon, authenticated using (true);
drop policy if exists "tasks are readable" on public.tasks;
create policy "tasks are readable" on public.tasks for select to anon, authenticated using (true);

-- app_users is intentionally inaccessible through PostgREST, including password_hash.
revoke all on public.app_users from anon, authenticated;
grant select, insert, update on public.app_users to authenticated;
-- No policies are defined for app_users: direct table access is denied by RLS.

drop policy if exists "own active session" on public.user_active_sessions;
create policy "own active session" on public.user_active_sessions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own task progress" on public.user_task_progress;
create policy "own task progress" on public.user_task_progress for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Expose only safe account fields through a view. The password_hash column is never selected.
create or replace view public.my_app_user
with (security_invoker = true) as
select id, login, display_name, created_at, updated_at
from public.app_users;
grant select on public.my_app_user to authenticated;

-- Authenticated users can only create/update their own safe account record.
create or replace function public.upsert_app_user(p_login text, p_display_name text)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_login is null or length(trim(p_login)) < 3 then raise exception 'Invalid login'; end if;
  insert into public.app_users(id, login, display_name)
  values (auth.uid(), lower(trim(p_login)), trim(p_display_name))
  on conflict (id) do update set login = excluded.login, display_name = excluded.display_name, updated_at = now();
end;
$$;
revoke all on function public.upsert_app_user(text,text) from public;
grant execute on function public.upsert_app_user(text,text) to authenticated;

-- Existing application tables from schema.sql keep their own-user policies.
