create or replace function public.edit_sale_item(
  p_sale_id uuid,
  p_expected_variant_id uuid,
  p_expected_quantity integer,
  p_expected_price numeric,
  p_expected_promotion boolean,
  p_expected_customer_id uuid,
  p_expected_date date,
  p_expected_payment text,
  p_variant_id uuid,
  p_quantity integer,
  p_price numeric,
  p_promotion boolean,
  p_customer_id uuid,
  p_date date,
  p_payment text
)
returns setof public.sales
language plpgsql
security invoker
set search_path = ''
as $$
declare
  sale public.sales%rowtype;
  target public.product_variants%rowtype;
  variant public.product_variants%rowtype;
  stock_delta integer;
  sale_ids uuid[];
  changed public.sales%rowtype;
  updated_count integer;
begin
  if p_quantity is null or p_quantity <= 0 or p_price is null
    or p_price < 0 or p_price > 9999999999.99 or p_price <> round(p_price, 2)
    or p_promotion is null or p_variant_id is null or p_customer_id is null or p_date is null
    or p_payment is null or p_payment not in ('pix', 'dinheiro', 'cartao', 'conta_cliente') then
    raise exception using errcode = '22023', message = 'Dados da venda inválidos.';
  end if;

  sale_ids := (select array_agg(id order by id) from (
    select id from public.sales
      where left(id::text, 24) = left(p_sale_id::text, 24)
      order by id for update
  ) as locked_sales);

  sale := (select item from public.sales as item where id = p_sale_id);
  if sale.id is null or sale.malinha_id is not null then
    raise exception using errcode = 'P0001', message = 'Venda direta não encontrada.';
  end if;
  if sale.variant_id is distinct from p_expected_variant_id
    or sale.quantidade is distinct from p_expected_quantity
    or sale.preco_unitario is distinct from p_expected_price
    or coalesce(sale.em_promocao, false) is distinct from p_expected_promotion
    or sale.cliente_id is distinct from p_expected_customer_id
    or sale.data::date is distinct from p_expected_date
    or sale.forma_pagamento::text is distinct from p_expected_payment then
    raise exception using errcode = '40001', message = 'A venda mudou. Atualize e tente novamente.';
  end if;

  perform id from public.product_variants
    where id in (sale.variant_id, p_variant_id)
    order by id for update;

  target := (select item from public.product_variants as item where id = p_variant_id);
  if target.id is null then
    raise exception using errcode = 'P0001', message = 'Variante não encontrada.';
  end if;
  for variant in select * from public.product_variants where id in (sale.variant_id, p_variant_id) loop
    stock_delta := (case when variant.id = sale.variant_id then sale.quantidade else 0 end)
      - (case when variant.id = p_variant_id then p_quantity else 0 end);

    if stock_delta = 0 then continue; end if;
    if variant.quantidade + stock_delta < 0 then
      raise exception using errcode = 'P0001', message = 'Estoque insuficiente para esta alteração.';
    end if;

    update public.product_variants set quantidade = quantidade + stock_delta where id = variant.id;
    if not found then
      raise exception using errcode = '42501', message = 'Sem permissão para ajustar este estoque.';
    end if;

    insert into public.inventory_movements (id, variant_id, product_id, tipo, quantidade, observacao, data)
      values (gen_random_uuid(), variant.id, variant.product_id, 'ajuste', stock_delta,
        'Edição da venda ' || p_sale_id::text, now());
  end loop;

  update public.sales set
    variant_id = target.id,
    product_id = target.product_id,
    quantidade = p_quantity,
    preco_unitario = p_price,
    total = p_price * p_quantity,
    em_promocao = p_promotion
  where id = p_sale_id;
  if not found then
    raise exception using errcode = '42501', message = 'Não foi possível atualizar a venda.';
  end if;
  if p_customer_id is distinct from p_expected_customer_id
    or p_date is distinct from p_expected_date
    or p_payment is distinct from p_expected_payment then
    changed := jsonb_populate_record(null::public.sales,
      jsonb_build_object('cliente_id', p_customer_id, 'data', p_date, 'forma_pagamento', p_payment));
    update public.sales set cliente_id = changed.cliente_id, data = changed.data,
      forma_pagamento = changed.forma_pagamento
    where id = any(sale_ids) and malinha_id is null;

    get diagnostics updated_count = row_count;
    if updated_count <> cardinality(sale_ids) then
      raise exception using errcode = '42501', message = 'Não foi possível atualizar todos os itens da venda.';
    end if;
  end if;

  return query select * from public.sales where id = any(sale_ids);
end;
$$;

revoke all on function public.edit_sale_item(uuid, uuid, integer, numeric, boolean, uuid, date, text, uuid, integer, numeric, boolean, uuid, date, text) from public, anon;
grant execute on function public.edit_sale_item(uuid, uuid, integer, numeric, boolean, uuid, date, text, uuid, integer, numeric, boolean, uuid, date, text) to authenticated;

create or replace function public.cancel_sale_group(p_sale_id uuid)
returns setof uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  sale_ids uuid[];
  returned record;
  removed uuid;
begin
  -- Lock the same sale rows used by edit_sale_item before moving stock.
  sale_ids := (select array_agg(id order by id) from (
    select id from public.sales
      where left(id::text, 24) = left(p_sale_id::text, 24)
      order by id for update
  ) as locked_sales);

  if sale_ids is null or not (p_sale_id = any(sale_ids)) then
    raise exception using errcode = 'P0001', message = 'Venda não encontrada.';
  end if;

  for returned in
    select variant_id, sum(quantidade)::integer as quantidade
      from public.sales where id = any(sale_ids)
      group by variant_id order by variant_id
  loop
    update public.product_variants set quantidade = quantidade + returned.quantidade
      where id = returned.variant_id;
    if not found then
      raise exception using errcode = '42501', message = 'Não foi possível devolver os produtos ao estoque.';
    end if;

    insert into public.inventory_movements (id, variant_id, product_id, tipo, quantidade, observacao, data)
      select gen_random_uuid(), id, product_id, 'ajuste', returned.quantidade,
        'Cancelamento da venda ' || p_sale_id::text, now()
      from public.product_variants where id = returned.variant_id;
  end loop;

  foreach removed in array sale_ids loop
    delete from public.sales where id = removed;
    if not found then
      raise exception using errcode = '42501', message = 'Não foi possível cancelar a venda.';
    end if;
    return next removed;
  end loop;
end;
$$;

revoke all on function public.cancel_sale_group(uuid) from public, anon;
grant execute on function public.cancel_sale_group(uuid) to authenticated;
