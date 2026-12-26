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
