create table public.company_expenses (
  id uuid primary key default gen_random_uuid(),
  descricao text not null check (length(btrim(descricao)) between 1 and 200),
  categoria text not null check (length(btrim(categoria)) between 1 and 80),
  valor numeric(12, 2) not null check (valor > 0),
  data date not null
);

create index company_expenses_data_idx on public.company_expenses (data desc);

alter table public.company_expenses enable row level security;
revoke all on public.company_expenses from anon, authenticated;
grant select, insert on public.company_expenses to authenticated;

create policy "Authenticated staff can read expenses"
  on public.company_expenses for select to authenticated using (true);

create policy "Authenticated staff can add expenses"
  on public.company_expenses for insert to authenticated with check (true);
