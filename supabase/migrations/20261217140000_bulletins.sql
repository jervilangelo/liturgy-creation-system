-- Bulletin module. Additive only: three new tables, no change to liturgies or other records.
-- Editing a bulletin never writes to Liturgy Planning, Last Sung or the schedule workbook.

-- One saved bulletin per service date and template. `document` is the editable page model;
-- `source` is the liturgy snapshot it was filled from (values and version), for refresh checks.
create table public.bulletins (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  template_id text not null check (template_id in ('ordinary', 'cpp', 'communion')),
  template_version integer not null default 1 check (template_version > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  source jsonb not null default '{}'::jsonb check (jsonb_typeof(source) = 'object'),
  -- Optimistic concurrency: a save names the version it replaces.
  version integer not null default 1 check (version > 0),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bulletins_one_per_template unique (service_date, template_id)
);

-- Recurring content (announcements, giving, contacts, mission…) used to start new bulletins.
-- Changing it never alters bulletins already saved.
create table public.bulletin_defaults (
  key text primary key check (length(key) between 1 and 60),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  updated_at timestamptz not null default now()
);

-- Reusable lyrics the church may reproduce, by song and arrangement. Saved only on request.
create table public.song_lyrics (
  id uuid primary key default gen_random_uuid(),
  song_key text not null check (length(song_key) between 1 and 300),
  title text not null check (length(title) between 1 and 300),
  arrangement text not null default '' check (length(arrangement) <= 120),
  lyrics text not null check (length(lyrics) <= 20000),
  attribution text not null default '' check (length(attribution) <= 300),
  copyright text not null default '' check (length(copyright) <= 500),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  updated_at timestamptz not null default now(),
  constraint song_lyrics_once unique (song_key, arrangement)
);

create function public.touch_updated_at() returns trigger language plpgsql set search_path='' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger touch_bulletins before update on public.bulletins for each row execute function public.touch_updated_at();
create trigger touch_bulletin_defaults before update on public.bulletin_defaults for each row execute function public.touch_updated_at();
create trigger touch_song_lyrics before update on public.song_lyrics for each row execute function public.touch_updated_at();

alter table public.bulletins enable row level security;
alter table public.bulletin_defaults enable row level security;
alter table public.song_lyrics enable row level security;
revoke all on public.bulletins, public.bulletin_defaults, public.song_lyrics from anon, authenticated, public;
grant select, insert, update, delete on public.bulletins, public.song_lyrics to authenticated;
grant select, insert, update on public.bulletin_defaults to authenticated;

create policy bulletins_planning on public.bulletins for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy bulletin_defaults_planning on public.bulletin_defaults for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy song_lyrics_planning on public.song_lyrics for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
