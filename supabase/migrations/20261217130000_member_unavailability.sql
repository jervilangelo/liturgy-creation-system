-- Declared unavailability for the balanced rotation of Service Leader and Scripture / Creed Reader.
-- Additive only: no existing table or record changes. Dates are date-only and inclusive, so a
-- declaration never shifts with time zones. A member is available unless a row covers the date.
create table public.member_unavailability (
  id uuid primary key default gen_random_uuid(),
  member text not null check (length(btrim(member)) between 1 and 120),
  start_date date not null,
  end_date date not null,
  reason text check (reason is null or length(reason) <= 300),
  -- The shared account cannot tell who declared it: this is the name the planner gave, unverified.
  declared_by text check (declared_by is null or length(declared_by) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_unavailability_order check (end_date >= start_date),
  constraint member_unavailability_once unique (member, start_date, end_date)
);
create index member_unavailability_dates on public.member_unavailability (end_date, start_date);

create function public.touch_member_unavailability() returns trigger language plpgsql set search_path='' as $$
begin
  new.updated_at := now();
  new.created_at := coalesce(old.created_at, new.created_at);
  return new;
end;
$$;
create trigger touch_member_unavailability before update on public.member_unavailability
  for each row execute function public.touch_member_unavailability();

alter table public.member_unavailability enable row level security;
revoke all on public.member_unavailability from anon, authenticated, public;
grant select, delete on public.member_unavailability to authenticated;
grant insert (member, start_date, end_date, reason, declared_by) on public.member_unavailability to authenticated;
grant update (member, start_date, end_date, reason, declared_by) on public.member_unavailability to authenticated;
create policy unavailability_read on public.member_unavailability for select to authenticated
  using ((select public.is_planning_account()));
create policy unavailability_add on public.member_unavailability for insert to authenticated
  with check ((select public.is_planning_account()));
create policy unavailability_change on public.member_unavailability for update to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy unavailability_remove on public.member_unavailability for delete to authenticated
  using ((select public.is_planning_account()));

do $$
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.member_unavailability;
  end if;
end;
$$;
