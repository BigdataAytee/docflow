-- A letterhead is one business's own paper, and only that business may use it
-- (owner, 28 Dec 2026). Which business has one is said here, by whoever runs
-- the database: never from the app, and never by the name somebody typed.

alter table public.companies add column if not exists letterhead text;

create or replace function public.keep_letterhead() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon') and new.letterhead is distinct from (case when tg_op = 'UPDATE' then old.letterhead end) then
    raise exception 'A letterhead is not set from the app.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists keep_letterhead on public.companies;
create trigger keep_letterhead before insert or update on public.companies
  for each row execute function public.keep_letterhead();

-- One already issued stays as it is; nothing new is made or issued on it.
create or replace function public.own_letterhead() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.template_id = 'sikky'
     and (tg_op = 'INSERT' or old.template_id is distinct from new.template_id or (old.status = 'draft' and new.status <> 'draft'))
     and not exists (select 1 from public.companies where id = new.company_id and letterhead = 'sikky') then
    raise exception 'That design is another business''s letterhead.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists own_letterhead on public.documents;
create trigger own_letterhead before insert or update on public.documents
  for each row execute function public.own_letterhead();
