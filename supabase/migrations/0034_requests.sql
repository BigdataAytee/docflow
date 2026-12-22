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
