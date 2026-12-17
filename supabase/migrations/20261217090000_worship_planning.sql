-- Monthly service rows are saved together with the corresponding music leads.
create table public.music_schedules (
  month_start date primary key check (extract(day from month_start)=1),
  services jsonb not null check (jsonb_typeof(services)='object'),
  version integer not null default 1 check (version>0),
  updated_at timestamptz not null default now()
);
create table public.chord_sheets (
  song_key text primary key check (length(song_key) between 1 and 500),
  object_path text not null unique check (object_path ~ '^[a-f0-9-]{36}\.pdf$'),
  updated_at timestamptz not null default now()
);
alter table public.music_schedules enable row level security;
alter table public.chord_sheets enable row level security;
revoke all on public.music_schedules,public.chord_sheets from anon,authenticated;
grant select on public.music_schedules,public.chord_sheets to authenticated;
create policy "planning reads music schedules" on public.music_schedules for select to authenticated
  using ((select public.is_planning_account()));
create policy "planning reads chord references" on public.chord_sheets for select to authenticated
  using ((select public.is_planning_account()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('worship-chords','worship-chords',false,15728640,array['application/pdf']);
create policy "planning reads chord PDFs" on storage.objects for select to authenticated
  using (bucket_id='worship-chords' and (select public.is_planning_account()));
create policy "planning uploads chord PDFs" on storage.objects for insert to authenticated
  with check (bucket_id='worship-chords' and name ~ '^[a-f0-9-]{36}\.pdf$' and (select public.is_planning_account()));
create policy "planning removes unused chord PDFs" on storage.objects for delete to authenticated
  using (bucket_id='worship-chords' and (select public.is_planning_account())
    and not exists (select 1 from public.chord_sheets c where c.object_path=storage.objects.name));

create function public.attach_chord_sheet(p_song text,p_path text,p_previous text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform public.draft_guard();
  if not exists(select 1 from storage.objects where bucket_id='worship-chords' and name=p_path) then
    raise exception 'Upload missing';
  end if;
  if p_previous is null then
    insert into public.chord_sheets(song_key,object_path) values(p_song,p_path);
  else
    update public.chord_sheets set object_path=p_path,updated_at=now()
      where song_key=p_song and object_path=p_previous;
    if not found then raise exception 'Chord sheet changed' using errcode='40001'; end if;
  end if;
end;
$$;

create function public.save_music_schedule(p_month date,p_services jsonb,p_version integer,p_confirm jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  day_date date;
  day_key text;
  entry jsonb;
  leader text;
  previous jsonb;
  conflicts jsonb := '{}';
  sunday_count integer := 0;
  next_version integer;
  draft public.liturgy_drafts;
  saved public.liturgies;
  editor constant text := 'Worship Planning';
begin
  perform public.draft_guard();
  if p_month is null or extract(day from p_month)<>1 or jsonb_typeof(p_services) is distinct from 'object' then
    raise exception 'Invalid schedule';
  end if;
  -- Serialize first inserts as well as revisions. Any conflict rolls back the whole month.
  perform pg_advisory_xact_lock(47235,p_month-date '2000-01-01');
  select version into next_version from public.music_schedules where month_start=p_month for update;
  if coalesce(next_version,0) is distinct from p_version then
    raise exception 'Schedule changed' using errcode='40001';
  end if;
  next_version:=p_version+1;
  for day_date in select p_month+i from generate_series(0,30) i
    where p_month+i<p_month+interval '1 month' and extract(dow from p_month+i)=0 order by i
  loop
    sunday_count:=sunday_count+1;
    day_key:=to_char(day_date,'YYYY-MM-DD');
    entry:=p_services->day_key;
    leader:=entry->>'leader';
    if jsonb_typeof(entry) is distinct from 'object' or
       jsonb_typeof(entry->'leader') is distinct from 'string' or
       jsonb_typeof(entry->'instruments') is distinct from 'string' or
       jsonb_typeof(entry->'backups') is distinct from 'string' or
       entry-array['leader','instruments','backups'] <> '{}'::jsonb or
       length(entry->>'instruments')>200 or length(entry->>'backups')>200 or
       leader not in ('','Bro. Jherwin Gadaingan','Bro. Eder Gayondato','Bro. Joshua Valientes') then
      raise exception 'Invalid Sunday assignment';
    end if;
    -- An unassigned schedule must never erase a required liturgy field.
    if leader='' then continue; end if;
    perform public.open_liturgy_draft(day_date,case
      when extract(day from day_date)<=7 then 'communion'
      when extract(day from day_date)<=14 then 'cpp'
      when day_date+7>=p_month+interval '1 month' then 'creed' else 'regular' end);
    select * into strict draft from public.liturgy_drafts where service_date=day_date for update;
    select * into saved from public.liturgies where service_date=day_date for update;
    if draft.status='finalized' and saved.id is null then raise exception 'Finalization in progress'; end if;
    previous:=jsonb_build_object('draft',draft.draft_data->>'musicLead','saved',saved.assignments->>'musicLead');
    if (coalesce(previous->>'draft','') not in ('',leader) or coalesce(previous->>'saved','') not in ('',leader))
       and (p_confirm->day_key) is distinct from previous then
      conflicts:=conflicts||jsonb_build_object(day_key,previous);
      continue;
    end if;
    if draft.draft_data->>'musicLead' is distinct from leader then
      update public.liturgy_drafts set draft_data=draft_data||jsonb_build_object('musicLead',leader),
        field_versions=field_versions||jsonb_build_object('musicLead',version+1),
        field_editors=field_editors||jsonb_build_object('musicLead',editor),
        version=version+1,updated_at=now(),updated_by=editor
        where id=draft.id returning * into draft;
      perform realtime.send(jsonb_build_object('field','musicLead','value',leader,'rev',draft.version,
        'version',draft.version,'editor',editor),'field',public.draft_topic(day_date),true);
    end if;
    if saved.id is not null and saved.assignments->>'musicLead' is distinct from leader then
      if saved.liturgy_text !~ '(?n)^Music Lead:[^\n]*$' then raise exception 'Unexpected liturgy format'; end if;
      update public.liturgies set assignments=assignments||jsonb_build_object('musicLead',leader),
        liturgy_text=regexp_replace(liturgy_text,'^Music Lead:.*$','Music Lead: '||leader,'n'),
        version=version+1 where id=saved.id;
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(p_services))<>sunday_count then raise exception 'Unexpected date'; end if;
  if conflicts<>'{}'::jsonb then raise exception 'Leader conflict' using detail=conflicts::text; end if;
  insert into public.music_schedules(month_start,services,version) values(p_month,p_services,next_version)
    on conflict(month_start) do update set services=excluded.services,version=excluded.version,updated_at=now();
  return next_version;
end;
$$;
revoke all on function public.save_music_schedule(date,jsonb,integer,jsonb),public.attach_chord_sheet(text,text,text) from public,anon;
grant execute on function public.save_music_schedule(date,jsonb,integer,jsonb),public.attach_chord_sheet(text,text,text) to authenticated;
alter publication supabase_realtime add table public.music_schedules,public.chord_sheets,public.liturgies;
