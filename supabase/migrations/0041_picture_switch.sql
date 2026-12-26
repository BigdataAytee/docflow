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
