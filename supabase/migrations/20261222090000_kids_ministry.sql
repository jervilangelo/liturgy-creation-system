-- Kids Ministry module. Additive only: new tables, no change to existing records.
-- The Google Sheet "- NCC Schedule -" stays the record of the Sunday School schedule, curriculum,
-- preparation tracker and food menu. These tables hold only what the sheet has no place for.

-- Every change the app writes to the sheet: what was asked, what the sheet looked like before and
-- after (so a cancellation can be undone safely), and whether the write was verified.
create table public.kids_ministry_schedule_history (
  id uuid primary key,
  kind text not null check (kind in ('edit', 'cancel', 'add', 'restore', 'tracker')),
  status text not null default 'applying' check (status in ('applying', 'applied', 'failed', 'interrupted', 'undone')),
  summary text not null check (length(summary) <= 500),
  reason text check (reason is null or length(reason) <= 300),
  assign_mode text check (assign_mode is null or assign_mode in ('date', 'lesson')),
  op jsonb not null,
  changes jsonb,
  snapshot jsonb,
  expected jsonb,
  error text check (error is null or length(error) <= 1000),
  undo_of uuid references public.kids_ministry_schedule_history (id),
  created_by text check (created_by is null or length(created_by) <= 120),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
-- One sheet write at a time: a second one is refused, never interleaved.
create unique index kids_ministry_schedule_one_active on public.kids_ministry_schedule_history ((status)) where status = 'applying';
create index kids_ministry_schedule_recent on public.kids_ministry_schedule_history (created_at desc);

-- Per lesson: completion (only when someone records it) and notes. Lessons are keyed by their
-- curriculum number, so this stays with the lesson when its date changes.
create table public.kids_ministry_class_metadata (
  lesson integer primary key check (lesson between 1 and 999),
  completed boolean not null default false,
  completed_at timestamptz,
  notes text check (notes is null or length(notes) <= 2000),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  updated_at timestamptz not null default now()
);

-- Food is per Sunday, not per lesson: a choice made for a date stays with that date.
create table public.kids_ministry_food (
  service_date date primary key check (extract(dow from service_date) = 0),
  choice text not null check (choice in ('menu', 'custom', 'none')),
  menu_sunday integer check (menu_sunday is null or menu_sunday between 1 and 5),
  food text check (food is null or length(food) <= 120),
  drinks text check (drinks is null or length(drinks) <= 120),
  cost_centavos bigint check (cost_centavos is null or cost_centavos between 0 and 100000000),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  updated_at timestamptz not null default now(),
  check (choice <> 'menu' or menu_sunday is not null),
  check (choice <> 'custom' or (food is not null and cost_centavos is not null))
);

-- Money is kept in whole centavos: no floating point anywhere in the totals.
create table public.kids_ministry_monthly_budgets (
  month date primary key check (extract(day from month) = 1),
  requested_centavos bigint check (requested_centavos is null or requested_centavos between 0 and 10000000000),
  approved_centavos bigint check (approved_centavos is null or approved_centavos between 0 and 10000000000),
  received_centavos bigint check (received_centavos is null or received_centavos between 0 and 10000000000),
  notes text check (notes is null or length(notes) <= 2000),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  updated_at timestamptz not null default now()
);

create table public.kids_ministry_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  description text not null check (length(description) between 1 and 200),
  category text not null check (category in ('food', 'drinks', 'activity', 'printing', 'teaching', 'transportation', 'other')),
  amount_centavos bigint not null check (amount_centavos between 1 and 10000000000),
  notes text check (notes is null or length(notes) <= 1000),
  class_date date,
  reference text check (reference is null or length(reference) <= 200),
  created_by text check (created_by is null or length(created_by) <= 120),
  updated_by text check (updated_by is null or length(updated_by) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kids_ministry_expenses_by_date on public.kids_ministry_expenses (expense_date desc);

alter table public.kids_ministry_schedule_history enable row level security;
alter table public.kids_ministry_class_metadata enable row level security;
alter table public.kids_ministry_food enable row level security;
alter table public.kids_ministry_monthly_budgets enable row level security;
alter table public.kids_ministry_expenses enable row level security;

create policy "Planning account manages kids schedule history" on public.kids_ministry_schedule_history for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy "Planning account manages kids class metadata" on public.kids_ministry_class_metadata for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy "Planning account manages kids food" on public.kids_ministry_food for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy "Planning account manages kids budgets" on public.kids_ministry_monthly_budgets for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
create policy "Planning account manages kids expenses" on public.kids_ministry_expenses for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
