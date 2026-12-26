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
