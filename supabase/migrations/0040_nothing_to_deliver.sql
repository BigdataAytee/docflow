-- An invoice for work, or for goods handed over the counter, will never have a
-- waybill, and nothing in the records can say so but the person who made it.
-- What is owed is still worked out: this only says there is nothing to work out.
alter table public.documents
  add column if not exists nothing_to_deliver boolean;

comment on column public.documents.nothing_to_deliver is
  'Invoices: said by a person. Ignored once a waybill has gone out against it.';
