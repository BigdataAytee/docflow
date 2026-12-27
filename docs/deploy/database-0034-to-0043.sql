-- DocFlow: every database change from 0034 to 0043, to paste once into
-- Supabase, SQL Editor, New query, Run.
--
-- It is all or nothing: if anything stops it, nothing is changed. It adds, and
-- deletes no record. Made from supabase/migrations; `src/sweeps/paste.test.ts`
-- fails when the two disagree.

begin;

do $$
begin
  if to_regclass('public.companies') is null then
    raise exception 'The earlier changes, 0001 to 0033, are not in this project yet. Nothing was changed.';
  end if;
  if to_regclass('public.requests') is not null then
    raise exception 'These changes, or some of them, are already here. Nothing was changed.';
  end if;
end $$;

-- ==== 0034_requests.sql
-- DocFlow — REQUESTS: the enquiry inbox, server side.
--
-- Not a v6 section: the owner's addition of 22 Dec 2026. The enquiries that
-- start a sale were arriving as screenshots of somebody else's email and
-- living in the phone's gallery, which cannot be sorted by deadline, cannot
-- say whether it was already quoted, and holds the same forwarded RFQ twice
-- with nothing to mark it.
--
-- WHAT THIS IS NOT: a document. No reference, no frozen labels, no total, no
-- line prices, no issue and no PDF — so it is not a row in `documents` with
-- some columns left null, which is what a "type" would have made it. §D's
-- terminology is for what a customer receives; this is the owner's own note.
--
-- SHAPE MIRRORS THE DEVICE, column for column, because sync compares the two
-- (`src/data/sqlite/schema.ts` version 20).
--
-- THE NUMBER IS UNIQUE PER COMPANY, and that index is the whole guarantee.
-- The device mints REQ-0013 as one past the highest it can see, inside the
-- transaction that writes the row; this catches what that cannot see — a
-- second phone that was offline and minted the same one. The loser is
-- renumbered by the device rather than refused: a screenshot of an enquiry is
-- never lost over a label.

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  -- `REQ-0013`. Internal: printed on nothing, shared with nobody, which is
  -- why it carries no device tag the way an issued reference does (§M).
  number text not null,
  -- Null until the buyer is matched to a contact. The NAME the screenshot
  -- carried is kept either way: matching is a judgement, and the thing the
  -- email actually said is the evidence for it.
  customer_id uuid references public.customers(id) on delete set null,
  buyer_name text,
  -- The buyer's own reference — `080743`, `P012717`. Theirs, never generated,
  -- and the second of the two duplicate checks: the same RFQ forwarded again
  -- has different bytes and this same string.
  buyer_reference text,
  delivery_location text,
  -- Calendar days, never instants, like every other date in this schema: an
  -- enquiry that arrived "at 23:40 UTC" belongs to a different day in Lagos.
  received_at date not null,
  -- The RFQ's own closing date, when it states one. Null when it does not —
  -- never a guessed one (§N: missing fields stay blank).
  deadline_at date,
  changed_at timestamptz not null default now(),
  -- The quotation this was answered by. ON DELETE SET NULL rather than
  -- cascade: deleting a quotation must leave the enquiry standing and waiting
  -- again, which is exactly what the derived status then reports.
  quotation_id uuid references public.documents(id) on delete set null,
  -- The lines as read off the screenshots: description, quantity in
  -- milli-units, the buyer's part number, the unit. NO PRICES — a request is
  -- what somebody asked for, and what it is worth is the quotation's answer
  -- (Rule #3).
  line_items jsonb not null default '[]'::jsonb,
  -- One entry per screenshot: the asset id of the image, its SHA-256
  -- fingerprint, and the on-device OCR text, kept verbatim (§N). The bytes
  -- themselves are in `assets`, which is the one place images live.
  pages jsonb not null default '[]'::jsonb,
  idempotency_key text,
  version integer not null default 1,
  created_at timestamptz not null default now()
);

create unique index requests_number_idx on public.requests (company_id, number);
create unique index requests_idempotency_key on public.requests (company_id, idempotency_key);
create index requests_company_id_idx on public.requests (company_id);
-- The list sorts by these; the badge counts the ones with no live quotation.
create index requests_received_idx on public.requests (company_id, received_at desc);
create index requests_deadline_idx on public.requests (company_id, deadline_at);

-- THE HIGH-WATER MARK, one row per company, which only ever goes up.
--
-- A request can be DELETED, unlike a document, which is voided — so the
-- highest number still present is not the highest ever handed out. Without
-- this, deleting REQ-0002 hands the next request REQ-0002, and somebody may
-- have written that number on a quotation they sent. The device keeps the
-- same mark in its own schema (version 20) and the two agree by construction:
-- both call `mintRequestNumber`, which takes the mark and the rows present
-- and steps past whichever is higher.
create table public.request_numbers (
  company_id uuid primary key references public.companies(id) on delete cascade,
  minted integer not null default 0 check (minted >= 0)
);

alter table public.request_numbers enable row level security;
alter table public.request_numbers force row level security;

create policy company_isolation on public.request_numbers
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update on public.request_numbers to authenticated;

-- §P. Enabled AND forced, like every other table — ENABLE alone exempts the
-- table owner, which would let owner-privileged code read across companies
-- while a two-account denial test still passed.
alter table public.requests enable row level security;
alter table public.requests force row level security;

create policy company_isolation on public.requests
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on public.requests to authenticated;

-- A request may only name a customer and a quotation of the SAME company.
--
-- The policy above scopes the row by its own `company_id`, which is a
-- different claim: a caller could otherwise insert a row carrying their own
-- company id that points at somebody else's customer, and the policy would
-- allow it. RLS answers "may I write this row", not "is this row internally
-- consistent". This answers the second question, exactly as
-- `recurrence_matches_document` does in 0021 — same reasoning, same
-- SECURITY DEFINER, and for the same reason: the guard is the JOINED company
-- id, not visibility, so the refusal reads as being about ownership rather
-- than about a row that appears not to exist.
create or replace function public.request_links_match_company()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.customer_id is not null and not exists (
    select 1 from public.customers c
    where c.id = new.customer_id and c.company_id = new.company_id
  ) then
    raise exception 'A request must name a customer belonging to the same company (v6 P).';
  end if;

  if new.quotation_id is not null and not exists (
    select 1 from public.documents d
    where d.id = new.quotation_id and d.company_id = new.company_id
  ) then
    raise exception 'A request must name a quotation belonging to the same company (v6 P).';
  end if;

  return new;
end $$;

create trigger requests_links_match_company
  before insert or update on public.requests
  for each row execute function public.request_links_match_company();

comment on table public.requests is
  'Customer enquiries before they are quoted. Not a document: no reference, no total, no PDF.';
comment on column public.requests.number is
  'REQ-0013. Internal only: never printed, never shared, unique per company.';
comment on column public.requests.pages is
  'One entry per screenshot: asset id, SHA-256 fingerprint, and on-device OCR text.';

-- ==== 0035_picture_reads.sql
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

-- ==== 0036_document_terms.sql
-- What one document says under its totals: delivery time, availability, how VAT
-- stands. companies.document_note says the same thing on every document, which
-- is no use for "delivery in 3 weeks".
--
-- Nullable, and it stays nullable: a document with none prints none.
alter table public.documents add column if not exists terms text;

-- ==== 0037_assistant.sql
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

-- ==== 0038_document_whole.sql
-- What a document has on a device and lost on its way here.
--
-- payment_id was written by the app and never existed, so a receipt made from
-- a payment was refused. The discount and the design were not sent at all: the
-- same quotation came back at its full price and in the business's usual look.
alter table public.documents
  add column if not exists payment_id uuid references public.payments(id) on delete set null,
  add column if not exists discount_rate_ppm integer,
  add column if not exists show_logo boolean,
  add column if not exists brand_colour text;

create index if not exists documents_payment_id_idx on public.documents (payment_id);

-- 32 bits stop at about 21 million naira. Every other amount has 64.
alter table public.documents alter column billed_total_minor type bigint;

-- ==== 0039_deliveries.sql
-- Deliveries against an order.
--
-- What is still owed is worked out from the waybills every time and is in no
-- column. These are the two things that cannot be worked out: what an issued
-- waybill SAID was still to follow, so its paper never changes, and the owner's
-- note on why something has not gone.
alter table public.documents
  add column if not exists still_to_follow jsonb,
  add column if not exists delivery_notes jsonb;

comment on column public.documents.still_to_follow is
  'Waybills: [{description, quantityMilli}] as printed at issue. Empty: the order was complete. Never read as what is owed.';
comment on column public.documents.delivery_notes is
  'Orders: {line id: why it has not gone}. Private to the business, never printed.';

-- ==== 0040_nothing_to_deliver.sql
-- An invoice for work, or for goods handed over the counter, will never have a
-- waybill, and nothing in the records can say so but the person who made it.
-- What is owed is still worked out: this only says there is nothing to work out.
alter table public.documents
  add column if not exists nothing_to_deliver boolean;

comment on column public.documents.nothing_to_deliver is
  'Invoices: said by a person. Ignored once a waybill has gone out against it.';

-- ==== 0041_picture_switch.sql
-- One switch for the whole business: whether its pictures may go to Google.
--
-- A switch on a phone answers for that phone. The owner answers for everybody,
-- so this one is asked by the server, before a picture is sent anywhere.

/* A business with no row has it on. Only its owner says otherwise. */
create table public.picture_switch (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null,
  changed_by uuid references public.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.picture_switch enable row level security;
alter table public.picture_switch force row level security;
revoke all on public.picture_switch from anon, authenticated;
grant all on public.picture_switch to service_role;

-- ==== 0042_request_pages.sql
-- A picture of an enquiry is one of the things kept here (0034), and the list
-- of what may be kept never learned its name: signed in, every picture added
-- to Requests was refused.
alter table public.assets
  drop constraint if exists assets_kind_check;

alter table public.assets
  add constraint assets_kind_check
    check (kind in ('signature', 'delivery_photo', 'expense_photo', 'logo', 'item_photo', 'request_page'));

-- ==== 0043_item_barcode.sql
-- What is printed on the goods, so scanning them again finds the item.
--
-- Not unique: two devices may name the same box before they hear of each
-- other, and refusing the second would lose what somebody typed.

alter table public.items add column barcode text;

create or replace function public.remember_item(
  p_idempotency_key text,
  p_item jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_company uuid := public.current_company_id();
  v_item public.items%rowtype;
  v_name text := p_item ->> 'name';
begin
  if v_company is null then
    raise exception 'Not signed in.' using errcode = 'insufficient_privilege';
  end if;
  if v_name is null or btrim(v_name) = '' then
    raise exception 'An item needs a name.' using errcode = 'check_violation';
  end if;

  -- A replay of THIS mutation must not raise the count a second time. The key
  -- is checked before anything is written, exactly as the repositories do it
  -- for an update (§M).
  select * into v_item
    from public.items
   where company_id = v_company and idempotency_key = p_idempotency_key;
  if v_item.id is not null then
    return to_jsonb(v_item);
  end if;

  insert into public.items (
    company_id, name, unit, last_price_minor, currency, barcode, times_used, idempotency_key
  )
  values (
    v_company,
    v_name,
    p_item ->> 'unit',
    (p_item ->> 'last_price_minor')::bigint,
    p_item ->> 'currency',
    p_item ->> 'barcode',
    1,
    p_idempotency_key
  )
  on conflict (company_id, lower(name)) do update
    set
      -- The count is incremented in place. Never read-then-written.
      times_used = public.items.times_used + 1,
      -- The LAST price, so the catalogue offers what was charged most
      -- recently — but only when this use carried one. A blank must not
      -- erase the price that is there (§L2).
      last_price_minor = coalesce(excluded.last_price_minor, public.items.last_price_minor),
      currency = coalesce(excluded.currency, public.items.currency),
      unit = coalesce(excluded.unit, public.items.unit),
      barcode = coalesce(excluded.barcode, public.items.barcode),
      -- The name is NOT overwritten: the existing spelling wins, so
      -- "cement" typed later does not re-case a catalogue entry the owner
      -- deliberately wrote as "Cement".
      idempotency_key = excluded.idempotency_key,
      updated_at = now()
  returning * into v_item;

  return to_jsonb(v_item);
end $$;

-- ==== Written down, so that `supabase db push` does not run them again.
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name) values
    ('0034', 'requests'),
    ('0035', 'picture_reads'),
    ('0036', 'document_terms'),
    ('0037', 'assistant'),
    ('0038', 'document_whole'),
    ('0039', 'deliveries'),
    ('0040', 'nothing_to_deliver'),
    ('0041', 'picture_switch'),
    ('0042', 'request_pages'),
    ('0043', 'item_barcode')
    on conflict (version) do nothing;
  end if;
end $$;

commit;
