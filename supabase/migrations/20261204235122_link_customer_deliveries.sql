create table public.customer_delivery_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 80),
  address text not null check (length(btrim(address)) between 1 and 400),
  preferred_time text not null default '' check (length(preferred_time) <= 120),
  created_at timestamptz not null default now()
);

create index customer_delivery_addresses_customer_idx on public.customer_delivery_addresses (customer_id);
alter table public.customer_delivery_addresses enable row level security;
revoke all on public.customer_delivery_addresses from public, anon, authenticated;
grant select, insert on public.customer_delivery_addresses to authenticated;

create policy "Staff can read delivery addresses"
  on public.customer_delivery_addresses for select to authenticated using (true);
create policy "Staff can add delivery addresses"
  on public.customer_delivery_addresses for insert to authenticated with check (true);

alter table public.sales add column delivery jsonb;
alter table public.malinhas add column delivery jsonb;
