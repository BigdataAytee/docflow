-- What one document says under its totals: delivery time, availability, how VAT
-- stands. companies.document_note says the same thing on every document, which
-- is no use for "delivery in 3 weeks".
--
-- Nullable, and it stays nullable: a document with none prints none.
alter table public.documents add column if not exists terms text;
