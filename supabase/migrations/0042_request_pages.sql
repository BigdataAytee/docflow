-- A picture of an enquiry is one of the things kept here (0034), and the list
-- of what may be kept never learned its name: signed in, every picture added
-- to Requests was refused.
alter table public.assets
  drop constraint if exists assets_kind_check;

alter table public.assets
  add constraint assets_kind_check
    check (kind in ('signature', 'delivery_photo', 'expense_photo', 'logo', 'item_photo', 'request_page'));
