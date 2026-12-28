-- DocFlow: every database change up to 0043, to paste once into Supabase,
-- SQL Editor, New query, Run. For a project that has 0001 to 0021.
--
-- 0022 to 0033 may be there already, all or some: each of them says "if it is
-- not there", so it is done again without harm. 0026 is left out: it only takes
-- away a column nothing reads, and this file takes nothing away.
--
-- It is all or nothing: if anything stops it, nothing is changed. Made from
-- supabase/migrations; `src/sweeps/paste.test.ts` fails when the two disagree.

begin;

do $$
begin
  if to_regclass('public.recurrences') is null then
    raise exception 'The earlier changes, 0001 to 0021, are not all in this project yet. Nothing was changed.';
  end if;
  if to_regclass('public.requests') is not null then
    raise exception 'These changes, or some of them, are already here. Nothing was changed.';
  end if;
end $$;

-- ==== 0022_company_contact.sql
-- How a customer reaches the business (§F, §I).
--
-- Every document the legacy app produced ends in a footer strip — phone,
-- email, website, centred under a hairline — and ours ended in white space.
-- A quotation with no way to reply to it is the one document nobody can act
-- on, and §E's companies row had nowhere to put any of the three: `phone`
-- and `email` existed on CUSTOMERS, never on the business itself.
--
-- All three nullable, and they stay nullable. Rule #1: no new required field,
-- ever. An owner who fills none gets a document with no footer strip rather
-- than a form that will not let them past — the strip prints whichever of the
-- three are there and hides itself when none are.
alter table public.companies add column if not exists phone text;
alter table public.companies add column if not exists email text;
alter table public.companies add column if not exists website text;

-- ==== 0023_reference_override.sql
-- §G's pencil: the owner's own document number.
--
-- "Number & dates" has carried a pencil beside the reference since the
-- prototype, with nothing behind it. This is where what they type goes.
--
-- Who needs it: somebody migrating from a paper book or another app, whose
-- next invoice has to be DR-INV-0413 because that is what follows the one
-- they wrote last week. Without it they run two numbering systems side by
-- side, and "invoice 412" becomes a question nobody can answer.
--
-- Nullable, and it stays nullable (Rule #1): almost every document uses the
-- generated sequence, and clearing the box asks for that back.
--
-- UNIQUENESS IS ALREADY HANDLED and deliberately not repeated here.
-- `documents_issued_reference_unique (company_id, type, issued_reference)`
-- from 0002 is what stops two documents sharing a number, whether the number
-- was generated or typed. An override that collides is refused by that
-- constraint at the moment of issue — the only check that cannot race.
alter table public.documents add column if not exists reference_override text;

-- ==== 0024_document_rates.sql
-- The rate this document was issued at (§D, §K, Rule #5).
--
-- The rates lived only on `companies`, so a document had no rate of its own
-- and every render read whatever the company default is TODAY. Change the VAT
-- rate in Settings and an invoice issued last year re-prints with this year's
-- percentage beside a total that was frozen at the old one — a document that
-- disagrees with itself.
--
-- Rule #5 freezes reference, totals and labels at issue. The rate belongs in
-- that list: it is the explanation of the figure, and an explanation that
-- drifts from what it explains is worse than none.
--
-- Nullable, and it stays nullable. Null means "this was issued before the
-- column existed, or is still a draft" — the reader falls back to the company
-- default, which is exactly what it did before.
--
-- PARTS PER MILLION, like every rate in §K: 7.5% is 75000. Integers, never
-- floats, the same rule that governs amounts (Rule #3).
alter table public.documents add column if not exists tax_rate_ppm integer;
alter table public.documents add column if not exists wht_rate_ppm integer;

-- ==== 0025_document_note.sql
-- The NOTE TO CUSTOMER block every legacy document ends with (§I).
--
-- "Thank you for your continued business. Payment is due within 14 days." —
-- the same sentence on every invoice, which is what makes it a COMPANY
-- setting rather than something typed per document. Our pages had no such
-- block at all, so the one place an owner says their payment terms in their
-- own words did not exist.
--
-- Nullable, and it stays nullable (Rule #1). No note prints no block — never
-- an empty heading with nothing under it.
alter table public.companies add column if not exists document_note text;

-- ==== 0027_recipient_signature.sql
-- The recipient's own mark, which had nowhere of its own to go (§E, §I, §P).
--
-- `signature_asset_id` sits in this table's §E waybill group, beside
-- `signer_name` and `signed_at` — and the app reads it as the BUSINESS's
-- signature: the one printed at the foot of every document under the
-- localised "DISPATCHED BY" / "AUTHORISED SIGNATURE" caption, copied onto a
-- draft from `companies.default_signature_asset_id`.
--
-- Signing a delivery then wrote the CUSTOMER's drawn mark into that same
-- column. Two consequences, both of them on the printed page:
--
--   · the customer's hand appeared under "DISPATCHED BY" with the business's
--     name beneath it — a delivery note attributing the recipient's signature
--     to the sender;
--   · the "RECEIVED BY" block they had actually signed stayed empty, a
--     heading over a blank rule on every signed delivery there has ever been.
--
-- And it destroyed the business's own mark on that document, because the two
-- meanings shared one column.
--
-- Two marks, two columns. Nullable, because most documents are never signed
-- for (Rule #1), and sealed with the rest of the delivery evidence (§P):
-- written once with the transition to delivered, never edited after.
alter table public.documents
  add column if not exists signer_signature_asset_id uuid references public.assets(id);

-- The signing LINK performs the same act for somebody with no account (§G,
-- §P), so it lands in the same place. This is `apply_public_link` from 0007
-- with one line changed — the parameter list is identical, so this replaces
-- the function rather than overloading it, and the edge function that calls
-- it needs no change.
create or replace function public.apply_public_link(
  p_document_id uuid,
  p_status text,
  p_signer_name text,
  p_signer_role text,
  p_signed_at timestamptz,
  p_signature_asset_id uuid,
  p_token_hash text,
  p_consumed_at timestamptz
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current text;
  v_type text;
begin
  -- Lock the document for the length of the transaction, so two customers
  -- pressing sign at the same moment cannot both pass the checks below.
  select status, type into v_current, v_type
  from public.documents
  where id = p_document_id
  for update;

  if v_current is null then
    raise exception 'no such document';
  end if;

  -- The lifecycle, restated where the server can enforce it (§P: "the server
  -- revalidates against this same table and rejects invalid transitions").
  if v_type = 'quotation' then
    if v_current not in ('issued', 'sent') or p_status not in ('accepted', 'rejected') then
      raise exception 'not answerable';
    end if;
  elsif v_type = 'waybill' then
    if v_current not in ('dispatched', 'in_transit') or p_status <> 'delivered' then
      raise exception 'not answerable';
    end if;
    -- A mark with nobody behind it is not evidence, and a name with no mark
    -- is not a signature (§P).
    if p_signer_name is null or p_signature_asset_id is null then
      raise exception 'incomplete evidence';
    end if;
  else
    raise exception 'not answerable';
  end if;

  -- The token dies here, in the same transaction, and only if it was still
  -- alive. A second press finds nothing to consume and the whole thing rolls
  -- back rather than signing twice.
  update public.document_signing_tokens
  set consumed_at = p_consumed_at
  where token_hash = p_token_hash
    and document_id = p_document_id
    and consumed_at is null
    and expires_at > p_consumed_at;

  if not found then
    raise exception 'link already used or expired';
  end if;

  update public.documents
  set status = p_status,
      signer_name = coalesce(p_signer_name, signer_name),
      signer_role = coalesce(p_signer_role, signer_role),
      signed_at = coalesce(p_signed_at, signed_at),
      -- THE RECIPIENT'S column, not the business's. See the header above.
      signer_signature_asset_id =
        coalesce(p_signature_asset_id, signer_signature_asset_id),
      updated_at = now()
  where id = p_document_id;

  -- §P's append-only audit log: who, what, when. "public_link" rather than a
  -- user, because there is no account behind this.
  insert into public.audit_log (company_id, device_id, action, entity, record_id, at)
  select company_id, 'public_link', p_status, 'document', p_document_id, p_consumed_at
  from public.documents where id = p_document_id;
end;
$$;

-- Restated because `create or replace` keeps the old grants only if they were
-- not reset; saying it again costs nothing and cannot be forgotten (§P).
revoke all on function public.apply_public_link from public, anon, authenticated;

-- ==== 0028_bills_balance_of.sql
-- Billing the remainder of a part-paid invoice (§G, §K, Rule #5).
--
-- A customer pays ₦50,000 against a ₦145,000 invoice. The original is issued
-- and therefore frozen — its reference, totals and labels cannot move — so the
-- ₦95,000 still owed has to be asked for on a new document. Until now the
-- owner built that by hand, retyping the balance from the screen behind them.
--
-- ONE DEBT ASKED FOR TWICE, not two debts. Without a link the pair read as two
-- separate charges for the same goods, to the owner and to the customer alike.
-- Both ends name each other through this column.
--
-- It touches no money. The original keeps its own balance and its own
-- allocations; nothing is settled, moved or double-counted by creating the
-- follow-up. Nullable, because almost no invoice is one (Rule #1).
alter table public.documents
  add column if not exists bills_balance_of_id uuid references public.documents(id);

-- Read the same way every other document link is: the owner's own rows only.
-- No policy change is needed — `documents` is already scoped by company_id and
-- this column adds no new reachability — but the index is worth having,
-- because "what followed this invoice" is asked from the invoice's own screen.
create index if not exists documents_bills_balance_of_id_idx
  on public.documents (bills_balance_of_id)
  where bills_balance_of_id is not null;

-- ==== 0029_receipt_balance.sql
-- What a receipt's payment left owing on the invoice it settled (§I, Rule #5).
--
-- A customer holding a receipt for ₦500,000 against a ₦1,000,000 invoice needs
-- to know they still owe ₦500,000. The app knew and did not print it, so the
-- paper answered half the question it exists to answer.
--
-- FROZEN AT ISSUE, which is the whole reason this is a column rather than a
-- computation. Worked out at print time it would say something different every
-- time the PDF was opened, as later payments arrived — so the sheet in a
-- customer's hand and the one in their email would disagree about a figure
-- neither of them can have changed. Rule #5 freezes the reference, the totals
-- and the labels for exactly this reason; the balance is the same kind of fact.
--
-- Nullable, and the null MEANS something: a standalone receipt settles no debt
-- and reports the state of none. Zero is different again — a debt this payment
-- cleared, which prints "Paid in full" rather than a zero that reads as an
-- oversight.
alter table public.documents
  add column if not exists balance_after_minor bigint;

-- ==== 0030_receipt_picture.sql
-- The rest of the picture a receipt has to carry (§I, Rule #5).
--
-- A customer holding a receipt for ₦500,000 needs to see what the bill was,
-- what had already been paid, what they just handed over, and what is left.
-- The amount alone answers one of those four, and `balance_after_minor` a
-- second; these are the other two.
--
-- FROZEN for the same reason as the balance. Recomputed at print time, the
-- sheet in a customer's hand and the one in their email would disagree as
-- later payments arrived — about figures neither of them can have changed.
--
-- Both nullable, and the null means something: a standalone cash receipt
-- settles no invoice and has no such picture to show.
alter table public.documents
  add column if not exists invoice_total_minor bigint,
  add column if not exists paid_before_minor bigint;

-- ==== 0031_item_photos.sql
-- A picture of the goods, on the line item (§E, §G step 2, §I).
--
-- §E has listed "image asset id" among a line item's fields since the spec was
-- written, §G step 2 asks for "a card with optional photo" and §I for "a
-- thumbnail if a photo was attached". Nothing could attach one, because the
-- line item had no such field and `assets.kind` had no such value.
--
-- NO COLUMN IS ADDED FOR THE LINE ITEM ITSELF. Line items are stored as JSON
-- on both sides, so the id rides along inside `documents.line_items` and old
-- rows simply have no photo. What needs changing is the kind a photo can be
-- stored under: the check constraint would refuse it.
--
-- The constraint is dropped and rebuilt rather than widened in place, because
-- Postgres has no "alter check". Its name is the one Postgres generated when
-- 0007 added the column without naming it; `if exists` makes this safe on a
-- database where that add was a no-op.
alter table public.assets
  drop constraint if exists assets_kind_check;

alter table public.assets
  add constraint assets_kind_check
    check (kind in ('signature', 'delivery_photo', 'expense_photo', 'logo', 'item_photo'));

-- ==== 0032_payment_links.sql
-- The payment links a trader pasted in, and the ones one document uses (§J).
--
-- §J's list has always included provider methods — "Bank transfer, Paystack,
-- Flutterwave, cash on delivery, PayPal" — and the only one a customer could
-- actually be told how to use was the bank account. Switching the others on
-- printed a bare name under "Other payment methods" with no address behind
-- it: a line saying "PayPal" and nothing a customer could open.
--
-- JSON, like bank_fields and line_items, because the shape is a LIST whose
-- length is the point: a trader may hold as many as they hold. A column per
-- provider would cap that at however many providers existed the day this ran.
--
-- NOTHING IS CONFIGURED SERVER-SIDE. Each entry is {provider, value} where
-- value is a link the trader already had and pasted — no keys, no tokens, no
-- provider integration, and nothing here that a client is not allowed to
-- write. RLS on both tables is unchanged and still company-scoped.
alter table public.companies
  add column if not exists payment_links jsonb;

-- NULL on every existing row and on almost every new one: absent means "use
-- whatever the business has", which is what nearly every document wants.
-- Only a document that added a method or switched one off for itself carries
-- a list, and an issued one keeps what it was issued with (§M, Rule #5).
alter table public.documents
  add column if not exists payment_links jsonb;

-- ==== 0033_balance_statement.sql
-- A balance invoice is a STATEMENT, not a second bill (§K, Rule #3, Rule #5).
--
-- It carries the original's items so the customer can see what they bought,
-- states the original's frozen total, deducts every payment with the day it
-- arrived, and asks for the remainder:
--
--     Cement 50kg x 20 ........ N100,000
--     Labour 6 hrs .............. N45,000
--     Invoice total ........ N145,000
--     Less: paid on 21 Sep ...... -N50,000
--     Balance due .......... N95,000
--
-- `billed_total_minor` is the ORIGINAL's total, frozen at its issue. The
-- balance is that minus the deductions and is never recomputed from the
-- carried lines: that total settled when the original was issued, and the
-- customer is already holding a document that says so.
--
-- `deductions` is jsonb rather than a table for the same reason
-- `payment_links` is: it is a frozen snapshot printed on one document, not a
-- ledger. The ledger already has the payments; these are the copy that stops
-- changing once the statement is issued (Rule #5), so that reopening a sent
-- document never adds a line to it.
--
-- Both are NULL on every ordinary invoice and on every row that exists today.

alter table documents add column if not exists billed_total_minor integer;
alter table documents add column if not exists deductions jsonb;

comment on column documents.billed_total_minor is
  'Balance invoices: the original invoice total, frozen at the original''s issue (v6 K, Rule 5).';
comment on column documents.deductions is
  'Balance invoices: [{paidAt, amountMinor}] already received, frozen at issue (v6 K, Rule 3).';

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
    ('0022', 'company_contact'),
    ('0023', 'reference_override'),
    ('0024', 'document_rates'),
    ('0025', 'document_note'),
    ('0027', 'recipient_signature'),
    ('0028', 'bills_balance_of'),
    ('0029', 'receipt_balance'),
    ('0030', 'receipt_picture'),
    ('0031', 'item_photos'),
    ('0032', 'payment_links'),
    ('0033', 'balance_statement'),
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
