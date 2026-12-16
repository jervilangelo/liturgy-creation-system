-- Run atomically. The ALTER holds an exclusive lock through the backfill.
alter table public.service_reviews add column content text;

-- Preserve array order and the original wording, including indentation and line breaks.
create function public.review_sections_text(sections jsonb) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(concat_ws(E'\n', nullif(section->>'title', ''), bullets),
                             E'\n\n' order by position), '')
  from jsonb_array_elements(sections) with ordinality as s(section, position)
  cross join lateral (
    select string_agg('• ' || (item->>'text'), E'\n' order by idx) as bullets
    from jsonb_array_elements(section->'items') with ordinality as i(item, idx)
    where item->>'text' ~ '[^[:space:]]'
  ) points
  where bullets is not null or section->>'title' ~ '[^[:space:]]'
$$;

-- A schema conversion is not an edit. Preserve all versions and audit timestamps.
alter table public.service_reviews disable trigger service_reviews_before_write;
update public.service_reviews set content = public.review_sections_text(sections) where content is null;
alter table public.service_reviews enable trigger service_reviews_before_write;
alter table public.service_reviews alter column content set not null;

-- Older open tabs may still submit sections. Never overwrite a newer free-form document.
create function public.service_reviews_legacy_content() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.content := coalesce(new.content, public.review_sections_text(new.sections));
  elsif new.sections is distinct from old.sections and new.content is not distinct from old.content then
    if old.content <> public.review_sections_text(old.sections) then
      raise exception 'Reload Service Review before editing these minutes.' using errcode = '40001';
    end if;
    new.content := public.review_sections_text(new.sections);
  end if;
  return new;
end;
$$;

create trigger service_reviews_legacy_content
  before insert or update of sections on public.service_reviews
  for each row execute function public.service_reviews_legacy_content();
