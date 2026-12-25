-- What the assistant costs, whether it is on, and what it did.
--
-- It is the first thing in DocFlow that is charged for by use, so what it may
-- spend is settled HERE, before each question, and not on the way back. Money
-- is whole millionths of a US dollar: nothing is ever added up in fractions.

/* One row for each business each month. The limit is for all of them together:
   there is one key and one bill. */
create table public.assistant_spend (
  month date not null,
  company_id uuid not null references public.companies(id) on delete cascade,
  micros bigint not null default 0 check (micros >= 0),
  primary key (month, company_id)
);

/* A business with no row has it on. Only its owner says otherwise. */
create table public.assistant_switch (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null,
  changed_by uuid references public.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

/* A figure somebody signed in could write would be no limit at all. */
alter table public.assistant_spend enable row level security;
alter table public.assistant_spend force row level security;
revoke all on public.assistant_spend from anon, authenticated;
grant all on public.assistant_spend to service_role;
alter table public.assistant_switch enable row level security;
alter table public.assistant_switch force row level security;
revoke all on public.assistant_switch from anon, authenticated;
grant all on public.assistant_switch to service_role;

/*
 * TAKEN BEFORE THE ASKING: the most this question could cost, or null when that
 * would go past the limit. One at a time, so two questions at once cannot both
 * be the one that fits. The month comes back with it, because an answer can
 * arrive after midnight on the last day.
 */
create function public.take_assistant_spend(p_company uuid, p_micros bigint, p_limit bigint) returns date
  language plpgsql volatile security definer
  set search_path = public, pg_temp
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if p_micros < 0 then raise exception 'a cost cannot be less than nothing'; end if;
  perform pg_advisory_xact_lock(hashtext('assistant_spend'));
  if (select coalesce(sum(micros), 0) from public.assistant_spend where month = v_month) + p_micros > p_limit then
    return null;
  end if;
  insert into public.assistant_spend as held (month, company_id, micros) values (v_month, p_company, p_micros)
  on conflict (month, company_id) do update set micros = held.micros + excluded.micros;
  return v_month;
end;
$$;

/* What it did cost, in place of the most it could have. */
create function public.settle_assistant_spend(p_company uuid, p_month date, p_taken bigint, p_cost bigint) returns void
  language sql volatile security definer
  set search_path = public, pg_temp
as $$
  update public.assistant_spend set micros = greatest(micros - p_taken + greatest(p_cost, 0), 0)
   where month = p_month and company_id = p_company
$$;

create function public.assistant_spent(p_company uuid) returns bigint
  language sql stable security definer
  set search_path = public, pg_temp
as $$
  select coalesce((select micros from public.assistant_spend
                    where company_id = p_company
                      and month = date_trunc('month', now() at time zone 'UTC')::date), 0)
$$;

revoke all on function public.take_assistant_spend(uuid, bigint, bigint) from public, anon, authenticated;
revoke all on function public.settle_assistant_spend(uuid, date, bigint, bigint) from public, anon, authenticated;
revoke all on function public.assistant_spent(uuid) from public, anon, authenticated;
grant execute on function public.take_assistant_spend(uuid, bigint, bigint) to service_role;
grant execute on function public.settle_assistant_spend(uuid, date, bigint, bigint) to service_role;
grant execute on function public.assistant_spent(uuid) to service_role;

/*
 * WHAT IT DID, for everybody in the business to read. Added to and never
 * changed: there is no policy and no grant to edit or delete a line of it.
 */
create table public.assistant_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade,
  user_id uuid default auth.uid() references public.users(id) on delete set null,
  at timestamptz not null default now(),
  did text not null check (did in (
    'draft_created', 'draft_changed', 'request_created', 'customer_added', 'linked', 'pdf_made', 'email_drafted'
  )),
  subject_type text not null check (subject_type in ('document', 'request', 'customer')),
  subject_id text not null check (length(subject_id) <= 100),
  label text not null check (length(label) <= 200)
);
create index assistant_log_latest_idx on public.assistant_log (company_id, at desc);
alter table public.assistant_log enable row level security;
alter table public.assistant_log force row level security;
create policy assistant_log_read on public.assistant_log
  for select using (company_id = public.current_company_id());
create policy assistant_log_add on public.assistant_log
  for insert with check (company_id = public.current_company_id() and user_id = auth.uid());
revoke all on public.assistant_log from anon, authenticated;
grant select on public.assistant_log to authenticated;
grant insert (did, subject_type, subject_id, label) on public.assistant_log to authenticated;
grant all on public.assistant_log to service_role;
