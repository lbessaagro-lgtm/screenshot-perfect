create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  proposal_item_id uuid not null unique references public.proposal_items(id) on delete restrict,
  product_name text not null,
  brand text,
  package text,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  unit_price numeric(14,2) not null check (unit_price >= 0),
  is_similar boolean not null default false,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status public.order_status not null,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at desc);

create table public.order_receipts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  note text,
  created_by uuid not null,
  received_at timestamptz not null default now()
);
create index order_receipts_order_idx on public.order_receipts (order_id, received_at desc);

create table public.order_receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.order_receipts(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unique (receipt_id, order_item_id)
);
create index order_receipt_items_item_idx on public.order_receipt_items (order_item_id);

grant select on public.order_items, public.order_status_history, public.order_receipts, public.order_receipt_items to authenticated;
grant all on public.order_items, public.order_status_history, public.order_receipts, public.order_receipt_items to service_role;

alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.order_receipts enable row level security;
alter table public.order_receipt_items enable row level security;

create policy "Producer and seller see order items" on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
      and (o.producer_id = (select auth.uid()) or o.company_id in (select public.user_company_ids()))
  ));
create policy "Producer and seller see order history" on public.order_status_history for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
      and (o.producer_id = (select auth.uid()) or o.company_id in (select public.user_company_ids()))
  ));
create policy "Producer and seller see receipts" on public.order_receipts for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
      and (o.producer_id = (select auth.uid()) or o.company_id in (select public.user_company_ids()))
  ));
create policy "Producer and seller see receipt items" on public.order_receipt_items for select to authenticated
  using (exists (
    select 1 from public.order_receipts r
    join public.orders o on o.id = r.order_id
    where r.id = receipt_id
      and (o.producer_id = (select auth.uid()) or o.company_id in (select public.user_company_ids()))
  ));

-- Preserve the accepted offer on every order, including orders created before this change.
insert into public.order_items (order_id, proposal_item_id, product_name, brand, package, quantity, unit, unit_price, is_similar)
select o.id, pi.id, pi.offered_product_name, pi.brand, pi.package, pi.quantity_offered, ri.unit, pi.unit_price, pi.is_similar
from public.orders o
join public.proposal_items pi on pi.proposal_id = o.proposal_id
join public.quote_request_items ri on ri.id = pi.request_item_id
on conflict (proposal_item_id) do nothing;

insert into public.order_status_history (order_id, status, note, created_by, created_at)
select o.id, o.status, 'Pedido confirmado pelo produtor.', o.producer_id, o.created_at
from public.orders o
where not exists (select 1 from public.order_status_history h where h.order_id = o.id);

create function public.snapshot_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.order_items (order_id, proposal_item_id, product_name, brand, package, quantity, unit, unit_price, is_similar)
  select new.id, pi.id, pi.offered_product_name, pi.brand, pi.package, pi.quantity_offered, ri.unit, pi.unit_price, pi.is_similar
  from public.proposal_items pi
  join public.quote_request_items ri on ri.id = pi.request_item_id
  where pi.proposal_id = new.proposal_id;

  insert into public.order_status_history (order_id, status, note, created_by)
  values (new.id, new.status, 'Pedido confirmado pelo produtor.', new.producer_id);
  return new;
end $$;
create trigger on_order_created after insert on public.orders
  for each row execute function public.snapshot_new_order();

create function public.update_order_status(p_order_id uuid, p_status public.order_status, p_note text default null)
returns public.order_status
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
begin
  if v_uid is null then raise exception 'Entre na sua conta para atualizar o pedido.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not exists (
    select 1 from public.company_members
    where company_id = v_order.company_id and user_id = v_uid
      and role in ('administrador', 'gestor', 'representante', 'logistica')
  ) then
    raise exception 'Você não tem permissão para atualizar este pedido.';
  end if;
  if v_order.status in ('entregue', 'cancelado') then
    raise exception 'Este pedido já foi encerrado.';
  end if;
  if p_status not in ('em_separacao', 'expedido', 'disponivel_retirada') then
    raise exception 'Escolha separação, envio ou disponibilidade para retirada.';
  end if;
  if p_status = v_order.status then raise exception 'O pedido já está nesse andamento.'; end if;
  if p_status = 'em_separacao' and v_order.status not in ('confirmado', 'entregue_parcial') then
    raise exception 'Não é possível voltar o pedido para separação neste andamento.';
  end if;
  if p_status in ('expedido', 'disponivel_retirada') and v_order.status not in ('em_separacao', 'entregue_parcial') then
    raise exception 'Antes de enviar ou liberar a retirada, marque o pedido como em separação.';
  end if;
  if p_status = 'expedido' and v_order.delivery_type = 'retirada' then
    raise exception 'Para este pedido, informe quando estiver disponível para retirada.';
  end if;
  if p_status = 'disponivel_retirada' and v_order.delivery_type <> 'retirada' then
    raise exception 'Esta opção é exclusiva para pedidos com retirada na revenda.';
  end if;

  update public.orders set status = p_status where id = p_order_id;
  insert into public.order_status_history (order_id, status, note, created_by)
  values (p_order_id, p_status, nullif(btrim(coalesce(p_note, '')), ''), v_uid);
  return p_status;
end $$;

create function public.register_order_receipt(p_order_id uuid, p_items jsonb, p_note text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_receipt uuid;
  v_item jsonb;
  v_order_item uuid;
  v_quantity numeric;
  v_ordered numeric;
  v_received numeric;
  v_total_ordered numeric;
  v_total_received numeric;
  v_new_status public.order_status;
begin
  if v_uid is null then raise exception 'Entre na sua conta para registrar o recebimento.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.producer_id <> v_uid then raise exception 'Pedido não encontrado.'; end if;
  if v_order.status not in ('expedido', 'disponivel_retirada', 'entregue_parcial') then
    raise exception 'Aguarde a revenda informar o envio ou a disponibilidade para retirada.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Informe a quantidade recebida de ao menos um produto.';
  end if;
  if (select count(distinct value->>'order_item_id') from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'Cada produto pode aparecer apenas uma vez no recebimento.';
  end if;

  insert into public.order_receipts (order_id, note, created_by)
  values (p_order_id, nullif(btrim(coalesce(p_note, '')), ''), v_uid)
  returning id into v_receipt;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_order_item := (v_item->>'order_item_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    if v_quantity is null or v_quantity <= 0 then raise exception 'A quantidade recebida deve ser maior que zero.'; end if;

    select oi.quantity, coalesce(sum(ri.quantity), 0)
      into v_ordered, v_received
    from public.order_items oi
    left join public.order_receipt_items ri on ri.order_item_id = oi.id
    where oi.id = v_order_item and oi.order_id = p_order_id
    group by oi.quantity;
    if not found then raise exception 'Um dos produtos não pertence a este pedido.'; end if;
    if v_received + v_quantity > v_ordered then
      raise exception 'A quantidade informada é maior que o saldo pendente de um dos produtos.';
    end if;

    insert into public.order_receipt_items (receipt_id, order_item_id, quantity)
    values (v_receipt, v_order_item, v_quantity);
  end loop;

  select sum(oi.quantity), sum(oi.quantity - greatest(oi.quantity - coalesce(received.total, 0), 0))
    into v_total_ordered, v_total_received
  from public.order_items oi
  left join (
    select ri.order_item_id, sum(ri.quantity) as total
    from public.order_receipt_items ri
    join public.order_items oi2 on oi2.id = ri.order_item_id
    where oi2.order_id = p_order_id
    group by ri.order_item_id
  ) received on received.order_item_id = oi.id
  where oi.order_id = p_order_id;

  if v_total_ordered is null or v_total_ordered <= 0 then raise exception 'Este pedido não possui produtos para receber.'; end if;
  v_new_status := case when v_total_received >= v_total_ordered then 'entregue'::public.order_status else 'entregue_parcial'::public.order_status end;
  update public.orders set status = v_new_status where id = p_order_id;
  insert into public.order_status_history (order_id, status, note, created_by)
  values (
    p_order_id,
    v_new_status,
    case when v_new_status = 'entregue' then 'Recebimento concluído pelo produtor.' else 'Recebimento parcial registrado pelo produtor.' end,
    v_uid
  );
  return v_receipt;
end $$;

revoke execute on function public.update_order_status(uuid, public.order_status, text) from public, anon;
revoke execute on function public.register_order_receipt(uuid, jsonb, text) from public, anon;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated, service_role;
grant execute on function public.register_order_receipt(uuid, jsonb, text) to authenticated, service_role;
