-- Bulletin publishing (Miscellaneous module). Additive only: one new table, no change to existing
-- records. Each row is one attempt to replace one of the two configured Google Drive files; it is
-- written by the server as the Drive update starts, and marked published only after Drive confirms
-- the new content (file ID, type and SHA-256 checked).
create table public.bulletin_publications (
  id uuid primary key default gen_random_uuid(),
  -- website: the front-page PNG on ecc-manila.org; digital: the complete PDF behind the QR code.
  destination text not null check (destination in ('website', 'digital')),
  service_date date not null,
  bulletin_type text not null check (length(bulletin_type) <= 40),
  status text not null default 'publishing' check (status in ('publishing', 'published', 'failed')),
  source text not null check (source in ('generated', 'manual')),
  mime_type text not null check (mime_type in ('image/png', 'application/pdf')),
  file_name text check (file_name is null or length(file_name) <= 255),
  file_size bigint not null check (file_size > 0),
  page_count integer check (page_count is null or page_count > 0),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  -- The saved liturgy (one per service date) and its version when the file was prepared.
  liturgy_version integer,
  liturgy_locked boolean not null default false,
  drive_file_id text not null check (length(drive_file_id) <= 100),
  drive_revision_id text,
  drive_modified_at timestamptz,
  -- Server-side only: the resumable upload of this attempt, and the file's sharing before it.
  upload_session text,
  permission_ids jsonb,
  error text check (error is null or length(error) <= 500),
  published_by text check (published_by is null or length(published_by) <= 120),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

-- One publication in progress per destination: a second start is refused, not interleaved.
create unique index bulletin_publications_one_active on public.bulletin_publications (destination) where status = 'publishing';
create index bulletin_publications_recent on public.bulletin_publications (destination, started_at desc);

alter table public.bulletin_publications enable row level security;
create policy "Planning account manages bulletin publications" on public.bulletin_publications for all to authenticated
  using ((select public.is_planning_account())) with check ((select public.is_planning_account()));
