-- Planner profiles with private avatars, manageable login accounts, and preferred song recordings.
-- Additive: no ministry table changes. Safe to run again.
--
-- Login accounts and planner profiles stay separate:
-- - a login account (Supabase Auth user) decides who may sign in, and whether it is a workspace
--   account (workspace_accounts) or an administrator (workspace_admins);
-- - a planner profile is the self-declared "Who is planning?" identity shown in presence. It never
--   grants access, and creating one never creates the other.
--
-- Rollback: restore is_planning_account() to its email-only body (below, in the comment beside it)
-- and drop the new tables, functions, policies and the planner-avatars bucket. The shared planning
-- account keeps working throughout, because it is accepted by email as before.

-- ---------------------------------------------------------------- login accounts
create table if not exists public.workspace_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists workspace_accounts_email on public.workspace_accounts (lower(email));
alter table public.workspace_accounts enable row level security;
revoke all on public.workspace_accounts from anon, authenticated;

alter table public.workspace_admins add column if not exists active boolean not null default true;

-- The shared account becomes a managed account, so it can be deactivated or have its password
-- changed from the console like any other.
insert into public.workspace_accounts (user_id, email, created_by)
select id, email, 'migration' from auth.users where lower(email) = 'eccmplanning@eccm-liturgy.invalid'
on conflict (user_id) do nothing;

-- Previously: select coalesce(auth.jwt() ->> 'email', '') = 'eccmplanning@eccm-liturgy.invalid'
-- Now: an active workspace account, or the shared account when it isn't listed (so the policies
-- keep working before and after the row above exists).
create or replace function public.is_planning_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_accounts a where a.user_id = auth.uid() and a.active)
    or (lower(coalesce(auth.jwt() ->> 'email', '')) = 'eccmplanning@eccm-liturgy.invalid'
        and not exists (select 1 from public.workspace_accounts a where lower(a.email) = 'eccmplanning@eccm-liturgy.invalid'))
$$;

create or replace function public.is_workspace_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_admins where user_id = auth.uid() and active)
$$;

create or replace function public.admin_guard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_label text;
begin
  select label into v_label from public.workspace_admins where user_id = auth.uid() and active;
  if v_label is null then raise exception 'Administrator access required' using errcode = '42501'; end if;
  return jsonb_build_object('id', auth.uid(), 'label', v_label);
end
$$;

-- Server-only (service role): the account list, account rows, audit and session revocation.
create or replace function public.account_registry() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'workspace', coalesce((select jsonb_agg(jsonb_build_object('id', user_id, 'email', email, 'active', active, 'createdBy', created_by)) from public.workspace_accounts), '[]'::jsonb),
    'admins', coalesce((select jsonb_agg(jsonb_build_object('id', user_id, 'label', label, 'active', active)) from public.workspace_admins), '[]'::jsonb))
$$;

create or replace function public.account_upsert(p_user uuid, p_email text, p_kind text, p_active boolean, p_by text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_kind = 'admin' then
    if not p_active and (select count(*) from public.workspace_admins where active and user_id <> p_user) = 0 then
      raise exception 'The last active administrator cannot be deactivated.' using errcode = '42501';
    end if;
    insert into public.workspace_admins (user_id, label, active) values (p_user, p_email, p_active)
    on conflict (user_id) do update set active = excluded.active;
  else
    insert into public.workspace_accounts (user_id, email, active, created_by) values (p_user, p_email, p_active, p_by)
    on conflict (user_id) do update set active = excluded.active, updated_at = now();
  end if;
end
$$;

create or replace function public.account_audit(p_admin uuid, p_label text, p_action text, p_target text, p_updated jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.workspace_admin_audit_log (admin_id, admin_label, action, target, previous, updated)
  values (p_admin, p_label, p_action, p_target, null, p_updated)
$$;

-- Ends every session of a user (refresh tokens can no longer be exchanged). Access tokens already
-- issued expire on their own within the JWT lifetime; deactivated accounts lose data access at once
-- because is_planning_account() / is_workspace_admin() read the active flags.
create or replace function public.account_revoke_sessions(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from auth.sessions where user_id = p_user;
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function public.account_registry() from public, anon, authenticated;
revoke all on function public.account_upsert(uuid, text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.account_audit(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.account_revoke_sessions(uuid) from public, anon, authenticated;
grant execute on function public.account_registry() to service_role;
grant execute on function public.account_upsert(uuid, text, text, boolean, text) to service_role;
grant execute on function public.account_audit(uuid, text, text, text, jsonb) to service_role;
grant execute on function public.account_revoke_sessions(uuid) to service_role;

-- ---------------------------------------------------------------- planner profiles
create table if not exists public.planner_profiles (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 40 and display_name = btrim(display_name)),
  avatar_path text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-z-]+\.(webp|jpg|png)$'),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists planner_profiles_name on public.planner_profiles (lower(display_name));
alter table public.planner_profiles enable row level security;
revoke all on public.planner_profiles from anon, authenticated;
grant select on public.planner_profiles to authenticated;
drop policy if exists "workspace and admins read planner profiles" on public.planner_profiles;
create policy "workspace and admins read planner profiles" on public.planner_profiles for select to authenticated
  using (public.is_planning_account() or public.is_workspace_admin());

-- The names that were hardcoded in src/collab/identity.ts, in the same order.
insert into public.planner_profiles (display_name, display_order)
select n, o * 10 from unnest(array['Pastor Kim', 'Pastor Mark', 'Pastor Roseman', 'Jherwin', 'Joshua', 'Jervil', 'Abbey', 'Elbert', 'Eder', 'JP', 'Angelo', 'Errol']) with ordinality as t(n, o)
where not exists (select 1 from public.planner_profiles p where lower(p.display_name) = lower(t.n));

create or replace function public.planner_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', display_name, 'avatar', avatar_path, 'active', is_active, 'order', display_order, 'updatedAt', updated_at)
  from public.planner_profiles where id = p_id
$$;

create or replace function public.admin_save_planner(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_name text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_before jsonb;
begin
  perform public.admin_guard();
  if length(v_name) not between 1 and 40 then raise exception 'Enter a name of up to 40 characters.' using errcode = '22023'; end if;
  if lower(v_name) = 'other' then raise exception '"Other" is reserved for typing a name.' using errcode = '22023'; end if;
  if exists (select 1 from public.planner_profiles where lower(display_name) = lower(v_name) and id is distinct from v_id) then
    raise exception 'A planner named "%" already exists.', v_name using errcode = '23505';
  end if;
  if v_id is null then
    insert into public.planner_profiles (display_name, display_order, is_active)
    values (v_name, (select coalesce(max(display_order), 0) + 10 from public.planner_profiles), coalesce((p ->> 'active')::boolean, true))
    returning id into v_id;
    perform public.admin_audit('planner.create', v_name, null, public.planner_json(v_id));
  else
    v_before := public.planner_json(v_id);
    if v_before is null then raise exception 'That planner no longer exists.' using errcode = 'P0002'; end if;
    update public.planner_profiles set display_name = v_name, is_active = coalesce((p ->> 'active')::boolean, is_active), updated_at = now() where id = v_id;
    perform public.admin_audit(case when (v_before ->> 'active')::boolean is distinct from coalesce((p ->> 'active')::boolean, (v_before ->> 'active')::boolean)
      then case when (p ->> 'active')::boolean then 'planner.activate' else 'planner.deactivate' end else 'planner.update' end, v_name, v_before, public.planner_json(v_id));
  end if;
  return public.planner_json(v_id);
end
$$;

create or replace function public.admin_reorder_planners(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_guard();
  update public.planner_profiles p set display_order = o.n * 10, updated_at = now()
  from unnest(p_ids) with ordinality as o(id, n) where p.id = o.id;
  perform public.admin_audit('planner.reorder', null, null, to_jsonb(p_ids));
end
$$;

-- Records a new avatar (already uploaded) or its removal; returns the path that is no longer used.
create or replace function public.admin_set_planner_avatar(p_id uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_old text; v_name text;
begin
  perform public.admin_guard();
  if p_path is not null and split_part(p_path, '/', 1) <> p_id::text then raise exception 'Invalid picture path.' using errcode = '22023'; end if;
  select avatar_path, display_name into v_old, v_name from public.planner_profiles where id = p_id for update;
  if v_name is null then raise exception 'That planner no longer exists.' using errcode = 'P0002'; end if;
  update public.planner_profiles set avatar_path = p_path, updated_at = now() where id = p_id;
  perform public.admin_audit(case when p_path is null then 'planner.picture.remove' when v_old is null then 'planner.picture.upload' else 'planner.picture.replace' end,
    v_name, jsonb_build_object('picture', v_old is not null), jsonb_build_object('picture', p_path is not null));
  return case when v_old is distinct from p_path then v_old end;
end
$$;

revoke all on function public.planner_json(uuid) from public, anon;
revoke all on function public.admin_save_planner(jsonb) from public, anon;
revoke all on function public.admin_reorder_planners(uuid[]) from public, anon;
revoke all on function public.admin_set_planner_avatar(uuid, text) from public, anon;
grant execute on function public.admin_save_planner(jsonb) to authenticated;
grant execute on function public.admin_reorder_planners(uuid[]) to authenticated;
grant execute on function public.admin_set_planner_avatar(uuid, text) to authenticated;

-- Private avatar bucket: administrators write; the workspace and administrators read (signed URLs).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('planner-avatars', 'planner-avatars', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    drop policy if exists "workspace reads planner avatars" on storage.objects;
    create policy "workspace reads planner avatars" on storage.objects for select to authenticated
      using (bucket_id = 'planner-avatars' and (public.is_planning_account() or public.is_workspace_admin()));
    drop policy if exists "admins upload planner avatars" on storage.objects;
    create policy "admins upload planner avatars" on storage.objects for insert to authenticated
      with check (bucket_id = 'planner-avatars' and public.is_workspace_admin());
    drop policy if exists "admins replace planner avatars" on storage.objects;
    create policy "admins replace planner avatars" on storage.objects for update to authenticated
      using (bucket_id = 'planner-avatars' and public.is_workspace_admin());
    drop policy if exists "admins remove planner avatars" on storage.objects;
    create policy "admins remove planner avatars" on storage.objects for delete to authenticated
      using (bucket_id = 'planner-avatars' and public.is_workspace_admin());
  end if;
  -- Profile changes reach open workspaces at once (RLS still applies to Realtime).
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'planner_profiles') then
    alter publication supabase_realtime add table public.planner_profiles;
  end if;
end
$$;

-- ---------------------------------------------------------------- preferred song recordings
-- Only a YouTube video ID per song, with its title and channel for display. Titles and channel
-- names are refreshed from YouTube when older than 30 days; no media is stored.
create table if not exists public.song_recordings (
  song_key text primary key check (length(song_key) between 1 and 200),
  song_title text not null check (length(song_title) between 1 and 200),
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  video_title text check (video_title is null or length(video_title) <= 300),
  channel_title text check (channel_title is null or length(channel_title) <= 200),
  updated_by text check (updated_by is null or length(updated_by) <= 40),
  updated_at timestamptz not null default now()
);
alter table public.song_recordings enable row level security;
revoke all on public.song_recordings from anon, authenticated;
grant select, insert, update, delete on public.song_recordings to authenticated;
drop policy if exists "planning reads recordings" on public.song_recordings;
create policy "planning reads recordings" on public.song_recordings for select to authenticated using (public.is_planning_account() or public.is_workspace_admin());
drop policy if exists "planning saves recordings" on public.song_recordings;
create policy "planning saves recordings" on public.song_recordings for insert to authenticated with check (public.is_planning_account());
drop policy if exists "planning updates recordings" on public.song_recordings;
create policy "planning updates recordings" on public.song_recordings for update to authenticated using (public.is_planning_account()) with check (public.is_planning_account());
drop policy if exists "planning removes recordings" on public.song_recordings;
create policy "planning removes recordings" on public.song_recordings for delete to authenticated using (public.is_planning_account());
