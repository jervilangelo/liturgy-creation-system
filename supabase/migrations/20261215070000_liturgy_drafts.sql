-- Shared, real-time liturgy drafts: one per service date.
-- Additive only: existing finalized liturgies (public.liturgies) are untouched.
--
-- Clients may read drafts but never write the table directly. Every change goes through
-- the functions below, which lock the row, check the field's revision (rejecting stale
-- writes as conflicts), store the change and broadcast it to the date's private Realtime
-- channel "liturgy-draft:<date>". The database stays the source of truth.

create table public.liturgy_drafts (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  template_id text not null check (template_id in ('regular', 'communion', 'cpp', 'creed')),
  template_overridden boolean not null default false,
  -- field id -> value (absent = empty)
  draft_data jsonb not null default '{}'::jsonb,
  -- field id -> revision (the draft version at which the field last changed; "__template" for the template)
  field_versions jsonb not null default '{}'::jsonb,
  -- field id -> display name of whoever changed it last
  field_editors jsonb not null default '{}'::jsonb,
  version bigint not null default 1,
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  updated_by text,
  finalized_by text,
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint liturgy_drafts_service_date_key unique (service_date)
);

comment on table public.liturgy_drafts is 'Shared working drafts (one per service date), edited live by the planning team.';

alter table public.liturgy_drafts enable row level security;
revoke all on public.liturgy_drafts from anon, authenticated;
grant select on public.liturgy_drafts to authenticated;
create policy "planning account reads drafts" on public.liturgy_drafts
  for select to authenticated using ((select public.is_planning_account()));

-- ---------- helpers ----------

create function public.draft_guard() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not public.is_planning_account() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

create function public.draft_topic(p_date date) returns text
language sql immutable set search_path = '' as $$
  select 'liturgy-draft:' || to_char(p_date, 'YYYY-MM-DD')
$$;

create function public.draft_state(d public.liturgy_drafts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'service_date', d.service_date, 'template_id', d.template_id, 'template_overridden', d.template_overridden,
    'draft_data', d.draft_data, 'field_versions', d.field_versions, 'field_editors', d.field_editors,
    'version', d.version, 'status', d.status, 'updated_by', d.updated_by,
    'finalized_by', d.finalized_by, 'finalized_at', d.finalized_at, 'updated_at', d.updated_at)
$$;

-- ---------- functions used by the app ----------

/** The shared draft for a date, created on first open (seeded from a finalized liturgy if one exists). */
create function public.open_liturgy_draft(p_date date, p_template text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.liturgy_drafts;
begin
  perform public.draft_guard();
  insert into public.liturgy_drafts (service_date, template_id, draft_data, status, finalized_at)
  select p_date,
         coalesce(l.template_id, p_template),
         coalesce(l.songs || l.passages || l.assignments, '{}'::jsonb),
         case when l.id is null then 'draft' else 'finalized' end,
         l.updated_at
  from (select 1) as one
  left join public.liturgies l on l.service_date = p_date
  on conflict (service_date) do nothing;
  select * into d from public.liturgy_drafts where service_date = p_date;
  return public.draft_state(d);
end;
$$;

/** Sets one field if `p_base_rev` is still its revision; otherwise reports a conflict. Empty clears it. */
create function public.set_liturgy_field(p_date date, p_field text, p_value text, p_base_rev bigint, p_editor text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.liturgy_drafts;
  cur bigint;
  next_version bigint;
  v text := nullif(btrim(coalesce(p_value, ''), ' '), '');
begin
  perform public.draft_guard();
  if p_field !~ '^[A-Za-z0-9]{1,40}$' or length(coalesce(p_value, '')) > 500 or length(coalesce(p_editor, '')) > 60 then
    raise exception 'Invalid field change' using errcode = '22023';
  end if;
  select * into d from public.liturgy_drafts where service_date = p_date for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if d.status <> 'draft' then
    return jsonb_build_object('ok', false, 'reason', 'finalized', 'by', d.finalized_by);
  end if;
  cur := coalesce((d.field_versions ->> p_field)::bigint, 0);
  if cur <> p_base_rev then
    return jsonb_build_object('ok', false, 'reason', 'conflict', 'value', d.draft_data ->> p_field,
                              'rev', cur, 'editor', d.field_editors ->> p_field);
  end if;
  next_version := d.version + 1;
  update public.liturgy_drafts set
    draft_data = case when v is null then draft_data - p_field else draft_data || jsonb_build_object(p_field, p_value) end,
    field_versions = field_versions || jsonb_build_object(p_field, next_version),
    field_editors = field_editors || jsonb_build_object(p_field, p_editor),
    version = next_version, updated_by = p_editor, updated_at = now()
  where id = d.id;
  perform realtime.send(
    jsonb_build_object('field', p_field, 'value', case when v is null then null else p_value end,
                       'rev', next_version, 'version', next_version, 'editor', p_editor),
    'field', public.draft_topic(p_date), true);
  return jsonb_build_object('ok', true, 'rev', next_version, 'version', next_version);
end;
$$;

/** Changes the template (revisioned like a field under "__template"). */
create function public.set_liturgy_template(p_date date, p_template text, p_overridden boolean, p_base_rev bigint, p_editor text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.liturgy_drafts; cur bigint; next_version bigint;
begin
  perform public.draft_guard();
  if p_template not in ('regular', 'communion', 'cpp', 'creed') then
    raise exception 'Invalid template' using errcode = '22023';
  end if;
  select * into d from public.liturgy_drafts where service_date = p_date for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if d.status <> 'draft' then return jsonb_build_object('ok', false, 'reason', 'finalized', 'by', d.finalized_by); end if;
  cur := coalesce((d.field_versions ->> '__template')::bigint, 0);
  if cur <> p_base_rev then
    return jsonb_build_object('ok', false, 'reason', 'conflict', 'value', d.template_id, 'rev', cur,
                              'editor', d.field_editors ->> '__template');
  end if;
  next_version := d.version + 1;
  update public.liturgy_drafts set
    template_id = p_template, template_overridden = p_overridden,
    field_versions = field_versions || jsonb_build_object('__template', next_version),
    field_editors = field_editors || jsonb_build_object('__template', p_editor),
    version = next_version, updated_by = p_editor, updated_at = now()
  where id = d.id;
  perform realtime.send(
    jsonb_build_object('template_id', p_template, 'template_overridden', p_overridden, 'rev', next_version,
                       'version', next_version, 'editor', p_editor),
    'template', public.draft_topic(p_date), true);
  return jsonb_build_object('ok', true, 'rev', next_version, 'version', next_version);
end;
$$;

/** Replaces every value at once (Clear All, or loading a saved liturgy); every field gets a new revision. */
create function public.replace_liturgy_values(p_date date, p_values jsonb, p_editor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.liturgy_drafts; next_version bigint; revs jsonb; editors jsonb; k text;
begin
  perform public.draft_guard();
  if jsonb_typeof(p_values) <> 'object' then raise exception 'Invalid values' using errcode = '22023'; end if;
  select * into d from public.liturgy_drafts where service_date = p_date for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if d.status <> 'draft' then return jsonb_build_object('ok', false, 'reason', 'finalized', 'by', d.finalized_by); end if;
  next_version := d.version + 1;
  revs := d.field_versions;
  editors := d.field_editors;
  for k in select jsonb_object_keys(d.draft_data) union select jsonb_object_keys(p_values) loop
    revs := revs || jsonb_build_object(k, next_version);
    editors := editors || jsonb_build_object(k, p_editor);
  end loop;
  update public.liturgy_drafts set
    draft_data = (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
                  from jsonb_each(p_values) where jsonb_typeof(value) = 'string' and btrim(value #>> '{}') <> ''),
    field_versions = revs, field_editors = editors,
    version = next_version, updated_by = p_editor, updated_at = now()
  where id = d.id
  returning * into d;
  perform realtime.send(public.draft_state(d) || jsonb_build_object('editor', p_editor), 'reset', public.draft_topic(p_date), true);
  return jsonb_build_object('ok', true, 'version', next_version, 'state', public.draft_state(d));
end;
$$;

/** Claims finalization once: only if the draft is still at `p_version` and not already finalized. */
create function public.finalize_liturgy_draft(p_date date, p_version bigint, p_editor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.liturgy_drafts;
begin
  perform public.draft_guard();
  select * into d from public.liturgy_drafts where service_date = p_date for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if d.status = 'finalized' then
    return jsonb_build_object('ok', false, 'reason', 'finalized', 'by', d.finalized_by, 'at', d.finalized_at);
  end if;
  if d.version <> p_version then return jsonb_build_object('ok', false, 'reason', 'changed', 'version', d.version); end if;
  update public.liturgy_drafts set status = 'finalized', finalized_by = p_editor, finalized_at = now(),
    version = d.version + 1, updated_at = now()
  where id = d.id returning * into d;
  perform realtime.send(public.draft_state(d) || jsonb_build_object('editor', p_editor), 'status', public.draft_topic(p_date), true);
  return jsonb_build_object('ok', true, 'version', d.version);
end;
$$;

/** Reopens a finalized draft for revision (or undoes a finalization whose save failed). */
create function public.reopen_liturgy_draft(p_date date, p_editor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.liturgy_drafts;
begin
  perform public.draft_guard();
  update public.liturgy_drafts set status = 'draft', version = version + 1, updated_by = p_editor, updated_at = now()
  where service_date = p_date returning * into d;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  perform realtime.send(public.draft_state(d) || jsonb_build_object('editor', p_editor), 'status', public.draft_topic(p_date), true);
  return jsonb_build_object('ok', true, 'version', d.version);
end;
$$;

revoke all on function public.open_liturgy_draft(date, text) from public, anon;
revoke all on function public.set_liturgy_field(date, text, text, bigint, text) from public, anon;
revoke all on function public.set_liturgy_template(date, text, boolean, bigint, text) from public, anon;
revoke all on function public.replace_liturgy_values(date, jsonb, text) from public, anon;
revoke all on function public.finalize_liturgy_draft(date, bigint, text) from public, anon;
revoke all on function public.reopen_liturgy_draft(date, text) from public, anon;
revoke all on function public.draft_guard() from public, anon;
grant execute on function public.open_liturgy_draft(date, text) to authenticated;
grant execute on function public.set_liturgy_field(date, text, text, bigint, text) to authenticated;
grant execute on function public.set_liturgy_template(date, text, boolean, bigint, text) to authenticated;
grant execute on function public.replace_liturgy_values(date, jsonb, text) to authenticated;
grant execute on function public.finalize_liturgy_draft(date, bigint, text) to authenticated;
grant execute on function public.reopen_liturgy_draft(date, text) to authenticated;
grant execute on function public.draft_guard() to authenticated;

-- ---------- Realtime authorization (private channels) ----------
-- Only the planning account may join "liturgy-draft:*" channels, receive their broadcasts
-- and publish presence. Field values are only ever broadcast by the functions above.

create policy "planning account receives liturgy draft messages" on realtime.messages
  for select to authenticated
  using ((select public.is_planning_account()) and (select realtime.topic()) like 'liturgy-draft:%');

create policy "planning account publishes liturgy draft presence" on realtime.messages
  for insert to authenticated
  with check (
    (select public.is_planning_account())
    and (select realtime.topic()) like 'liturgy-draft:%'
    and extension = 'presence'
  );
