-- Shared pending items have no liturgy foreign key. Dates schedule attention only.
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 180),
  description text not null default '' check (length(description)<=4000),
  reminder_date date not null,
  created_by text not null check (length(btrim(created_by)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','approved')),
  approved_by text check(length(btrim(approved_by)) between 1 and 100),
  approved_at timestamptz,
  resolution_note text check(length(resolution_note)<=1000),
  version integer not null default 1,
  check ((status='pending' and approved_at is null and approved_by is null and resolution_note is null)
    or (status='approved' and approved_at is not null and approved_by is not null))
);
create index reminders_due on public.reminders(status,reminder_date);
create index reminders_history on public.reminders(approved_at desc) where status='approved';

create function public.guard_reminder() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    new.created_at=now();
    new.status='pending';
    new.version=1;
  else
    if new.version<>old.version then
      raise exception 'Reminder changed. Reload before saving.' using errcode='40001';
    end if;
    new.version=old.version+1;
    if old.status='approved' and new.status='approved' then
      raise exception 'Reopen this reminder before editing.';
    end if;
    if new.status<>old.status then
      new.title=old.title;
      new.description=old.description;
      new.reminder_date=old.reminder_date;
    end if;
  end if;
  new.updated_at=now();
  if new.status='approved' then
    new.approved_at=now();
  else
    new.approved_at=null;
    new.approved_by=null;
    new.resolution_note=null;
  end if;
  return new;
end;
$$;
create trigger guard_reminder before insert or update on public.reminders
  for each row execute function public.guard_reminder();

alter table public.reminders enable row level security;
revoke all on public.reminders from anon,authenticated,public;
grant select on public.reminders to authenticated;
grant insert(title,description,reminder_date,created_by) on public.reminders to authenticated;
grant update(title,description,reminder_date,status,approved_by,resolution_note,version) on public.reminders to authenticated;
create policy reminder_read on public.reminders for select to authenticated using ((select public.is_planning_account()));
create policy reminder_add on public.reminders for insert to authenticated with check ((select public.is_planning_account()));
create policy reminder_change on public.reminders for update to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));

do $$
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.reminders;
  end if;
end;
$$;
