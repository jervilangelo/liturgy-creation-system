-- Service Review: minutes of the weekly planning meeting (Monday 8:00 PM, Manila) that
-- reviews the previous Sunday. One review per service date. Additive only: liturgies,
-- drafts and every existing record are untouched. The finalized liturgy is read from
-- public.liturgies by service_date and never copied here.

create table public.service_reviews (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  meeting_date date,
  meeting_time time default '20:00',
  -- ["Pastor Kim", "Jherwin", …] (self-reported names)
  attendees jsonb not null default '[]'::jsonb check (jsonb_typeof(attendees) = 'array'),
  -- [{ "id": "…", "title": "Music", "items": [{ "id": "…", "text": "…" }] }, …] in display order
  sections jsonb not null default '[]'::jsonb check (jsonb_typeof(sections) = 'array'),
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  version integer not null default 1 check (version > 0),
  updated_by text,
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- lower-cased text for keyword / attendee search in History
  search_text text generated always as (lower(attendees::text || ' ' || sections::text)) stored,
  attendees_text text generated always as (lower(attendees::text)) stored,
  constraint service_reviews_service_date_key unique (service_date)
);

comment on table public.service_reviews is 'Minutes of the weekly service review (one per service date).';

create index service_reviews_service_date_desc on public.service_reviews (service_date desc);

-- Server-side timestamps; created_at and service_date never change; version moves by one.
create function public.service_reviews_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.version := 1;
  else
    new.created_at := old.created_at;
    new.service_date := old.service_date;
    if new.version <> old.version + 1 then
      raise exception 'service review version conflict' using errcode = '40001';
    end if;
    new.updated_at := now();
  end if;
  if new.status = 'finalized' and (tg_op = 'INSERT' or old.status <> 'finalized') then
    new.finalized_at := now();
  end if;
  return new;
end;
$$;

create trigger service_reviews_before_write
  before insert or update on public.service_reviews
  for each row execute function public.service_reviews_before_write();

-- Same rule as liturgies: only the shared planning account; no deletes from the app.
alter table public.service_reviews enable row level security;
revoke all on public.service_reviews from anon, authenticated;
grant select, insert, update on public.service_reviews to authenticated;

create policy "planning account reads service reviews" on public.service_reviews
  for select to authenticated using ((select public.is_planning_account()));
create policy "planning account adds service reviews" on public.service_reviews
  for insert to authenticated with check ((select public.is_planning_account()));
create policy "planning account updates service reviews" on public.service_reviews
  for update to authenticated using ((select public.is_planning_account()))
  with check ((select public.is_planning_account()));
