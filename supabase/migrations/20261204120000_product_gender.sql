alter table public.products
  add column if not exists genero text not null default 'nao_informado'
  check (genero in ('menina', 'menino', 'unissex', 'nao_informado'));
