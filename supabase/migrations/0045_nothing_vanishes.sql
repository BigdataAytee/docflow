-- NOTHING EVER VANISHES SILENTLY (owner, 1 Jan 2027).
--
-- What may be deleted goes to the Bin for 30 days and can be put back exactly
-- as it was. What was issued, and money, is never deleted by anybody: it is
-- cancelled, by the owner, with a reason. Every deletion, cancellation and
-- restore is written down where nobody can change it. All of it here and not
-- in the app, so that going round the app changes nothing.
--
-- Safe to run twice.

-- ------------------------------------------------------------------ columns

alter table public.documents add column if not exists cancel_reason text;
alter table public.documents add column if not exists cancelled_at timestamptz;
alter table public.payments add column if not exists cancel_reason text;
-- Whose own it is. What is there already is nobody's, so only the owner deletes it.
alter table public.documents add column if not exists made_by uuid;
alter table public.customers add column if not exists made_by uuid;
alter table public.items add column if not exists made_by uuid;
alter table public.requests add column if not exists made_by uuid;
alter table public.expenses add column if not exists made_by uuid;
alter table public.documents alter column made_by set default auth.uid();
alter table public.customers alter column made_by set default auth.uid();
alter table public.items alter column made_by set default auth.uid();
alter table public.requests alter column made_by set default auth.uid();
alter table public.expenses alter column made_by set default auth.uid();

-- ------------------------------------------------------------------- tables

create table if not exists public.bin (
  company_id uuid not null references public.companies(id) on delete cascade,
  record_id text not null,
  kind text not null check (kind in ('documents', 'customers', 'items', 'requests', 'expenses', 'payment_link')),
  -- What it is called on the screen, and which sort: 'quotation', 'order'.
  name text not null default '',
  sort text,
  -- The whole row, and what pointed at it, to put back exactly.
  held jsonb not null,
  links jsonb not null default '{}'::jsonb,
  deleted_at timestamptz not null default now(),
  deleted_by uuid,
  deleted_by_name text,
  primary key (company_id, record_id)
);

create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  at timestamptz not null default now(),
  -- Written down, not pointed at: the line must read the same when they have left.
  who uuid,
  who_name text,
  action text not null check (action in ('deleted', 'cancelled', 'restored', 'emptied', 'role')),
  kind text not null,
  sort text,
  record_id text,
  name text not null default '',
  reason text
);
create index if not exists activity_company_idx on public.activity (company_id, at desc);

-- Somebody the owner has asked in, until they sign up with that address.
create table if not exists public.staff_invites (
  company_id uuid not null references public.companies(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  at timestamptz not null default now(),
  primary key (company_id, email)
);

do $$
declare t text;
begin
  foreach t in array array['bin', 'activity', 'staff_invites'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists company_reads on public.%I', t);
  end loop;
end $$;
-- Read only. Both are written by the functions below and by nothing else.
create policy company_reads on public.bin for select to authenticated using (company_id = public.current_company_id());
create policy company_reads on public.activity for select to authenticated using (company_id = public.current_company_id());
create policy company_reads on public.staff_invites for select to authenticated
  using (company_id = public.current_company_id() and public.current_user_role() = 'owner');
revoke truncate on public.documents, public.payments, public.payment_allocations, public.credit_notes, public.customers, public.users, public.companies from anon, authenticated;

-- ------------------------------------------------------------------- helpers

/* Whether the business itself is being closed (0017): then everything goes. */
create or replace function public.company_is_closing(p_company uuid) returns boolean
  language sql stable security definer set search_path = public, pg_temp
as $$ select not exists (select 1 from public.companies where id = p_company) $$;

create or replace function public.my_name() returns text
  language sql stable security definer set search_path = public, auth, pg_temp
as $$ select coalesce(nullif(btrim(u.display_name), ''), u.email) from public.users u where u.id = auth.uid() $$;
revoke all on function public.company_is_closing(uuid), public.my_name() from public;
grant execute on function public.company_is_closing(uuid), public.my_name() to authenticated, service_role;

-- ------------------------------------------------- the record of what was done

-- By nobody at all: not staff, not the owner, not the server's own key.
create or replace function public.activity_stands() returns trigger
  language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' and public.company_is_closing(old.company_id) then return old; end if;
  raise exception 'The activity record cannot be changed.' using errcode = 'insufficient_privilege';
end $$;
drop trigger if exists activity_stands on public.activity;
create trigger activity_stands before update or delete on public.activity
  for each row execute function public.activity_stands();
drop trigger if exists activity_stands_whole on public.activity;
create trigger activity_stands_whole before truncate on public.activity
  for each statement execute function public.activity_stands();

-- ------------------------------------------------------------- what is refused
--
-- SECURITY INVOKER, so that `current_user` is who is really asking: somebody
-- signed in, or one of the functions here doing it for them (see 0016).

create or replace function public.guard_deletion() returns trigger
  language plpgsql security invoker set search_path = public, auth, pg_temp
as $$
declare v_row jsonb := to_jsonb(old);
begin
  if public.company_is_closing((v_row ->> 'company_id')::uuid) then return old; end if;

  -- For everybody, whatever key they hold.
  if tg_table_name in ('payments', 'payment_allocations', 'credit_notes')
     or (tg_table_name = 'documents' and v_row ->> 'status' <> 'draft') then
    raise exception 'What was issued is cancelled, never deleted.' using errcode = 'insufficient_privilege';
  end if;
  if tg_table_name = 'customers' and (
       exists (select 1 from public.documents d where d.customer_id = old.id)
       or exists (select 1 from public.payments p where p.customer_id = old.id)) then
    raise exception 'This customer has documents.' using errcode = 'foreign_key_violation';
  end if;

  if current_user = 'authenticated' and tg_table_name <> 'documents'
     and public.current_user_role() is distinct from 'owner'
     and (v_row ->> 'made_by')::uuid is distinct from auth.uid() then
    raise exception 'Only the owner can delete this.' using errcode = 'insufficient_privilege';
  end if;
  return old;
end $$;

create or replace function public.guard_cancelling() returns trigger
  language plpgsql security invoker set search_path = public, auth, pg_temp
as $$
begin
  if old.status = 'draft' then return new; end if;
  if new.status = 'draft' or (old.status = 'void' and new.status <> 'void') then
    raise exception 'What was issued stays issued.' using errcode = 'insufficient_privilege';
  end if;
  if (new.type, new.company_id, new.currency, new.total_minor, new.line_items, new.issued_reference, new.frozen_labels)
     is distinct from (old.type, old.company_id, old.currency, old.total_minor, old.line_items, old.issued_reference, old.frozen_labels) then
    raise exception 'What was issued is never altered.' using errcode = 'insufficient_privilege';
  end if;
  if new.status = 'void' and old.status <> 'void' then
    if current_user = 'authenticated' then
      if public.current_user_role() is distinct from 'owner' then
        raise exception 'Only the owner can cancel this.' using errcode = 'insufficient_privilege';
      end if;
      if coalesce(btrim(new.cancel_reason), '') = '' then
        raise exception 'Cancelling needs a reason.' using errcode = 'check_violation';
      end if;
    end if;
    new.cancelled_at := now();
  elsif (new.cancel_reason, new.cancelled_at) is distinct from (old.cancel_reason, old.cancelled_at) then
    raise exception 'A reason stays as it was given.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

create or replace function public.guard_reversal() returns trigger
  language plpgsql security invoker set search_path = public, auth, pg_temp
as $$
begin
  if new.reversal_of_id is null or current_user <> 'authenticated' then return new; end if;
  if public.current_user_role() is distinct from 'owner' then
    raise exception 'Only the owner can cancel a payment.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(new.cancel_reason), '') = '' then
    raise exception 'Cancelling needs a reason.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

/* Money already written down is corrected by another line, never changed. */
create or replace function public.guard_ledger() returns trigger
  language plpgsql security invoker set search_path = public, pg_temp
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'A payment is never altered.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

/*
 * Who is in the business, and as what. The blanket policy of 0006 let anybody
 * in it add a person, take one out, or put themselves back in as the owner.
 */
create or replace function public.guard_people() returns trigger
  language plpgsql security invoker set search_path = public, pg_temp
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'People are added and taken out by the owner.' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

/* A business is closed by asking for it (0017), never by deleting its row. */
create or replace function public.guard_company() returns trigger
  language plpgsql security invoker set search_path = public, pg_temp
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'A business is not deleted this way.' using errcode = 'insufficient_privilege';
  end if;
  return old;
end $$;

-- ------------------------------------------------------- into the Bin, and written down

create or replace function public.keep_in_bin() returns trigger
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare
  v_row jsonb := to_jsonb(old);
  v_company uuid := (v_row ->> 'company_id')::uuid;
  v_name text;
  v_sort text;
  v_links jsonb := '{}'::jsonb;
begin
  if public.company_is_closing(v_company) then return old; end if;
  case tg_table_name
    when 'documents' then
      -- Opened, looked at and left: nobody made anything.
      if v_row ->> 'customer_id' is null and coalesce(jsonb_array_length(v_row -> 'line_items'), 0) = 0 then return old; end if;
      v_sort := v_row ->> 'type';
      v_name := coalesce(nullif(v_row ->> 'reference_override', ''), (select c.name from public.customers c where c.id = (v_row ->> 'customer_id')::uuid), '');
      v_links := jsonb_build_object(
        'quotation_of', coalesce((select jsonb_agg(r.id) from public.requests r where r.quotation_id = old.id), '[]'::jsonb),
        'converted_to', coalesce((select jsonb_agg(d.id) from public.documents d where d.converted_to_id = old.id), '[]'::jsonb));
    when 'customers' then
      v_name := v_row ->> 'name';
      v_links := jsonb_build_object('customer_of', coalesce((select jsonb_agg(r.id) from public.requests r where r.customer_id = old.id), '[]'::jsonb));
    when 'requests' then
      -- Its pages were put with another request first (one of two), so nothing went.
      if coalesce(jsonb_array_length(v_row -> 'pages'), 0) = 0 then return old; end if;
      v_name := v_row ->> 'number';
      v_sort := case when jsonb_path_exists(coalesce(v_row -> 'pages', '[]'::jsonb), '$[*].order') then 'order' else 'request' end;
    when 'items' then v_name := v_row ->> 'name';
    else v_name := v_row ->> 'description';
  end case;

  insert into public.bin (company_id, record_id, kind, name, sort, held, links, deleted_by, deleted_by_name)
  values (v_company, v_row ->> 'id', tg_table_name, coalesce(v_name, ''), v_sort, v_row, v_links, auth.uid(), public.my_name())
  on conflict (company_id, record_id) do update
    set held = excluded.held, links = excluded.links, name = excluded.name, deleted_at = now(),
        deleted_by = excluded.deleted_by, deleted_by_name = excluded.deleted_by_name;
  insert into public.activity (company_id, who, who_name, action, kind, sort, record_id, name)
  values (v_company, auth.uid(), public.my_name(), 'deleted', tg_table_name, v_sort, v_row ->> 'id', coalesce(v_name, ''));
  return old;
end $$;

/* A payment link is a line of the business's own row, so it is missed from there. */
create or replace function public.keep_links_in_bin() returns trigger
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare v_link jsonb;
begin
  if jsonb_typeof(old.payment_links) is distinct from 'array' then return new; end if;
  for v_link in select value from jsonb_array_elements(old.payment_links)
    where not coalesce(new.payment_links, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('provider', value -> 'provider'))
  loop
    insert into public.bin (company_id, record_id, kind, name, held, deleted_by, deleted_by_name)
    values (old.id, 'link:' || (v_link ->> 'provider'), 'payment_link', v_link ->> 'provider', v_link, auth.uid(), public.my_name())
    on conflict (company_id, record_id) do update set held = excluded.held, name = excluded.name, deleted_at = now(), deleted_by = excluded.deleted_by, deleted_by_name = excluded.deleted_by_name;
    insert into public.activity (company_id, who, who_name, action, kind, record_id, name)
    values (old.id, auth.uid(), public.my_name(), 'deleted', 'payment_link', 'link:' || (v_link ->> 'provider'), v_link ->> 'provider');
  end loop;
  return new;
end $$;

create or replace function public.note_cancelled() returns trigger
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare v_name text;
begin
  if tg_table_name = 'documents' then
    insert into public.activity (company_id, who, who_name, action, kind, sort, record_id, name, reason)
    values (new.company_id, auth.uid(), public.my_name(), 'cancelled', 'documents', new.type, new.id::text, coalesce(new.issued_reference, ''), new.cancel_reason);
    return null;
  end if;
  select d.issued_reference into v_name from public.payment_allocations a join public.documents d on d.id = a.invoice_id
    where a.payment_id = new.reversal_of_id order by a.invoice_id limit 1;
  insert into public.activity (company_id, who, who_name, action, kind, record_id, name, reason)
  values (new.company_id, auth.uid(), public.my_name(), 'cancelled', 'payments', new.reversal_of_id::text, coalesce(v_name, ''), new.cancel_reason);
  return null;
end $$;

-- Triggers on one table run by name, so the guard is always before the Bin.
do $$
declare t text;
begin
  foreach t in array array['documents', 'customers', 'items', 'requests', 'expenses', 'payments', 'payment_allocations', 'credit_notes'] loop
    execute format('drop trigger if exists bin_1_guard on public.%I', t);
    execute format('create trigger bin_1_guard before delete on public.%I for each row execute function public.guard_deletion()', t);
  end loop;
  foreach t in array array['documents', 'customers', 'items', 'requests', 'expenses'] loop
    execute format('drop trigger if exists bin_2_keep on public.%I', t);
    execute format('create trigger bin_2_keep before delete on public.%I for each row execute function public.keep_in_bin()', t);
  end loop;
  foreach t in array array['payments', 'payment_allocations', 'credit_notes'] loop
    execute format('drop trigger if exists guard_ledger on public.%I', t);
    execute format('create trigger guard_ledger before update on public.%I for each row execute function public.guard_ledger()', t);
  end loop;
end $$;
drop trigger if exists guard_cancelling on public.documents;
create trigger guard_cancelling before update on public.documents for each row execute function public.guard_cancelling();
drop trigger if exists note_cancelled on public.documents;
create trigger note_cancelled after update on public.documents for each row
  when (new.status = 'void' and old.status not in ('void', 'draft')) execute function public.note_cancelled();
drop trigger if exists guard_reversal on public.payments;
create trigger guard_reversal before insert on public.payments for each row execute function public.guard_reversal();
drop trigger if exists note_cancelled on public.payments;
create trigger note_cancelled after insert on public.payments for each row
  when (new.reversal_of_id is not null) execute function public.note_cancelled();
drop trigger if exists guard_people on public.users;
create trigger guard_people before insert or delete on public.users for each row execute function public.guard_people();
drop trigger if exists guard_company on public.companies;
create trigger guard_company before delete on public.companies for each row execute function public.guard_company();
drop trigger if exists keep_links_in_bin on public.companies;
create trigger keep_links_in_bin after update of payment_links on public.companies for each row
  when (old.payment_links is distinct from new.payment_links) execute function public.keep_links_in_bin();

-- ------------------------------------------------------------- out of the Bin

/*
 * Exactly as it was, under its own id and number. The owner, or whoever
 * deleted it within the last ten minutes, which is what Undo is.
 */
create or replace function public.restore_from_bin(p_record text) returns void
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare
  v_company uuid := public.current_company_id();
  v_bin public.bin%rowtype;
  v_held jsonb;
  v_customer text;
begin
  if v_company is null or auth.uid() is null then raise exception 'Not signed in.' using errcode = 'insufficient_privilege'; end if;
  select * into v_bin from public.bin where company_id = v_company and record_id = p_record for update;
  -- Back already: asked twice, done once.
  if not found then return; end if;
  if public.current_user_role() is distinct from 'owner'
     and (v_bin.deleted_by is distinct from auth.uid() or v_bin.deleted_at < now() - interval '10 minutes') then
    raise exception 'Only the owner can put this back.' using errcode = 'insufficient_privilege';
  end if;

  v_held := v_bin.held;
  if v_bin.kind = 'payment_link' then
    if exists (select 1 from public.companies where id = v_company and payment_links @> jsonb_build_array(jsonb_build_object('provider', v_held -> 'provider'))) then
      raise exception 'There is one there already.' using errcode = 'unique_violation';
    end if;
    update public.companies set payment_links = coalesce(payment_links, '[]'::jsonb) || jsonb_build_array(v_held) where id = v_company;
  else
    -- Whoever it was for, if they were deleted after it, comes back with it.
    v_customer := v_held ->> 'customer_id';
    if v_customer is not null and not exists (select 1 from public.customers where id = v_customer::uuid) then
      if exists (select 1 from public.bin where company_id = v_company and record_id = v_customer and kind = 'customers') then
        insert into public.customers select (jsonb_populate_record(null::public.customers, b.held)).* from public.bin b where b.company_id = v_company and b.record_id = v_customer;
        insert into public.activity (company_id, who, who_name, action, kind, record_id, name)
          select v_company, auth.uid(), public.my_name(), 'restored', b.kind, b.record_id, b.name from public.bin b where b.company_id = v_company and b.record_id = v_customer;
        delete from public.bin where company_id = v_company and record_id = v_customer;
      else
        v_held := v_held || '{"customer_id": null}'::jsonb;
      end if;
    end if;
    if v_bin.kind = 'requests' and v_held ->> 'quotation_id' is not null
       and not exists (select 1 from public.documents where id = (v_held ->> 'quotation_id')::uuid) then
      v_held := v_held || '{"quotation_id": null}'::jsonb;
    end if;
    -- Made again since (the same order billed twice): the newer one keeps the key.
    if v_bin.kind = 'documents' then
      if exists (select 1 from public.documents where company_id = v_company and idempotency_key = v_held ->> 'idempotency_key') then v_held := v_held || '{"idempotency_key": null}'::jsonb; end if;
      if exists (select 1 from public.documents where company_id = v_company and recurrence_key = v_held ->> 'recurrence_key') then v_held := v_held || '{"recurrence_key": null}'::jsonb; end if;
    end if;
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, $1)).*', v_bin.kind) using v_held;
    update public.requests set quotation_id = p_record::uuid
      where company_id = v_company and quotation_id is null and id in (select (jsonb_array_elements_text(v_bin.links -> 'quotation_of'))::uuid);
    update public.documents set converted_to_id = p_record::uuid
      where company_id = v_company and converted_to_id is null and id in (select (jsonb_array_elements_text(v_bin.links -> 'converted_to'))::uuid);
    update public.requests set customer_id = p_record::uuid
      where company_id = v_company and customer_id is null and id in (select (jsonb_array_elements_text(v_bin.links -> 'customer_of'))::uuid);
  end if;
  delete from public.bin where company_id = v_company and record_id = p_record;
  insert into public.activity (company_id, who, who_name, action, kind, sort, record_id, name)
  values (v_company, auth.uid(), public.my_name(), 'restored', v_bin.kind, v_bin.sort, p_record, v_bin.name);
end $$;

/*
 * Gone for good: all of it, by the owner, or what has been there 30 days, by
 * whoever opens the app first. Answers with the pictures nothing uses now.
 */
create or replace function public.empty_bin(p_old_only boolean) returns jsonb
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare
  v_company uuid := public.current_company_id();
  v_count integer;
  v_pictures jsonb;
begin
  if v_company is null or auth.uid() is null then raise exception 'Not signed in.' using errcode = 'insufficient_privilege'; end if;
  if p_old_only is distinct from true and public.current_user_role() is distinct from 'owner' then
    raise exception 'Only the owner can empty the Bin.' using errcode = 'insufficient_privilege';
  end if;
  with gone as (
    delete from public.bin where company_id = v_company and (p_old_only is distinct from true or deleted_at < now() - interval '30 days')
    returning kind, held
  )
  select (select count(*) from gone), (
    select jsonb_agg(a.id) from public.assets a
    where a.company_id = v_company and a.kind = 'request_page'
      and exists (select 1 from gone g where g.kind = 'requests' and position(a.id::text in g.held ->> 'pages') > 0)
      and not exists (select 1 from public.requests r where r.company_id = v_company and position(a.id::text in r.pages::text) > 0)
  ) into v_count, v_pictures;
  if v_count > 0 and p_old_only is distinct from true then
    insert into public.activity (company_id, who, who_name, action, kind, name)
    values (v_company, auth.uid(), public.my_name(), 'emptied', 'bin', v_count::text);
  end if;
  return coalesce(v_pictures, '[]'::jsonb);
end $$;

-- ------------------------------------------------------------ moving a payment

/*
 * Money taken before its bill was made, put on that bill. Nothing is taken
 * back: the same sum, currency and customer, so anybody may, in one step.
 */
create or replace function public.move_payment(p_payment uuid, p_idempotency_key text, p_allocations jsonb, p_reason text) returns jsonb
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare
  v_company uuid := public.current_company_id();
  v_old public.payments%rowtype;
  v_new public.payments%rowtype;
begin
  if v_company is null or auth.uid() is null then raise exception 'Not signed in.' using errcode = 'insufficient_privilege'; end if;
  select * into v_old from public.payments where id = p_payment and company_id = v_company and reversal_of_id is null for update;
  if not found then raise exception 'No such payment.' using errcode = 'no_data_found'; end if;
  select * into v_new from public.payments where company_id = v_company and idempotency_key = p_idempotency_key;
  if not found then
    if exists (select 1 from public.payments where reversal_of_id = p_payment) then raise exception 'That payment was cancelled.' using errcode = 'check_violation'; end if;
    -- On a bill already is a payment made, and only the owner undoes one.
    if exists (select 1 from public.payment_allocations where payment_id = p_payment) then raise exception 'That payment is on a bill.' using errcode = 'insufficient_privilege'; end if;
    if (select coalesce(sum((value ->> 'amount_minor')::bigint), 0) from jsonb_array_elements(p_allocations)) > v_old.amount_minor
       or exists (select 1 from jsonb_array_elements(p_allocations) where not exists (
            select 1 from public.documents d where d.id = (value ->> 'invoice_id')::uuid and d.company_id = v_company and d.customer_id is not distinct from v_old.customer_id)) then
      raise exception 'That does not fit the payment.' using errcode = 'check_violation';
    end if;
    insert into public.payments (company_id, customer_id, currency, amount_minor, paid_at, method, reference, source, reversal_of_id, cancel_reason, idempotency_key)
    values (v_company, v_old.customer_id, v_old.currency, v_old.amount_minor, now(), v_old.method, v_old.reference, v_old.source, v_old.id, p_reason, p_idempotency_key || ':back');
    insert into public.payments (company_id, customer_id, currency, amount_minor, paid_at, method, reference, source, idempotency_key)
    values (v_company, v_old.customer_id, v_old.currency, v_old.amount_minor, v_old.paid_at, v_old.method, v_old.reference, v_old.source, p_idempotency_key)
    returning * into v_new;
    insert into public.payment_allocations (company_id, payment_id, invoice_id, amount_minor)
      select v_company, v_new.id, (value ->> 'invoice_id')::uuid, (value ->> 'amount_minor')::bigint from jsonb_array_elements(p_allocations);
  end if;
  return jsonb_build_object('payment', to_jsonb(v_new), 'allocations',
    coalesce((select jsonb_agg(to_jsonb(a) order by a.invoice_id) from public.payment_allocations a where a.payment_id = v_new.id), '[]'::jsonb));
end $$;

-- -------------------------------------------------------------------- people

/* A colleague's role: the owner's to say, and there is always an owner. */
create or replace function public.set_role(p_user uuid, p_role text) returns void
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare v_company uuid := public.current_company_id(); v_name text;
begin
  if v_company is null or public.current_user_role() is distinct from 'owner' then
    raise exception 'Only the owner can change this.' using errcode = 'insufficient_privilege';
  end if;
  if p_role not in ('owner', 'staff') then raise exception 'Owner or staff.' using errcode = 'check_violation'; end if;
  perform 1 from public.users where company_id = v_company for update;
  if p_role = 'staff' and not exists (select 1 from public.users where company_id = v_company and role = 'owner' and id <> p_user) then
    raise exception 'A business always has an owner.' using errcode = 'check_violation';
  end if;
  update public.users set role = p_role where id = p_user and company_id = v_company and role <> p_role
    returning coalesce(nullif(btrim(display_name), ''), email, '') into v_name;
  if found then
    insert into public.activity (company_id, who, who_name, action, kind, sort, record_id, name)
    values (v_company, auth.uid(), public.my_name(), 'role', 'users', p_role, p_user::text, v_name);
  end if;
end $$;

create or replace function public.invite_staff(p_email text, p_in boolean) returns void
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare v_company uuid := public.current_company_id();
begin
  if v_company is null or public.current_user_role() is distinct from 'owner' then
    raise exception 'Only the owner can change this.' using errcode = 'insufficient_privilege';
  end if;
  if p_in then
    insert into public.staff_invites (company_id, email) values (v_company, lower(btrim(p_email))) on conflict do nothing;
  else
    delete from public.staff_invites where company_id = v_company and email = lower(btrim(p_email));
  end if;
end $$;

/*
 * Somebody signed in with no business yet: the one that has asked for them, if
 * their address has been shown to be theirs. They say yes: nobody is put in a
 * business because a stranger typed their address.
 */
create or replace function public.business_asking() returns jsonb
  language sql stable security definer set search_path = public, auth, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'name', c.name)
    from auth.users u
    join public.staff_invites i on i.email = lower(u.email)
    join public.companies c on c.id = i.company_id
   where u.id = auth.uid() and u.email_confirmed_at is not null
     and not exists (select 1 from public.users m where m.id = u.id)
   order by i.at desc limit 1
$$;

create or replace function public.join_business(p_company uuid) returns void
  language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare v_email text;
begin
  select lower(u.email) into v_email from auth.users u
    join public.staff_invites i on i.email = lower(u.email) and i.company_id = p_company
    where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then raise exception 'Nobody has asked for you.' using errcode = 'insufficient_privilege'; end if;
  -- In one already: never moved out of it.
  insert into public.users (id, company_id, email, role) values (auth.uid(), p_company, v_email, 'staff') on conflict (id) do nothing;
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('company_id', (select company_id from public.users where id = auth.uid())) where id = auth.uid();
  delete from public.staff_invites where email = v_email and company_id = p_company;
end $$;

-- 0016 let somebody with a permission change a role. Only the owner does.
create or replace function public.guard_user_privileges() returns trigger
  language plpgsql security invoker set search_path = public, auth, pg_temp
as $$
begin
  if current_user = 'authenticated'
     and (new.role, new.permissions, new.company_id, new.id) is distinct from (old.role, old.permissions, old.company_id, old.id)
     and public.current_user_role() is distinct from 'owner' then
    raise exception 'You do not have permission to change staff roles.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

revoke all on function public.restore_from_bin(text), public.empty_bin(boolean), public.move_payment(uuid, text, jsonb, text),
  public.set_role(uuid, text), public.invite_staff(text, boolean), public.business_asking(), public.join_business(uuid) from public, anon;
grant execute on function public.restore_from_bin(text), public.empty_bin(boolean), public.move_payment(uuid, text, jsonb, text),
  public.set_role(uuid, text), public.invite_staff(text, boolean), public.business_asking(), public.join_business(uuid) to authenticated;

-- So that the app finds the new columns and functions at once.
notify pgrst, 'reload schema';
