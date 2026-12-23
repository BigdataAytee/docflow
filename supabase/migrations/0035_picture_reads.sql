-- How many pictures Google has been asked to read this month.
--
-- Google gives the first thousand each month and charges for the rest, so the
-- count is what stands between the owner and a bill nobody agreed to. It is
-- one number for the whole project, because that is how Google counts.
--
-- TAKEN BEFORE THE ASKING, in one statement, so two photos at once cannot both
-- be the thousandth. One Google refused is given back;
-- one that never came back is not, because it may have been read all the same.

create table public.picture_reads (
  month date primary key,
  used integer not null default 0 check (used >= 0)
);

alter table public.picture_reads enable row level security;
alter table public.picture_reads force row level security;
-- No policy and no grant to a signed-in user: a count they can write is no limit.
revoke all on public.picture_reads from anon, authenticated;
grant all on public.picture_reads to service_role;

-- Google's month turns over at midnight in California.
create function public.picture_month() returns date
  language sql stable
  set search_path = public, pg_temp
as $$ select date_trunc('month', now() at time zone 'America/Los_Angeles')::date $$;

/* The new count, or null when there are none left. */
create function public.take_picture_read(p_limit integer) returns integer
  language plpgsql volatile security definer
  set search_path = public, pg_temp
as $$
declare
  v_used integer;
begin
  if p_limit <= 0 then return null; end if;
  insert into public.picture_reads as held (month, used) values (public.picture_month(), 1)
  on conflict (month) do update set used = held.used + 1 where held.used < p_limit
  returning used into v_used;
  return v_used;
end;
$$;

create function public.give_back_picture_read() returns void
  language sql volatile security definer
  set search_path = public, pg_temp
as $$ update public.picture_reads set used = greatest(used - 1, 0) where month = public.picture_month() $$;

create function public.picture_reads_used() returns integer
  language sql stable security definer
  set search_path = public, pg_temp
as $$ select coalesce((select used from public.picture_reads where month = public.picture_month()), 0) $$;

revoke all on function public.picture_month() from public, anon, authenticated;
revoke all on function public.take_picture_read(integer) from public, anon, authenticated;
revoke all on function public.give_back_picture_read() from public, anon, authenticated;
revoke all on function public.picture_reads_used() from public, anon, authenticated;
grant execute on function public.picture_month() to service_role;
grant execute on function public.take_picture_read(integer) to service_role;
grant execute on function public.give_back_picture_read() to service_role;
grant execute on function public.picture_reads_used() to service_role;
