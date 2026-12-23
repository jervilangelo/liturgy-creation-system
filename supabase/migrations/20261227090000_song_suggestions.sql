-- Song Suggestion: registering finalized new CPP songs in the official SongList.
-- Additive only: one new table, two server-only functions, and Realtime for the liturgy drafts
-- table (so Song Suggestion follows CPP selections without a second copy or polling).
--
-- Each row records what one finalized CPP slot registered (or why it could not), so a repeated
-- save, a network retry or two planners finalizing at once never add a song twice: the server
-- claims the slot under a lock before writing to Google Sheets and records the outcome after
-- reading the write back. Song suggestions themselves stay in the Proposed New Songs tab.

create table if not exists public.cpp_song_registrations (
  service_date date not null,
  slot text not null check (slot in ('cppSong1', 'cppSong2')),
  title text not null check (length(btrim(title)) between 1 and 200),
  title_key text not null check (length(title_key) between 1 and 200),
  mode text not null check (mode in ('new', 'reintroduced')),
  status text not null default 'pending'
    check (status in ('pending', 'appending', 'registered', 'listed', 'reintroduced', 'failed', 'superseded')),
  detail text check (detail is null or length(detail) <= 400),
  -- the slot's earlier title when a finalized liturgy was corrected after registering (for review)
  previous_title text,
  songlist_row integer,
  attempts integer not null default 0,
  claimed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (service_date, slot)
);
create index if not exists cpp_song_registrations_key on public.cpp_song_registrations (title_key);

comment on table public.cpp_song_registrations is 'Finalized CPP songs and their registration in the official SongList (Google Sheets).';

alter table public.cpp_song_registrations enable row level security;
revoke all on public.cpp_song_registrations from anon, authenticated;
grant select on public.cpp_song_registrations to authenticated;
drop policy if exists "planning reads registrations" on public.cpp_song_registrations;
create policy "planning reads registrations" on public.cpp_song_registrations
  for select to authenticated using ((select public.is_planning_account()) or (select public.is_workspace_admin()));

-- Claims a slot for registration. Returns {state: 'claimed'} when this caller should write the
-- SongList row, {state: 'done', status} when nothing is left to do, or {state: 'busy'} while
-- another SongList write is in progress (one at a time, so two rows never land on the same line).
create or replace function public.cpp_registration_claim(p_date date, p_slot text, p_title text, p_key text, p_mode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.cpp_song_registrations;
  other public.cpp_song_registrations;
  previous text;
begin
  if p_slot not in ('cppSong1', 'cppSong2') or p_mode not in ('new', 'reintroduced')
     or length(btrim(coalesce(p_title, ''))) not between 1 and 200 or length(coalesce(p_key, '')) not between 1 and 200 then
    raise exception 'Invalid registration' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('cpp-songlist-registration'));

  select * into r from public.cpp_song_registrations where service_date = p_date and slot = p_slot for update;
  if found and r.title_key = p_key and r.status in ('registered', 'listed', 'reintroduced') and r.mode = p_mode then
    return jsonb_build_object('state', 'done', 'status', r.status, 'detail', r.detail);
  end if;
  if found and r.title_key <> p_key and r.status in ('registered', 'listed') then
    previous := r.title; -- a corrected liturgy: the earlier song stays in the SongList, flagged for review
  else
    previous := r.previous_title;
  end if;

  insert into public.cpp_song_registrations as t (service_date, slot, title, title_key, mode, status, previous_title, updated_at)
  values (p_date, p_slot, btrim(p_title), p_key, p_mode, 'pending', previous, now())
  on conflict (service_date, slot) do update set
    title = excluded.title, title_key = excluded.title_key, mode = excluded.mode,
    status = case when t.status = 'appending' and t.title_key = excluded.title_key then t.status else 'pending' end,
    previous_title = excluded.previous_title, updated_at = now();

  if p_mode = 'reintroduced' then
    update public.cpp_song_registrations set status = 'reintroduced', detail = null, updated_at = now()
      where service_date = p_date and slot = p_slot;
    return jsonb_build_object('state', 'done', 'status', 'reintroduced');
  end if;

  select * into other from public.cpp_song_registrations
    where title_key = p_key and status = 'registered' and not (service_date = p_date and slot = p_slot) limit 1;
  if found then
    update public.cpp_song_registrations set status = 'listed', detail = 'Registered for ' || other.service_date, updated_at = now()
      where service_date = p_date and slot = p_slot;
    return jsonb_build_object('state', 'done', 'status', 'listed', 'detail', 'Registered for ' || other.service_date);
  end if;

  if exists (select 1 from public.cpp_song_registrations
             where status = 'appending' and claimed_at > now() - interval '90 seconds'
               and not (service_date = p_date and slot = p_slot)) then
    return jsonb_build_object('state', 'busy');
  end if;

  update public.cpp_song_registrations
    set status = 'appending', claimed_at = now(), attempts = attempts + 1, detail = null, updated_at = now()
    where service_date = p_date and slot = p_slot;
  return jsonb_build_object('state', 'claimed');
end;
$$;

-- Records the outcome after the server has read its Google Sheets write back.
create or replace function public.cpp_registration_finish(p_date date, p_slot text, p_status text, p_detail text, p_row integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('registered', 'listed', 'failed') then
    raise exception 'Invalid registration outcome' using errcode = '22023';
  end if;
  update public.cpp_song_registrations
    set status = p_status, detail = left(p_detail, 400), songlist_row = coalesce(p_row, songlist_row), claimed_at = null, updated_at = now()
    where service_date = p_date and slot = p_slot;
end;
$$;

-- Only the server (secret key) may claim or record registrations.
revoke all on function public.cpp_registration_claim(date, text, text, text, text) from public, anon, authenticated;
revoke all on function public.cpp_registration_finish(date, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.cpp_registration_claim(date, text, text, text, text) to service_role;
grant execute on function public.cpp_registration_finish(date, text, text, text, integer) to service_role;

-- Realtime: CPP selections (drafts) and registration outcomes reach Song Suggestion as they change.
do $$
begin
  if exists (select from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    if not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'liturgy_drafts') then
      alter publication supabase_realtime add table public.liturgy_drafts;
    end if;
    if not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cpp_song_registrations') then
      alter publication supabase_realtime add table public.cpp_song_registrations;
    end if;
  end if;
end;
$$;
