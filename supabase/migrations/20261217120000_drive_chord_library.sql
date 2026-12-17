-- Chord sheets now live only in the shared Google Drive folder. chord_sheets keeps the
-- songs whose sheet was uploaded or chosen in the app, so that choice is remembered;
-- every other song is matched to a Drive file by name when the library is read.
alter table public.chord_sheets
  alter column object_path drop not null,
  add column drive_file_id text check (drive_file_id ~ '^[-\w]{10,200}$'),
  add column file_name text check (length(file_name) between 1 and 500),
  add column file_url text check (file_url ~ '^https://drive\.google\.com/'),
  add column mime_type text check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp','image/gif')),
  add column file_modified_at timestamptz,
  -- One file of a multi-file sheet ("Title(1).pdf") rather than all of its parts.
  add column single_file boolean not null default false,
  add column linked_by text not null default 'upload' check (linked_by in ('upload','choice')),
  add constraint chord_sheets_has_file check (drive_file_id is not null or object_path is not null);

-- No new PDFs go to Supabase Storage. Existing ones stay readable until moved to Drive.
drop policy "planning uploads chord PDFs" on storage.objects;
drop function public.attach_chord_sheet(text,text,text);

create function public.link_chord_sheet(p_song text,p_file text,p_name text,p_url text,
  p_mime text,p_modified timestamptz,p_single boolean,p_linked_by text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.draft_guard();
  if p_song is null or length(p_song) not between 1 and 500 or p_file !~ '^[-\w]{10,200}$'
     or p_single is null or p_linked_by not in ('upload','choice') then
    raise exception 'Invalid chord sheet' using errcode='22023';
  end if;
  insert into public.chord_sheets(song_key,drive_file_id,file_name,file_url,mime_type,file_modified_at,single_file,linked_by)
    values(p_song,p_file,p_name,p_url,p_mime,p_modified,p_single,p_linked_by)
  on conflict(song_key) do update set drive_file_id=excluded.drive_file_id,file_name=excluded.file_name,
    file_url=excluded.file_url,mime_type=excluded.mime_type,file_modified_at=excluded.file_modified_at,
    single_file=excluded.single_file,linked_by=excluded.linked_by,object_path=null,updated_at=now();
end;
$$;
revoke all on function public.link_chord_sheet(text,text,text,text,text,timestamptz,boolean,text) from public,anon;
grant execute on function public.link_chord_sheet(text,text,text,text,text,timestamptz,boolean,text) to authenticated;
