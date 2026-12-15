-- Finalized liturgies: one per service date, readable and writable only by the
-- shared planning account. Songs stay in Google Sheets; only the choices are kept here.

create table public.liturgies (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  template_id text not null check (template_id in ('regular', 'communion', 'cpp', 'creed')),
  -- form field id -> raw SongList title (the identifier used to match sheet rows)
  songs jsonb not null default '{}'::jsonb,
  -- raw titles whose Last Sung this liturgy sets (includes the Communion song)
  sheet_songs text[] not null default '{}',
  passages jsonb not null default '{}'::jsonb,
  assignments jsonb not null default '{}'::jsonb,
  -- second-Sunday Congregational Prayer and Praise, also kept as columns for querying
  exhortation text,
  cpp_song_1 text,
  cpp_song_2 text,
  liturgy_text text not null,
  -- optimistic concurrency: a save must name the version it replaces
  version integer not null default 1 check (version > 0),
  sync_status text not null default 'pending' check (sync_status in ('pending', 'synced', 'attention')),
  sync_attempted_at timestamptz,
  last_synced_at timestamptz,
  sync_error text,
  sync_confirmed_songs text[] not null default '{}',
  sync_not_found text[] not null default '{}',
  sync_ambiguous text[] not null default '{}',
  -- songs removed after their Last Sung was written; need a manual check in the sheet
  reconciliation text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint liturgies_service_date_key unique (service_date)
);

comment on table public.liturgies is 'Finalized Sunday liturgies (one per service date).';

-- Server-side timestamps; created_at never changes; version only moves forward by one.
create function public.liturgies_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.version := 1;
  else
    new.created_at := old.created_at;
    new.service_date := old.service_date;
    if new.version <> old.version then
      if new.version <> old.version + 1 then
        raise exception 'liturgy version conflict' using errcode = '40001';
      end if;
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end;
$$;

create trigger liturgies_before_write
  before insert or update on public.liturgies
  for each row execute function public.liturgies_before_write();

-- Only the shared planning account may use the table. No deletes from the app.
create function public.is_planning_account() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'eccmplanning@eccm-liturgy.invalid'
$$;

alter table public.liturgies enable row level security;

revoke all on public.liturgies from anon;
revoke all on public.liturgies from authenticated;
grant select, insert, update on public.liturgies to authenticated;

create policy "planning account reads liturgies" on public.liturgies
  for select to authenticated using ((select public.is_planning_account()));
create policy "planning account adds liturgies" on public.liturgies
  for insert to authenticated with check ((select public.is_planning_account()));
create policy "planning account updates liturgies" on public.liturgies
  for update to authenticated using ((select public.is_planning_account()))
  with check ((select public.is_planning_account()));
