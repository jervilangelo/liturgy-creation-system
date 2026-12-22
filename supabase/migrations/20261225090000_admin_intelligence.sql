-- Admin Console expansion: every person dropdown in the database, integration health and
-- synchronization records, security events, incidents, durable rate-limit counters and
-- temporary restrictions. Additive only: existing tables keep their rows.
--
-- Access: administrators read through RLS; nobody writes directly. The server records events
-- with its secret key through the monitor_*/security_* functions; administrators change things
-- through admin_* functions that check admin_guard() and write the audit log.

-- ---- 1. All person lists on the volunteer identity ----

alter table public.workspace_volunteer_roles drop constraint if exists workspace_volunteer_roles_role_check;
alter table public.workspace_volunteer_roles add constraint workspace_volunteer_roles_role_check
  check (role in ('scripture_reader', 'service_leader', 'preacher', 'music_lead', 'pastoral_prayer', 'communion_fencing', 'exhortation'));
-- A role can show a person under a different label (the Exhortation list says "Deacon JP Tolin"),
-- and each list keeps its own order.
alter table public.workspace_volunteer_roles add column if not exists display_label text check (display_label is null or length(btrim(display_label)) between 1 and 120);
alter table public.workspace_volunteer_roles add column if not exists display_order integer;

create or replace function public.volunteer_lov() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb := '{}'::jsonb;
  v_role text;
  v_key text;
begin
  if not (public.is_planning_account() or public.is_workspace_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  foreach v_role in array array['service_leader', 'scripture_reader', 'preacher', 'music_lead', 'pastoral_prayer', 'communion_fencing', 'exhortation'] loop
    v_key := case v_role when 'service_leader' then 'serviceLeader' when 'scripture_reader' then 'scriptureReader' when 'music_lead' then 'musicLead'
      when 'pastoral_prayer' then 'pastoralPrayer' when 'communion_fencing' then 'communionFencing' else v_role end;
    v_out := v_out || jsonb_build_object(v_key, coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(r.display_label, v.display_name), 'from', r.eligible_from, 'until', r.eligible_until)
        order by coalesce(r.display_order, v.display_order), lower(coalesce(r.display_label, v.display_name)))
      from public.workspace_volunteers v join public.workspace_volunteer_roles r on r.volunteer_id = v.id
      where v.active and r.active and r.role = v_role), '[]'::jsonb));
  end loop;
  return v_out;
end
$$;

create or replace function public.admin_volunteer_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'name', v.display_name, 'active', v.active, 'order', v.display_order, 'notes', v.notes,
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', r.role, 'active', r.active, 'from', r.eligible_from, 'until', r.eligible_until, 'label', r.display_label, 'order', r.display_order) order by r.role)
      from public.workspace_volunteer_roles r where r.volunteer_id = v.id), '[]'::jsonb))
  from public.workspace_volunteers v where v.id = p_id
$$;

-- Same as before, for all seven roles, with an optional per-role label.
create or replace function public.admin_save_volunteer(p jsonb) returns jsonb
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
      insert into public.workspace_volunteer_aliases (volunteer_id, alias, normalized)
      values (v_id, v_old_name, public.normalize_volunteer_name(v_old_name)) on conflict (normalized) do nothing;
      update public.member_unavailability set member = v_name where member = v_old_name;
    end if;
  end if;
  for v_role in select * from jsonb_array_elements(coalesce(p -> 'roles', '[]'::jsonb)) loop
    if (v_role ->> 'role') not in ('scripture_reader', 'service_leader', 'preacher', 'music_lead', 'pastoral_prayer', 'communion_fencing', 'exhortation') then
      raise exception 'Unknown role.' using errcode = '22023';
    end if;
    insert into public.workspace_volunteer_roles (volunteer_id, role, active, eligible_from, eligible_until, display_label)
    values (v_id, v_role ->> 'role', coalesce((v_role ->> 'active')::boolean, true), nullif(v_role ->> 'from', '')::date, nullif(v_role ->> 'until', '')::date,
      nullif(btrim(coalesce(v_role ->> 'label', '')), ''))
    on conflict (volunteer_id, role) do update set active = excluded.active, eligible_from = excluded.eligible_from,
      eligible_until = excluded.eligible_until, display_label = excluded.display_label, updated_at = now();
  end loop;
  perform public.admin_audit(case when v_before is null then 'volunteer.create' else 'volunteer.update' end, v_name, v_before, public.admin_volunteer_json(v_id));
  return public.admin_volunteer_json(v_id);
end
$$;

-- One list's order (people in the order given), without touching other lists.
create function public.admin_reorder_role(p_role text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before jsonb;
begin
  perform public.admin_guard();
  select jsonb_agg(jsonb_build_object('id', volunteer_id, 'order', display_order) order by display_order) into v_before
  from public.workspace_volunteer_roles where role = p_role and volunteer_id = any (p_ids);
  update public.workspace_volunteer_roles r set display_order = o.n * 10, updated_at = now()
  from unnest(p_ids) with ordinality as o (id, n) where r.volunteer_id = o.id and r.role = p_role;
  perform public.admin_audit('lov.reorder', p_role, v_before,
    (select jsonb_agg(jsonb_build_object('id', volunteer_id, 'order', display_order) order by display_order) from public.workspace_volunteer_roles where role = p_role and volunteer_id = any (p_ids)));
end
$$;
revoke all on function public.admin_reorder_role(text, uuid[]) from public, anon;
grant execute on function public.admin_reorder_role(text, uuid[]) to authenticated;

-- The other person lists as they were in src/config/assignments.ts, exact names and order.
-- Idempotent: existing people and memberships are left as the administrators set them.
create temporary table lov_seed (name text, role text, n integer, label text);
insert into lov_seed values
  ('Bro. Jherwin Gadaingan', 'music_lead', 10, null), ('Bro. Joshua Valientes', 'music_lead', 20, null), ('Bro. Eder Gayondato', 'music_lead', 30, null),
  ('Pastor Roseman Natunay', 'pastoral_prayer', 10, null), ('Pastor Mark Casas', 'pastoral_prayer', 20, null), ('Pastor Kim Castardo', 'pastoral_prayer', 30, null),
  ('Pastor Roseman Natunay', 'communion_fencing', 10, null), ('Pastor Mark Casas', 'communion_fencing', 20, null), ('Pastor Kim Castardo', 'communion_fencing', 30, null),
  ('Pastor Kim Castardo', 'preacher', 10, null), ('Pastor Mark Casas', 'preacher', 20, null), ('Pastor Roseman Natunay', 'preacher', 30, null),
  ('Bro. Jherwin Gadaingan', 'exhortation', 10, null), ('Bro. Joshua Valientes', 'exhortation', 20, null), ('Bro. Abbey Valientes', 'exhortation', 30, null),
  ('Deacon Angelo Kabigting', 'exhortation', 40, null), ('Bro. Jervil Angelo De Leon', 'exhortation', 50, null), ('Deacon John Paul Tolin', 'exhortation', 60, 'Deacon JP Tolin');
insert into public.workspace_volunteers (display_name, display_order)
select s.name, (select coalesce(max(display_order), 0) from public.workspace_volunteers) + 10 * row_number() over (order by min(s.n), s.name)
from lov_seed s
where not exists (select 1 from public.workspace_volunteers v where lower(v.display_name) = lower(s.name))
group by s.name;
insert into public.workspace_volunteer_roles (volunteer_id, role, display_order, display_label)
select v.id, s.role, s.n, s.label from lov_seed s join public.workspace_volunteers v on lower(v.display_name) = lower(s.name)
on conflict (volunteer_id, role) do nothing;
drop table lov_seed;

-- ---- 2. Monitoring ----

create table public.workspace_health_checks (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  integration text not null check (length(integration) <= 60),
  status text not null check (status in ('operational', 'degraded', 'unavailable', 'not_configured')),
  latency_ms integer,
  detail text check (detail is null or length(detail) <= 300),
  trigger text not null default 'manual' check (trigger in ('manual', 'application'))
);
create index workspace_health_checks_at on public.workspace_health_checks (integration, at desc);

create table public.workspace_sync_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  operation text not null check (length(operation) <= 60),
  source text not null check (length(source) <= 80),
  destination text not null check (length(destination) <= 80),
  status text not null check (status in ('succeeded', 'failed')),
  duration_ms integer,
  detail text check (detail is null or length(detail) <= 300),
  correlation text check (correlation is null or length(correlation) <= 80),
  retries integer not null default 0
);
create index workspace_sync_events_at on public.workspace_sync_events (at desc);

-- One row per client, kind and minute: repeated requests are counted, not stored one by one.
create table public.workspace_security_events (
  id bigint generated always as identity primary key,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  bucket timestamptz not null,
  category text not null check (category in ('authentication', 'authorization', 'automated', 'protection')),
  kind text not null check (length(kind) <= 60),
  severity text not null default 'info' check (severity in ('info', 'low', 'medium', 'high')),
  confidence text check (confidence is null or confidence in ('informational', 'low', 'medium', 'high')),
  client_key text not null check (length(client_key) = 64),
  client_mask text not null check (length(client_mask) <= 60),
  user_agent text check (user_agent is null or length(user_agent) <= 160),
  method text check (method is null or length(method) <= 10),
  path text not null default '' check (length(path) <= 120),
  status integer,
  count integer not null default 1,
  reason text check (reason is null or length(reason) <= 300),
  action text not null default 'allowed' check (action in ('allowed', 'rate-limited', 'blocked', 'observed', 'restricted')),
  account text check (account is null or length(account) <= 120),
  incident_id bigint,
  reviewed boolean not null default false,
  unique (client_key, kind, path, bucket)
);
create index workspace_security_events_last on public.workspace_security_events (last_at desc);
create index workspace_security_events_client on public.workspace_security_events (client_key, last_at desc);

create table public.workspace_security_incidents (
  id bigint generated always as identity primary key,
  opened_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  kind text not null,
  severity text not null check (severity in ('low', 'medium', 'high')),
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  client_key text not null,
  client_mask text not null,
  summary text not null,
  events integer not null default 1,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  reviewed_by text,
  reviewed_at timestamptz
);
create index workspace_security_incidents_open on public.workspace_security_incidents (status, last_at desc);

-- Durable per-client counters across serverless instances (one row per client and minute).
create table public.workspace_rate_limit_state (
  client_key text not null,
  bucket timestamptz not null,
  requests integer not null default 0,
  unauthorized integer not null default 0,
  limited integer not null default 0,
  admin_denied integer not null default 0,
  primary key (client_key, bucket)
);

create table public.workspace_security_restrictions (
  id bigint generated always as identity primary key,
  client_key text not null check (length(client_key) = 64),
  client_mask text not null,
  reason text not null check (length(btrim(reason)) between 1 and 300),
  source text not null default 'manual' check (source in ('manual', 'automatic')),
  created_at timestamptz not null default now(),
  created_by text,
  expires_at timestamptz not null,
  lifted_at timestamptz,
  lifted_by text,
  constraint workspace_security_restrictions_window check (expires_at > created_at and expires_at <= created_at + interval '7 days')
);
create index workspace_security_restrictions_active on public.workspace_security_restrictions (client_key, expires_at) where lifted_at is null;

alter table public.workspace_health_checks enable row level security;
alter table public.workspace_sync_events enable row level security;
alter table public.workspace_security_events enable row level security;
alter table public.workspace_security_incidents enable row level security;
alter table public.workspace_rate_limit_state enable row level security;
alter table public.workspace_security_restrictions enable row level security;
create policy admins_read on public.workspace_health_checks for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_sync_events for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_security_events for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_security_incidents for select to authenticated using ((select public.is_workspace_admin()));
create policy admins_read on public.workspace_security_restrictions for select to authenticated using ((select public.is_workspace_admin()));
revoke insert, update, delete, truncate on public.workspace_health_checks, public.workspace_sync_events, public.workspace_security_events,
  public.workspace_security_incidents, public.workspace_rate_limit_state, public.workspace_security_restrictions from anon, authenticated;
revoke select on public.workspace_rate_limit_state from anon, authenticated;

-- Bounded cleanup, run as events arrive: health 30 days, sync 90, security 90, counters 1 day,
-- lifted or expired restrictions 90, resolved incidents 90, admin audit 365.
create function public.monitor_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from public.workspace_health_checks where ctid in (select ctid from public.workspace_health_checks where at < now() - interval '30 days' limit 200);
  delete from public.workspace_sync_events where ctid in (select ctid from public.workspace_sync_events where at < now() - interval '90 days' limit 200);
  delete from public.workspace_security_events where ctid in (select ctid from public.workspace_security_events where last_at < now() - interval '90 days' limit 500);
  delete from public.workspace_rate_limit_state where ctid in (select ctid from public.workspace_rate_limit_state where bucket < now() - interval '1 day' limit 500);
  delete from public.workspace_security_restrictions where ctid in (select ctid from public.workspace_security_restrictions where coalesce(lifted_at, expires_at) < now() - interval '90 days' limit 100);
  delete from public.workspace_security_incidents where ctid in (select ctid from public.workspace_security_incidents where status = 'resolved' and last_at < now() - interval '90 days' limit 100);
  delete from public.workspace_admin_audit_log where ctid in (select ctid from public.workspace_admin_audit_log where at < now() - interval '365 days' limit 100);
$$;

create function public.monitor_record_health(p_integration text, p_status text, p_latency integer, p_detail text, p_trigger text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspace_health_checks (integration, status, latency_ms, detail, trigger)
  values (left(p_integration, 60), p_status, p_latency, left(p_detail, 300), coalesce(p_trigger, 'manual'));
  perform public.monitor_cleanup();
end
$$;

create function public.monitor_record_sync(p_operation text, p_source text, p_destination text, p_status text, p_duration integer, p_detail text, p_correlation text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspace_sync_events (operation, source, destination, status, duration_ms, detail, correlation)
  values (left(p_operation, 60), left(p_source, 80), left(p_destination, 80), p_status, p_duration, left(p_detail, 300), left(p_correlation, 80));
  perform public.monitor_cleanup();
end
$$;

-- Records one observed request and applies the detection rules (observation mode: rules raise
-- incidents and never block). Returns the active restriction for this client, if any.
-- p: {client, mask, kind, category, severity, path, method, status, ua, account, reason, action, signal}
--   signal: request | unauthorized | limited | admin_denied | none
create function public.security_observe(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_bucket timestamptz := date_trunc('minute', clock_timestamp());
  v_client text := p ->> 'client';
  v_signal text := coalesce(p ->> 'signal', 'none');
  v_state public.workspace_rate_limit_state;
  v_admin_10m integer;
  v_restriction public.workspace_security_restrictions;
  v_rule text;
  v_severity text;
  v_conf text;
  v_incident bigint;
begin
  if v_client !~ '^[0-9a-f]{64}$' then raise exception 'invalid client' using errcode = '22023'; end if;
  if (p ->> 'kind') is not null then
    insert into public.workspace_security_events (bucket, category, kind, severity, confidence, client_key, client_mask, user_agent, method, path, status, reason, action, account)
    values (v_bucket, p ->> 'category', left(p ->> 'kind', 60), coalesce(p ->> 'severity', 'info'), p ->> 'confidence', v_client, left(p ->> 'mask', 60),
      left(p ->> 'ua', 160), left(p ->> 'method', 10), coalesce(left(p ->> 'path', 120), ''), (p ->> 'status')::integer, left(p ->> 'reason', 300), coalesce(p ->> 'action', 'allowed'), left(p ->> 'account', 120))
    on conflict (client_key, kind, path, bucket) do update set count = public.workspace_security_events.count + 1, last_at = v_now,
      status = excluded.status, action = excluded.action;
  end if;
  if v_signal <> 'none' then
    insert into public.workspace_rate_limit_state (client_key, bucket, requests, unauthorized, limited, admin_denied)
    values (v_client, v_bucket, (v_signal = 'request')::int, (v_signal = 'unauthorized')::int, (v_signal = 'limited')::int, (v_signal = 'admin_denied')::int)
    on conflict (client_key, bucket) do update set requests = public.workspace_rate_limit_state.requests + (v_signal = 'request')::int,
      unauthorized = public.workspace_rate_limit_state.unauthorized + (v_signal = 'unauthorized')::int,
      limited = public.workspace_rate_limit_state.limited + (v_signal = 'limited')::int,
      admin_denied = public.workspace_rate_limit_state.admin_denied + (v_signal = 'admin_denied')::int
    returning * into v_state;
    select coalesce(sum(admin_denied), 0) into v_admin_10m from public.workspace_rate_limit_state where client_key = v_client and bucket > v_bucket - interval '10 minutes';
    -- Detection rules (thresholds per client per minute unless stated).
    v_rule := case
      when v_admin_10m >= 5 then 'Repeated unauthorized administrative access (5 or more in 10 minutes)'
      when v_state.requests >= 300 then 'Very high request rate to protected endpoints (300 or more in a minute)'
      when v_state.unauthorized >= 20 then 'Many unauthorized requests (20 or more in a minute)'
      when v_state.limited >= 10 then 'Repeated requests after rate limiting (10 or more in a minute)'
      when v_state.requests >= 120 then 'High request rate to protected endpoints (120 or more in a minute)'
      when v_state.unauthorized >= 8 then 'Repeated unauthorized requests (8 or more in a minute)'
      else null end;
    if v_rule is not null then
      v_severity := case when v_admin_10m >= 5 or v_state.requests >= 300 or v_state.unauthorized >= 20 or v_state.limited >= 10 then 'high' else 'medium' end;
      v_conf := case when v_severity = 'high' then 'high' else 'medium' end;
      insert into public.workspace_security_events (bucket, category, kind, severity, confidence, client_key, client_mask, path, reason, action)
      values (v_bucket, 'automated', 'suspected-automation', v_severity, v_conf, v_client, left(p ->> 'mask', 60), coalesce(left(p ->> 'path', 120), ''), v_rule, 'observed')
      on conflict (client_key, kind, path, bucket) do update set count = public.workspace_security_events.count + 1, last_at = v_now, reason = excluded.reason,
        severity = excluded.severity, confidence = excluded.confidence;
      -- One incident per client and rule while it stays open.
      update public.workspace_security_incidents set last_at = v_now, events = events + 1,
        severity = case when v_severity = 'high' then 'high' else severity end
      where client_key = v_client and summary = v_rule and status <> 'resolved' and last_at > v_now - interval '1 day'
      returning id into v_incident;
      if v_incident is null then
        insert into public.workspace_security_incidents (kind, severity, confidence, client_key, client_mask, summary)
        values ('suspected-automation', v_severity, v_conf, v_client, left(p ->> 'mask', 60), v_rule) returning id into v_incident;
      end if;
      update public.workspace_security_events set incident_id = v_incident
      where client_key = v_client and kind = 'suspected-automation' and bucket = v_bucket and path = coalesce(left(p ->> 'path', 120), '');
    end if;
  end if;
  if random() < 0.05 then perform public.monitor_cleanup(); end if;
  select * into v_restriction from public.workspace_security_restrictions
  where client_key = v_client and lifted_at is null and expires_at > v_now order by expires_at desc limit 1;
  return case when v_restriction.id is null then jsonb_build_object('restricted', false)
    else jsonb_build_object('restricted', true, 'until', v_restriction.expires_at) end;
end
$$;

revoke all on function public.monitor_cleanup() from public, anon, authenticated;
revoke all on function public.monitor_record_health(text, text, integer, text, text) from public, anon, authenticated;
revoke all on function public.monitor_record_sync(text, text, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function public.security_observe(jsonb) from public, anon, authenticated;
grant execute on function public.monitor_record_health(text, text, integer, text, text), public.monitor_record_sync(text, text, text, text, integer, text, text),
  public.security_observe(jsonb) to service_role;

-- ---- 3. Administrator actions on security ----

-- A temporary restriction for one client, at most 7 days; never for the administrator's own client.
create function public.admin_restrict_client(p_client text, p_mask text, p_reason text, p_hours integer, p_own_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_admin jsonb := public.admin_guard(); v_row public.workspace_security_restrictions;
begin
  if p_client !~ '^[0-9a-f]{64}$' then raise exception 'Unknown client.' using errcode = '22023'; end if;
  if p_client = p_own_client then raise exception 'You can''t restrict the network you are signed in from.' using errcode = '22023'; end if;
  if p_hours not between 1 and 168 then raise exception 'Choose between 1 hour and 7 days.' using errcode = '22023'; end if;
  insert into public.workspace_security_restrictions (client_key, client_mask, reason, source, created_by, expires_at)
  values (p_client, left(p_mask, 60), btrim(p_reason), 'manual', v_admin ->> 'label', now() + make_interval(hours => p_hours)) returning * into v_row;
  perform public.admin_audit('security.restrict', p_mask, null, jsonb_build_object('reason', p_reason, 'hours', p_hours));
  return to_jsonb(v_row);
end
$$;

create function public.admin_lift_restriction(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_admin jsonb := public.admin_guard(); v_mask text;
begin
  update public.workspace_security_restrictions set lifted_at = now(), lifted_by = v_admin ->> 'label' where id = p_id and lifted_at is null returning client_mask into v_mask;
  if v_mask is not null then perform public.admin_audit('security.lift', v_mask, null, null); end if;
end
$$;

create function public.admin_review_incident(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_admin jsonb := public.admin_guard();
begin
  if p_status not in ('acknowledged', 'resolved', 'open') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  update public.workspace_security_incidents set status = p_status, reviewed_by = v_admin ->> 'label', reviewed_at = now() where id = p_id;
  update public.workspace_security_events set reviewed = p_status <> 'open' where incident_id = p_id;
  perform public.admin_audit('security.incident.' || p_status, p_id::text, null, null);
end
$$;

-- ---- 4. Read-only views of ministry records for the console (aggregates and the records it needs) ----

-- Workspace figures for a period, plus the nearest Sunday's records. Kids Ministry is reported
-- only if its tables exist.
create function public.admin_workspace_summary(p_from date, p_to date, p_sunday date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_kids jsonb := null;
begin
  perform public.admin_guard();
  select jsonb_build_object(
    'liturgies', (select count(*) from public.liturgies where (p_from is null or service_date >= p_from) and (p_to is null or service_date <= p_to)),
    'liturgiesAll', (select count(*) from public.liturgies),
    'liturgiesThisMonth', (select count(*) from public.liturgies where date_trunc('month', created_at at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')),
    'bulletins', (select count(*) from public.bulletins where (p_from is null or service_date >= p_from) and (p_to is null or service_date <= p_to)),
    'reviews', (select count(*) from public.service_reviews where status = 'finalized' and (p_from is null or service_date >= p_from) and (p_to is null or service_date <= p_to)),
    'remindersPending', (select count(*) from public.reminders where status = 'pending'),
    'syncAttention', (select count(*) from public.liturgies where sync_status = 'attention'),
    'publishFailed', (select count(*) from public.bulletin_publications where status = 'failed' and (p_from is null or started_at::date >= p_from) and (p_to is null or started_at::date <= p_to)),
    'monthly', (select coalesce(jsonb_agg(m order by m ->> 'month'), '[]'::jsonb) from (
      select jsonb_build_object('month', to_char(d, 'YYYY-MM'),
        'liturgies', (select count(*) from public.liturgies where date_trunc('month', service_date) = d),
        'bulletins', (select count(*) from public.bulletins where date_trunc('month', service_date) = d),
        'reviews', (select count(*) from public.service_reviews where status = 'finalized' and date_trunc('month', service_date) = d)) as m
      from generate_series(date_trunc('month', coalesce(p_from, (select least(min(service_date), current_date) from public.liturgies), current_date)),
        date_trunc('month', coalesce(p_to, current_date + 60)), interval '1 month') as d) x),
    'sunday', jsonb_build_object(
      'liturgy', (select jsonb_build_object('template', template_id, 'assignments', assignments, 'songs', songs, 'sync', sync_status, 'syncedAt', last_synced_at, 'version', version) from public.liturgies where service_date = p_sunday),
      'draft', (select jsonb_build_object('template', template_id, 'values', draft_data, 'status', status, 'updatedAt', updated_at) from public.liturgy_drafts where service_date = p_sunday),
      'bulletin', exists (select 1 from public.bulletins where service_date = p_sunday)),
    'recent', (select coalesce(jsonb_agg(e order by e ->> 'at' desc), '[]'::jsonb) from (
      (select jsonb_build_object('at', updated_at, 'module', 'Liturgy Planning', 'text', 'Liturgy saved for ' || to_char(service_date, 'Mon FMDD, YYYY'), 'status', sync_status, 'actor', 'Shared workspace account') e from public.liturgies order by updated_at desc limit 8)
      union all (select jsonb_build_object('at', updated_at, 'module', 'Bulletin', 'text', 'Bulletin saved for ' || to_char(service_date, 'Mon FMDD, YYYY'), 'status', 'saved', 'actor', 'Shared workspace account') from public.bulletins order by updated_at desc limit 5)
      union all (select jsonb_build_object('at', updated_at, 'module', 'Service Review', 'text', 'Service review ' || status || ' for ' || to_char(service_date, 'Mon FMDD, YYYY'), 'status', status, 'actor', 'Shared workspace account') from public.service_reviews order by updated_at desc limit 5)
      union all (select jsonb_build_object('at', started_at, 'module', 'Miscellaneous', 'text', 'Bulletin publishing (' || destination || ')', 'status', status, 'actor', 'Shared workspace account') from public.bulletin_publications order by started_at desc limit 5)
      union all (select jsonb_build_object('at', at, 'module', 'Admin Console', 'text', action || coalesce(' · ' || target, ''), 'status', 'done', 'actor', coalesce(admin_label, 'Administrator')) from public.workspace_admin_audit_log order by at desc limit 8)
      union all (select jsonb_build_object('at', at, 'module', 'Synchronization', 'text', operation, 'status', status, 'actor', 'Server') from public.workspace_sync_events order by at desc limit 8)
    ) y)
  ) into v;
  if to_regclass('public.kids_ministry_expenses') is not null then
    execute $q$ select jsonb_build_object('expenses', (select coalesce(sum(amount_centavos), 0) from public.kids_ministry_expenses where date_trunc('month', expense_date) = date_trunc('month', now() at time zone 'Asia/Manila'))) $q$ into v_kids;
  end if;
  return v || jsonb_build_object('kids', v_kids);
end
$$;

-- Every saved (finalized) liturgy's songs, for song analytics. Read only.
create function public.admin_song_usage() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_workspace_admin() then coalesce(jsonb_agg(jsonb_build_object('date', service_date, 'template', template_id, 'songs', songs, 'modes',
    jsonb_build_object('cppSong1Mode', coalesce(assignments ->> 'cppSong1Mode', songs ->> 'cppSong1Mode'), 'cppSong2Mode', coalesce(assignments ->> 'cppSong2Mode', songs ->> 'cppSong2Mode'))) order by service_date), '[]'::jsonb)
    else null end
  from public.liturgies
$$;

revoke all on function public.admin_restrict_client(text, text, text, integer, text), public.admin_lift_restriction(bigint), public.admin_review_incident(bigint, text),
  public.admin_workspace_summary(date, date, date), public.admin_song_usage() from public, anon;
grant execute on function public.admin_restrict_client(text, text, text, integer, text), public.admin_lift_restriction(bigint), public.admin_review_incident(bigint, text),
  public.admin_workspace_summary(date, date, date), public.admin_song_usage() to authenticated;

-- Synchronization activity for the console: recorded operations, bulletin publishing and each
-- saved liturgy's Last Sung synchronization state. Read only.
create function public.admin_sync_history(p_since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard();
  return coalesce((select jsonb_agg(e order by e ->> 'at' desc) from (
    (select jsonb_build_object('at', at, 'operation', operation, 'source', source, 'destination', destination, 'status', status,
      'duration', duration_ms, 'detail', detail, 'correlation', correlation, 'retries', retries, 'kind', 'recorded') e
     from public.workspace_sync_events where at >= p_since order by at desc limit 500)
    union all (select jsonb_build_object('at', started_at, 'operation', 'Bulletin publishing', 'source', 'Bulletin', 'destination', 'Google Drive (' || destination || ')',
      'status', case status when 'published' then 'succeeded' when 'failed' then 'failed' else 'running' end,
      'duration', (extract(epoch from (completed_at - started_at)) * 1000)::int, 'detail', left(error, 300), 'correlation', id::text, 'retries', 0, 'kind', 'publication')
     from public.bulletin_publications where started_at >= p_since order by started_at desc limit 200)
    union all (select jsonb_build_object('at', coalesce(last_synced_at, updated_at), 'operation', 'Last Sung update', 'source', 'Liturgy ' || to_char(service_date, 'YYYY-MM-DD'),
      'destination', 'SongList', 'status', case sync_status when 'synced' then 'succeeded' when 'attention' then 'failed' else 'pending' end,
      'duration', null, 'detail', null, 'correlation', null, 'retries', 0, 'kind', 'liturgy')
     from public.liturgies where coalesce(last_synced_at, updated_at) >= p_since order by updated_at desc limit 200)
  ) x), '[]'::jsonb);
end
$$;
revoke all on function public.admin_sync_history(timestamptz) from public, anon;
grant execute on function public.admin_sync_history(timestamptz) to authenticated;