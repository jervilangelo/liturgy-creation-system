-- Admin Console: administrator identities, database-backed Service Leader and Scripture / Creed
-- Reader lists, historical name aliases and an audit log. Additive only: no existing table changes.
--
-- Access model
-- - Administrators are separate Supabase Auth users listed in workspace_admins (provisioned with
--   `npm run admin:provision`). The shared planning account is never an administrator.
-- - Every table here has RLS on. Administrators may read them; nobody may write them directly.
--   All changes go through the admin_* functions below, which check is_workspace_admin() and write
--   the audit row in the same transaction.
-- - The planning account reads only the active lists, through volunteer_lov(): names and roles,
--   never notes or the audit log.

create table public.workspace_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 120),
  created_at timestamptz not null default now()
);
alter table public.workspace_admins enable row level security;

create function public.is_workspace_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_admins where user_id = auth.uid())
$$;

create table public.workspace_volunteers (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 120 and display_name = btrim(display_name)),
  active boolean not null default true,
  display_order integer not null default 0,
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index workspace_volunteers_name on public.workspace_volunteers (lower(display_name));

create table public.workspace_volunteer_roles (
  volunteer_id uuid not null references public.workspace_volunteers (id) on delete cascade,
  role text not null check (role in ('scripture_reader', 'service_leader')),
  active boolean not null default true,
  eligible_from date,
  eligible_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (volunteer_id, role),
  constraint workspace_volunteer_roles_dates check (eligible_until is null or eligible_from is null or eligible_until >= eligible_from)
);

create table public.workspace_volunteer_aliases (
  id uuid primary key default gen_random_uuid(),
  volunteer_id uuid not null references public.workspace_volunteers (id) on delete cascade,
  alias text not null check (length(btrim(alias)) between 1 and 120),
  -- Lower case, no full stops, single spaces: "Ptr. Mark" and "ptr  mark" are one alias.
  normalized text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspace_volunteer_aliases_volunteer on public.workspace_volunteer_aliases (volunteer_id);

create table public.workspace_admin_audit_log (
  id bigint generated always as identity primary key,
  operation uuid not null default gen_random_uuid(),
  admin_id uuid,
  admin_label text,
  action text not null,
  target text,
  previous jsonb,
  updated jsonb,
  at timestamptz not null default now()
);
create index workspace_admin_audit_log_at on public.workspace_admin_audit_log (at desc);

alter table public.workspace_volunteers enable row level security;
alter table public.workspace_volunteer_roles enable row level security;
alter table public.workspace_volunteer_aliases enable row level security;
alter table public.workspace_admin_audit_log enable row level security;

-- Administrators read everything; there are no write policies on purpose.
create policy admins_read on public.workspace_admins for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_volunteers for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_volunteer_roles for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_volunteer_aliases for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_admin_audit_log for select to authenticated using ((select public.is_workspace_admin()));
revoke insert, update, delete, truncate on public.workspace_admins, public.workspace_volunteers, public.workspace_volunteer_roles,
  public.workspace_volunteer_aliases, public.workspace_admin_audit_log from anon, authenticated;

create function public.normalize_volunteer_name(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(replace(lower(coalesce(p, '')), '.', ''), '\s+', ' ', 'g'))
$$;

-- The active lists for Liturgy Planning, in dropdown order. Planning account or administrators only.
create function public.volunteer_lov() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_planning_account() or public.is_workspace_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'serviceLeader', coalesce((select jsonb_agg(jsonb_build_object('name', v.display_name, 'from', r.eligible_from, 'until', r.eligible_until) order by v.display_order, lower(v.display_name))
      from public.workspace_volunteers v join public.workspace_volunteer_roles r on r.volunteer_id = v.id
      where v.active and r.active and r.role = 'service_leader'), '[]'::jsonb),
    'scriptureReader', coalesce((select jsonb_agg(jsonb_build_object('name', v.display_name, 'from', r.eligible_from, 'until', r.eligible_until) order by v.display_order, lower(v.display_name))
      from public.workspace_volunteers v join public.workspace_volunteer_roles r on r.volunteer_id = v.id
      where v.active and r.active and r.role = 'scripture_reader'), '[]'::jsonb));
end
$$;

create function public.admin_guard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_label text;
begin
  select label into v_label from public.workspace_admins where user_id = auth.uid();
  if v_label is null then raise exception 'Administrator access required' using errcode = '42501'; end if;
  return jsonb_build_object('id', auth.uid(), 'label', v_label);
end
$$;

create function public.admin_audit(p_action text, p_target text, p_previous jsonb, p_updated jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_admin jsonb := public.admin_guard();
begin
  insert into public.workspace_admin_audit_log (admin_id, admin_label, action, target, previous, updated)
  values ((v_admin ->> 'id')::uuid, v_admin ->> 'label', p_action, p_target, p_previous, p_updated);
end
$$;

create function public.admin_volunteer_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'name', v.display_name, 'active', v.active, 'order', v.display_order, 'notes', v.notes,
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', r.role, 'active', r.active, 'from', r.eligible_from, 'until', r.eligible_until) order by r.role)
      from public.workspace_volunteer_roles r where r.volunteer_id = v.id), '[]'::jsonb))
  from public.workspace_volunteers v where v.id = p_id
$$;

-- Creates or updates one person and their role memberships.
-- p: {id?, name, active, order, notes, roles: [{role, active, from, until}]}
create function public.admin_save_volunteer(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_name text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_before jsonb;
  v_old_name text;
  v_role jsonb;
begin
  perform public.admin_guard();
  if length(v_name) not between 1 and 120 then raise exception 'Enter a name of up to 120 characters.' using errcode = '22023'; end if;
  if exists (select 1 from public.workspace_volunteers where lower(display_name) = lower(v_name) and id is distinct from v_id) then
    raise exception 'Someone named "%" is already listed.', v_name using errcode = '23505';
  end if;
  if exists (select 1 from public.workspace_volunteer_aliases where normalized = public.normalize_volunteer_name(v_name) and volunteer_id is distinct from v_id) then
    raise exception '"%" is already a historical name of another person.', v_name using errcode = '23505';
  end if;
  if v_id is null then
    insert into public.workspace_volunteers (display_name, active, display_order, notes)
    values (v_name, coalesce((p ->> 'active')::boolean, true),
      coalesce((p ->> 'order')::integer, (select coalesce(max(display_order), 0) + 10 from public.workspace_volunteers)), nullif(btrim(coalesce(p ->> 'notes', '')), ''))
    returning id into v_id;
  else
    v_before := public.admin_volunteer_json(v_id);
    if v_before is null then raise exception 'That person no longer exists.' using errcode = 'P0002'; end if;
    v_old_name := v_before ->> 'name';
    update public.workspace_volunteers set display_name = v_name, active = coalesce((p ->> 'active')::boolean, active),
      display_order = coalesce((p ->> 'order')::integer, display_order), notes = nullif(btrim(coalesce(p ->> 'notes', '')), ''), updated_at = now()
    where id = v_id;
    if v_old_name <> v_name then
      -- The old name stays matched in the historical schedule, and declared unavailability follows the person.
      insert into public.workspace_volunteer_aliases (volunteer_id, alias, normalized)
      values (v_id, v_old_name, public.normalize_volunteer_name(v_old_name)) on conflict (normalized) do nothing;
      update public.member_unavailability set member = v_name where member = v_old_name;
    end if;
  end if;
  for v_role in select * from jsonb_array_elements(coalesce(p -> 'roles', '[]'::jsonb)) loop
    if (v_role ->> 'role') not in ('scripture_reader', 'service_leader') then raise exception 'Unknown role.' using errcode = '22023'; end if;
    insert into public.workspace_volunteer_roles (volunteer_id, role, active, eligible_from, eligible_until)
    values (v_id, v_role ->> 'role', coalesce((v_role ->> 'active')::boolean, true), nullif(v_role ->> 'from', '')::date, nullif(v_role ->> 'until', '')::date)
    on conflict (volunteer_id, role) do update set active = excluded.active, eligible_from = excluded.eligible_from,
      eligible_until = excluded.eligible_until, updated_at = now();
  end loop;
  perform public.admin_audit(case when v_before is null then 'volunteer.create' else 'volunteer.update' end, v_name, v_before, public.admin_volunteer_json(v_id));
  return public.admin_volunteer_json(v_id);
end
$$;

create function public.admin_set_volunteer_active(p_id uuid, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_before jsonb := public.admin_volunteer_json(p_id);
begin
  perform public.admin_guard();
  if v_before is null then raise exception 'That person no longer exists.' using errcode = 'P0002'; end if;
  update public.workspace_volunteers set active = p_active, updated_at = now() where id = p_id;
  perform public.admin_audit(case when p_active then 'volunteer.activate' else 'volunteer.deactivate' end, v_before ->> 'name', v_before, public.admin_volunteer_json(p_id));
  return public.admin_volunteer_json(p_id);
end
$$;

-- p_ids in the order the dropdowns should show them.
create function public.admin_reorder_volunteers(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before jsonb;
begin
  perform public.admin_guard();
  select jsonb_agg(jsonb_build_object('id', id, 'order', display_order) order by display_order) into v_before from public.workspace_volunteers where id = any (p_ids);
  update public.workspace_volunteers v set display_order = o.n * 10, updated_at = now()
  from unnest(p_ids) with ordinality as o (id, n) where v.id = o.id;
  perform public.admin_audit('volunteer.reorder', null, v_before,
    (select jsonb_agg(jsonb_build_object('id', id, 'order', display_order) order by display_order) from public.workspace_volunteers where id = any (p_ids)));
end
$$;

create function public.admin_add_alias(p_volunteer uuid, p_alias text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_alias text := btrim(regexp_replace(coalesce(p_alias, ''), '\s+', ' ', 'g'));
  v_norm text := public.normalize_volunteer_name(p_alias);
  v_owner text;
  v_row public.workspace_volunteer_aliases;
begin
  perform public.admin_guard();
  if v_norm = '' then raise exception 'Enter the historical name.' using errcode = '22023'; end if;
  if not exists (select 1 from public.workspace_volunteers where id = p_volunteer) then raise exception 'That person no longer exists.' using errcode = 'P0002'; end if;
  select v.display_name into v_owner from public.workspace_volunteer_aliases a join public.workspace_volunteers v on v.id = a.volunteer_id
  where a.normalized = v_norm and a.volunteer_id <> p_volunteer;
  if v_owner is not null then raise exception '"%" already belongs to %.', v_alias, v_owner using errcode = '23505'; end if;
  select display_name into v_owner from public.workspace_volunteers where public.normalize_volunteer_name(display_name) = v_norm and id <> p_volunteer;
  if v_owner is not null then raise exception '"%" is the current name of %.', v_alias, v_owner using errcode = '23505'; end if;
  insert into public.workspace_volunteer_aliases (volunteer_id, alias, normalized) values (p_volunteer, v_alias, v_norm)
  on conflict (normalized) do update set alias = excluded.alias, updated_at = now() returning * into v_row;
  perform public.admin_audit('alias.add', (select display_name from public.workspace_volunteers where id = p_volunteer), null, to_jsonb(v_alias));
  return to_jsonb(v_row);
end
$$;

create function public.admin_remove_alias(p_alias uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_row public.workspace_volunteer_aliases;
begin
  perform public.admin_guard();
  delete from public.workspace_volunteer_aliases where id = p_alias returning * into v_row;
  if v_row.id is not null then
    perform public.admin_audit('alias.remove', (select display_name from public.workspace_volunteers where id = v_row.volunteer_id), to_jsonb(v_row.alias), null);
  end if;
end
$$;

revoke all on function public.admin_audit(text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.admin_volunteer_json(uuid) from public, anon, authenticated;
revoke all on function public.normalize_volunteer_name(text) from anon;
revoke all on function public.is_workspace_admin() from public, anon;
revoke all on function public.volunteer_lov() from public, anon;
revoke all on function public.admin_guard() from public, anon;
revoke all on function public.admin_save_volunteer(jsonb) from public, anon;
revoke all on function public.admin_set_volunteer_active(uuid, boolean) from public, anon;
revoke all on function public.admin_reorder_volunteers(uuid[]) from public, anon;
revoke all on function public.admin_add_alias(uuid, text) from public, anon;
revoke all on function public.admin_remove_alias(uuid) from public, anon;
grant execute on function public.is_workspace_admin(), public.volunteer_lov(), public.admin_guard(),
  public.admin_save_volunteer(jsonb), public.admin_set_volunteer_active(uuid, boolean), public.admin_reorder_volunteers(uuid[]),
  public.admin_add_alias(uuid, text), public.admin_remove_alias(uuid) to authenticated;

-- Administrators may read declared unavailability for the upcoming-assignment warnings (read only).
create policy unavailability_admin_read on public.member_unavailability for select to authenticated using ((select public.is_workspace_admin()));

-- The lists as they were in src/config/assignments.ts, in their dropdown order. Idempotent: a
-- name that already exists is left as the administrators set it.
create temporary table admin_console_seed (name text, role text, n integer);
insert into admin_console_seed values
  ('Bro. Eder Gayondato', 'service_leader', 10), ('Deacon John Paul Tolin', 'service_leader', 20),
  ('Deacon Angelo Kabigting', 'service_leader', 30), ('Pastor Roseman Natunay', 'service_leader', 40),
  ('Pastor Mark Casas', 'service_leader', 50),
  ('Bro. Jervil Angelo De Leon', 'scripture_reader', 60), ('Bro. Joshua Valientes', 'scripture_reader', 70),
  ('Bro. Abbey Chavez', 'scripture_reader', 80), ('Bro. Elbert Lloveras', 'scripture_reader', 90);
insert into public.workspace_volunteers (display_name, display_order)
select name, min(n) from admin_console_seed s
where not exists (select 1 from public.workspace_volunteers v where lower(v.display_name) = lower(s.name))
group by name;
insert into public.workspace_volunteer_roles (volunteer_id, role)
select v.id, s.role from admin_console_seed s join public.workspace_volunteers v on lower(v.display_name) = lower(s.name)
on conflict (volunteer_id, role) do nothing;
drop table admin_console_seed;
