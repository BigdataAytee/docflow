/**
 * The on-device schema (§E, §Q Phase 4).
 *
 * This mirrors the RECORD shapes in `src/data/repositories/types.ts`, not the
 * Postgres migrations column for column. The two databases answer different
 * questions: Postgres is the shared server truth with RLS drawing the company
 * boundary (§P), while this file is one company's working copy on one phone.
 * Transcribing nineteen migrations into SQLite would add columns no screen
 * reads, and Rule #1 says the machinery stays invisible — including to the
 * next person who has to change it.
 *
 * Four rules are enforced by the schema itself rather than by the code above:
 *
 *  · **Money is integer minor units** (Rule #3). Every amount column is
 *    INTEGER, and `strict` tables make that a constraint rather than a habit —
 *    SQLite would otherwise happily store 1500.5 in an INTEGER column.
 *  · **Issued documents are immutable** (Rule #5). A trigger refuses any UPDATE
 *    that changes `issued_reference` or `frozen_labels` once they are set.
 *    The repositories refuse it too; this is the floor under that, because a
 *    future sync applying a server row must hit the same wall (§M: "Sync must
 *    never rewrite them").
 *  · **The outbox commits with the record.** `outbox` is an ordinary table in
 *    this same database, which is the only reason a record write and its
 *    pending upload can share one transaction (CLAUDE.md).
 *  · **Idempotency is a unique index**, not a lookup-then-insert. Two racing
 *    replays of one key cannot both win a UNIQUE constraint; they can both
 *    pass a SELECT.
 *
 * `without rowid` is used where the key is the natural one and rows are read by
 * it — it saves a b-tree per table on a phone with 3GB of RAM.
 */

/*
 * Bump this whenever a statement is added to `MIGRATIONS`.
 *
 * `migrate` runs from the file's `user_version` up to this number, so a new
 * statement with the version left alone is a statement that never runs — the
 * column is in the source, the table does not have it, and every write naming
 * it fails with "no such column". That is exactly what happened when the four
 * contact and reference columns were added and this still read 6.
 */
export const SCHEMA_VERSION = 25

/**
 * Applied in order, inside one transaction, by `migrate`.
 *
 * Append only. A shipped statement is never edited: a device that has already
 * run it would silently diverge from one that had not.
 */
export const MIGRATIONS: readonly string[] = [
  `
  create table if not exists companies (
    id text primary key,
    name text not null,
    locale_region text not null,
    locale_language text not null,
    label_overrides text not null default '{}',
    currency text not null,
    numbering_prefixes text not null default '{}',
    bank_fields text not null default '{}',
    enabled_payment_methods text not null default '[]',
    brand_colour text,
    name_style text,
    logo_size text,
    logo_asset_id text,
    tax_rate_ppm integer,
    wht_rate_ppm integer,
    default_signature_asset_id text,
    signature_required integer,
    version integer not null default 1
  ) strict;

  create table if not exists customers (
    id text primary key,
    company_id text not null,
    kind text not null check (kind in ('company', 'person')),
    name text not null,
    phone text,
    email text,
    address text,
    labels text not null default '[]',
    private_note text,
    version integer not null default 1
  ) strict;

  create index if not exists customers_company_idx on customers (company_id);

  create table if not exists documents (
    id text primary key,
    company_id text not null,
    type text not null,
    status text not null,
    customer_id text,
    currency text not null,
    line_items text not null default '[]',
    issue_date text,
    due_date text,
    valid_until text,
    converted_from_id text,
    payment_id text,
    linked_invoice_id text,
    supersedes_id text,
    signature_asset_id text,
    delivery_address text,
    driver_name text,
    vehicle_number text,
    dispatch_date text,
    signer_name text,
    signer_role text,
    signed_at text,
    delivery_photo_asset_id text,
    issued_reference text,
    frozen_labels text,
    total_minor integer not null,
    version integer not null default 1
  ) strict;

  create index if not exists documents_company_type_idx on documents (company_id, type);

  -- No company_id. A payment is scoped by the customer it belongs to, exactly
  -- as the in-memory store scopes it: the ledger type carries no company of
  -- its own, and a denormalised copy here would be a second place for the
  -- answer to disagree with itself.
  create table if not exists payments (
    id text primary key,
    customer_id text not null,
    currency text not null,
    amount_minor integer not null,
    paid_at text not null,
    method text not null,
    source text not null,
    reference text,
    external_event_id text,
    reversal_of_id text,
    version integer not null default 1
  ) strict;

  create index if not exists payments_customer_idx on payments (customer_id);

  create table if not exists payment_allocations (
    id text primary key,
    payment_id text not null,
    invoice_id text not null,
    currency text not null,
    amount_minor integer not null,
    position integer not null
  ) strict;

  create index if not exists allocations_payment_idx on payment_allocations (payment_id);
  create index if not exists allocations_invoice_idx on payment_allocations (invoice_id);

  create table if not exists items (
    id text primary key,
    company_id text not null,
    name text not null,
    last_price_currency text,
    last_price_minor integer,
    unit text,
    times_used integer not null default 0,
    version integer not null default 1
  ) strict;

  create index if not exists items_company_idx on items (company_id);

  create table if not exists expenses (
    id text primary key,
    company_id text not null,
    description text not null,
    category text,
    currency text not null,
    amount_minor integer not null,
    spent_on text not null,
    photo_asset_id text,
    version integer not null default 1
  ) strict;

  create index if not exists expenses_company_idx on expenses (company_id);

  create table if not exists credit_notes (
    id text primary key,
    company_id text not null,
    invoice_id text not null,
    currency text not null,
    amount_minor integer not null,
    reason text not null,
    issued_at text not null,
    reference text not null,
    invoice_reference text not null,
    invoice_total_currency text not null,
    invoice_total_minor integer not null,
    version integer not null default 1
  ) strict;

  create index if not exists credits_company_idx on credit_notes (company_id);
  create index if not exists credits_invoice_idx on credit_notes (invoice_id);

  -- §E's audit_log shape, not a table invented for sharing: action, entity,
  -- record_id, at, device. There is no recipient column and no "delivered"
  -- action, because neither is a thing this device can know (§M).
  create table if not exists share_events (
    id text primary key,
    company_id text not null,
    action text not null,
    entity text not null,
    record_id text not null,
    at text not null,
    device_id text,
    actor_id text,
    channel text not null
  ) strict;

  create index if not exists shares_company_idx on share_events (company_id);
  create index if not exists shares_record_idx on share_events (record_id);

  create table if not exists assets (
    id text primary key,
    company_id text not null,
    kind text not null,
    data_url text not null,
    created_at text not null
  ) strict;

  create index if not exists assets_company_idx on assets (company_id);

  create table if not exists link_tokens (
    document_id text primary key,
    company_id text not null,
    token_hash text not null,
    expires_at text not null,
    consumed_at text
  ) strict, without rowid;

  create table if not exists account_deletion (
    company_id text primary key,
    request text not null
  ) strict, without rowid;

  create table if not exists outbox (
    id text primary key,
    entity text not null,
    record_id text not null,
    kind text not null,
    payload text not null,
    idempotency_key text not null,
    base_version integer not null,
    actor_id text not null,
    device_id text not null,
    created_at text not null,
    depends_on text,
    state text not null default 'pending',
    attempts integer not null default 0,
    next_attempt_at text,
    last_error text,
    sequence integer not null
  ) strict;

  create unique index if not exists outbox_key_idx on outbox (idempotency_key);
  create index if not exists outbox_state_idx on outbox (state, sequence);

  create table if not exists mutation_log (
    idempotency_key text primary key,
    entity text not null,
    record_id text not null
  ) strict, without rowid;

  create table if not exists sync_state (
    key text primary key,
    value text not null
  ) strict, without rowid;
  `,

  `
  create trigger if not exists documents_reference_is_frozen
  before update of issued_reference on documents
  when old.issued_reference is not null and new.issued_reference is not old.issued_reference
  begin
    select raise(abort, 'An issued reference is frozen at issue (v6 Rule #5).');
  end;

  create trigger if not exists documents_labels_are_frozen
  before update of frozen_labels on documents
  when old.frozen_labels is not null and new.frozen_labels is not old.frozen_labels
  begin
    select raise(abort, 'Frozen labels are fixed at issue (v6 Rule #5).');
  end;

  create trigger if not exists documents_evidence_is_sealed
  before update of signer_name on documents
  when old.signed_at is not null and new.signer_name is not old.signer_name
  begin
    select raise(abort, 'Delivery evidence is sealed once signed (v6 P).');
  end;
  `,

  `
  -- How a document looks, kept WITH the document (§H).
  --
  -- Four columns rather than one JSON blob: each is a scalar the page reads
  -- directly, and a blob would need parsing before anything could be trusted
  -- to be a template id. Adding a column is the one alteration SQLite
  -- performs without rewriting the table, and a null in any of them
  -- means "whatever the app defaults to" — which is what every existing row
  -- already meant.
  alter table documents add column template_id text;
  alter table documents add column show_logo integer;
  alter table documents add column brand_colour text;
  alter table documents add column discount_rate_ppm integer;
  `,

  `
  -- Monthly repeats (§L4).
  --
  -- Keyed by the document it repeats, because one invoice has one schedule:
  -- switching Repeat on twice is the same schedule, not two, and a primary
  -- key says so at the level where it cannot be got wrong.
  --
  -- An end DATE rather than a delete: the drafts already made stand, and a
  -- row that vanishes makes "why did this stop?" unanswerable.
  create table if not exists recurrences (
    source_document_id text primary key,
    company_id text not null,
    day_of_month integer not null,
    started_on text not null,
    ended_on text
  ) strict, without rowid;

  create index if not exists recurrences_company_idx on recurrences (company_id);

  -- Which period a draft was created FOR. This is what makes catch-up
  -- idempotent across a crash: the keys already on the device are read off
  -- the documents themselves, so a run that died halfway finds its own
  -- earlier drafts and creates only what is still missing.
  alter table documents add column recurrence_key text;

  -- One draft per period, enforced by the database rather than by the code
  -- that remembers to check. A partial index, so the column stays null on
  -- every document somebody made themselves without colliding with itself.
  create unique index if not exists documents_recurrence_key_idx
    on documents (recurrence_key) where recurrence_key is not null;
  `,

  `
  -- When the goods should ARRIVE (§E expected_delivery_date).
  --
  -- The hosted schema has had this since 0002 and §E lists it in the waybill
  -- field group; only the on-device store, the draft and the screen were
  -- missing it, so the date a recipient cares about most could not be set.
  -- Dispatch is when it leaves; this is when it should land.
  alter table documents add column expected_date text;
  `,

  `
  -- The business's own address (§F, §R).
  --
  -- Not a new required field (Rule #1): a null address prints nothing and
  -- blocks nothing. It exists because the Company panel has asked for one
  -- since the prototype and had nowhere to put it, and because §R sets it up
  -- with "the same fields and validation as Settings".
  alter table companies add column address text;
  `,

  `
  -- How a customer reaches the business (§F, §I).
  --
  -- Every document ends in a footer strip — phone, email, website, centred
  -- under a hairline — and ours ended in white space. phone and email
  -- existed on CUSTOMERS and never on the business, so a document carried
  -- the address of whoever it was sent to and no way to reply to the sender.
  --
  -- Three separate statements: SQLite adds one column per ALTER, and a
  -- migration that half-applies is worse than one that does not run.
  alter table companies add column phone text;
  `,
  `
  alter table companies add column email text;
  `,
  `
  alter table companies add column website text;
  `,

  `
  -- §G's pencil: the owner's own document number.
  --
  -- Nullable, and it stays nullable (Rule #1). Uniqueness is NOT enforced
  -- here on purpose: the server's
  -- unique (company_id, type, issued_reference) from 0002 is what refuses a
  -- duplicate, and it refuses it whether the number was generated or typed.
  alter table documents add column reference_override text;
  `,

  `
  -- The rate this document was issued at (§D, §K, Rule #5).
  --
  -- The rates lived only on companies, so every render read the default of
  -- the day: change VAT in Settings and an invoice issued last year re-prints
  -- this year's percentage beside a total frozen at the old one.
  --
  -- Parts per million, like every rate in §K. Null means draft, or issued
  -- before this column — both fall back to the company default.
  alter table documents add column tax_rate_ppm integer;
  `,
  `
  alter table documents add column wht_rate_ppm integer;
  `,

  `
  -- The NOTE TO CUSTOMER block (§I): payment terms in the owner's own words,
  -- printed under the totals. Nullable — no note prints no block.
  alter table companies add column document_note text;
  `,
  `
  -- THE RECIPIENT'S OWN MARK, which had nowhere of its own to go.
  --
  -- Signing a delivery wrote the customer's drawn signature into
  -- \`signature_asset_id\` — the BUSINESS's mark, the one printed under
  -- "DISPATCHED BY". So a signed waybill showed the customer's hand
  -- attributed to the sender, over the sender's name, while the "RECEIVED BY"
  -- block the customer had actually signed stayed a heading above an empty
  -- rule. It also overwrote the business's own signature on that document.
  --
  -- Two marks, two columns. Nullable: most documents are never signed for.
  alter table documents add column signer_signature_asset_id text;
  `,
  `
  -- The part-paid invoice this one bills the remainder of (§G, §K).
  --
  -- An issued invoice is frozen, so what is still owed after a part payment
  -- has to be asked for on a NEW document — and without this link the two read
  -- as two separate charges for the same goods. One debt, asked for twice.
  alter table documents add column bills_balance_of_id text;
  `,
  `
  -- What a receipt's payment left owing on the invoice it settled (§I, Rule #5).
  --
  -- Frozen at issue. Recomputed at print time it would say something different
  -- every time the PDF was opened, as later payments arrived — the customer's
  -- copy and the owner's copy disagreeing about a figure neither can change.
  alter table documents add column balance_after_minor integer;
  `,
  `
  -- The rest of the picture a receipt carries (§I, Rule #5): what the bill
  -- was, and what had already been paid against it. Frozen with the balance,
  -- so two copies of one receipt cannot disagree as later payments land.
  alter table documents add column invoice_total_minor integer;
  alter table documents add column paid_before_minor integer;
  `,
  `
  -- The payment links a trader pasted in, and the ones one document uses (§J).
  --
  -- JSON on both, like bank fields and line items, because the shape is a
  -- LIST whose length is the point: "the trader can add as many as they
  -- want". A column per provider would cap that at however many providers
  -- happened to exist the day the table was written.
  --
  -- The document's column is NULL on every existing row and on almost every
  -- new one, which is what "absent means whatever the business has" is
  -- stored as. Only a document that added or switched one off carries a list.
  alter table companies add column payment_links text;
  alter table documents add column payment_links text;
  `,

  // 19 — a balance invoice states the original's frozen total and deducts
  // every payment from it (§K). Both columns are NULL on every ordinary
  // invoice; only a follow-up carries them. Stored rather than recomputed
  // because they freeze at issue with everything else (Rule #5): a printed
  // statement that gained a line each time it was reopened would be a
  // document that changes after it has been sent.
  `
  alter table documents add column billed_total_minor integer;
  alter table documents add column deductions text;
  `,
  /*
   * THE ENQUIRY INBOX (the owner's decision of 22 Dec 2026).
   *
   * `number` is unique PER COMPANY and that is the floor under "numbers never
   * repeat": the repository mints one past the highest inside the same
   * transaction as the insert, and this refuses the race the repository cannot
   * see — two writes in flight at once, or a synced row arriving with a number
   * this phone has already used.
   *
   * A page's IMAGE is not in this table. `pages` holds the asset ids, the text
   * and the fingerprints; the bytes live in `assets`, which is the one place
   * images live, and deleting a request discards those rows in the same
   * transaction.
   *
   * No total, no money column at all: a request is what somebody ASKED for,
   * and what it is worth is the quotation's answer (Rule #3).
   */
  `
  create table if not exists requests (
    id text primary key,
    company_id text not null,
    number text not null,
    customer_id text,
    buyer_name text,
    buyer_reference text,
    delivery_location text,
    received_at text not null,
    deadline_at text,
    changed_at text not null,
    quotation_id text,
    line_items text not null default '[]',
    pages text not null default '[]',
    version integer not null default 1
  ) strict;

  create unique index if not exists requests_number_idx on requests (company_id, number);

  -- THE HIGH-WATER MARK, one row per company, which only ever goes up.
  --
  -- A request can be DELETED, unlike a document, which is voided — so the
  -- highest number still present is not the highest ever handed out. Without
  -- this, deleting REQ-0002 hands the next request REQ-0002, and somebody may
  -- have written that number on a quotation they sent.
  create table if not exists request_numbers (
    company_id text primary key,
    minted integer not null default 0
  ) strict;
  create index if not exists requests_company_idx on requests (company_id);
  -- The list sorts by these two, and the badge counts over the third.
  create index if not exists requests_received_idx on requests (company_id, received_at);
  create index if not exists requests_deadline_idx on requests (company_id, deadline_at);
  `,
  `
  -- What one document says under its totals: delivery time, availability, how
  -- VAT stands. companies.document_note says the same thing on every document,
  -- which is no use for "delivery in 3 weeks".
  alter table documents add column terms text;
  `,
  `
  -- What an issued waybill said was still to come, and why something ordered has
  -- not gone. What is really owed is worked out from the waybills, never kept.
  alter table documents add column still_to_follow text;
  alter table documents add column delivery_notes text;
  `,
  `
  -- An invoice for work, or handed over the counter: no waybill will ever come.
  alter table documents add column nothing_to_deliver integer;
  `,
  `
  -- What is printed on the goods, so scanning them again finds them.
  alter table items add column barcode text;
  `,
  `
  -- Nothing vanishes silently. What is deleted waits here 30 days, column for
  -- column, and every deletion, cancellation and restore is a line that
  -- nothing may change or take away.
  alter table documents add column cancel_reason text;
  alter table documents add column cancelled_at text;

  create table if not exists bin (
    record_id text primary key,
    company_id text not null,
    kind text not null,
    name text not null,
    sort text,
    held text not null,
    links text not null,
    deleted_at text not null
  ) strict;

  create table if not exists activity (
    id text primary key,
    company_id text not null,
    at text not null,
    action text not null,
    kind text not null,
    sort text,
    record_id text,
    name text not null,
    reason text
  ) strict;

  create trigger if not exists activity_is_not_changed
  before update on activity
  begin
    select raise(abort, 'The activity record cannot be changed.');
  end;

  create trigger if not exists activity_is_not_cleared
  before delete on activity
  begin
    select raise(abort, 'The activity record cannot be changed.');
  end;

  create trigger if not exists issued_is_not_deleted
  before delete on documents
  when old.status is not 'draft'
  begin
    select raise(abort, 'What was issued is cancelled, never deleted.');
  end;

  create trigger if not exists payment_is_not_deleted
  before delete on payments
  begin
    select raise(abort, 'A payment is cancelled, never deleted.');
  end;
  `,
]

/**
 * The one PRAGMA set that matters on a phone, and why each is here.
 *
 * Run OUTSIDE a transaction (`journal_mode` refuses one) and before any
 * migration, so the first write already lands in a WAL.
 */
export const PRAGMAS: readonly string[] = [
  // A reader never blocks a writer. The list screens read while the outbox
  // drains; with the rollback journal one of them waits, and the one that
  // waits is whichever the owner is looking at.
  'pragma journal_mode = WAL',
  // WAL + NORMAL loses at most the last transaction to a power cut, never the
  // database. FULL costs an fsync per commit, which on a cheap phone's eMMC is
  // the difference between a save that feels instant and one that does not.
  'pragma synchronous = NORMAL',
  'pragma foreign_keys = ON',
  // Nothing here is a hot loop; a smaller cache leaves headroom for the model
  // tier (§N) on a 3GB device.
  'pragma cache_size = -4000',
]
