-- Preacher, as shown on the liturgy (a guest preacher's typed name when chosen).
-- Additive and nullable: existing liturgies are unchanged.
alter table public.liturgies add column if not exists preacher text;
comment on column public.liturgies.preacher is 'Preacher as printed; the raw choice (and guest name) is also kept in assignments.';
