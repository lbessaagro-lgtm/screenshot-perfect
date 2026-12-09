
create type public.company_role as enum ('administrador','gestor','representante','cliente','logistica');
create type public.delivery_type as enum ('propriedade','endereco','retirada','deposito');
create type public.quote_status as enum ('aberta','aceita','cancelada');
create type public.proposal_status as enum ('enviada','aceita','nao_escolhida');
create type public.order_status as enum ('confirmado','em_separacao','expedido','disponivel_retirada','entregue_parcial','entregue','cancelado');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "Own profile insert" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "Own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  city text not null,
  state text not null,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index companies_created_by_idx on public.companies (created_by);

create table public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  role public.company_role not null,
  title text,
  created_at timestamptz not null default now(),
  unique (company_id, user_id, role)
);
create index company_members_user_idx on public.company_members (user_id, company_id);

create table public.company_service_areas (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  state text not null,
  city text,
  rtv_user_id uuid,
  created_at timestamptz not null default now()
);
create index company_service_areas_company_idx on public.company_service_areas (company_id);
create index company_service_areas_state_idx on public.company_service_areas (state);

create table public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  manufacturer text,
  active_ingredient text,
  category text not null,
  default_unit text not null default 'L',
  created_at timestamptz not null default now()
);
create index catalog_products_category_idx on public.catalog_products (category);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null,
  city text not null,
  state text not null,
  address text,
  reference text,
  latitude double precision,
  longitude double precision,
  created_at timestamptz not null default now()
);
create index properties_owner_idx on public.properties (owner_id, created_at desc);

create table public.favorite_companies (
  user_id uuid not null,
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, company_id)
);
create index favorite_companies_company_idx on public.favorite_companies (company_id);

create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  producer_id uuid not null,
  producer_name text not null default '',
  city text not null,
  state text not null,
  property_id uuid references public.properties(id) on delete set null,
  response_hours integer not null check (response_hours in (24, 48, 72)),
  payment_methods text[] not null,
  delivery_type public.delivery_type not null,
  delivery_name text,
  delivery_address text,
  delivery_reference text,
  desired_date date,
  status public.quote_status not null default 'aberta',
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index quote_requests_producer_idx on public.quote_requests (producer_id, created_at desc);
create index quote_requests_property_idx on public.quote_requests (property_id);

create table public.quote_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.quote_requests(id) on delete cascade,
  catalog_product_id uuid references public.catalog_products(id) on delete set null,
  product_name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  preferred_brand text,
  accepts_similar boolean not null default true,
  position integer not null default 0
);
create index quote_request_items_request_idx on public.quote_request_items (request_id);
create index quote_request_items_catalog_idx on public.quote_request_items (catalog_product_id);

create table public.quote_request_suppliers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.quote_requests(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  assigned_rtv_id uuid,
  created_at timestamptz not null default now(),
  unique (request_id, company_id)
);
create index quote_request_suppliers_company_idx on public.quote_request_suppliers (company_id, created_at desc);

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.quote_requests(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  rtv_id uuid not null,
  rtv_name text not null default '',
  freight numeric(14,2) not null default 0 check (freight >= 0),
  payment_method text not null,
  payment_terms text,
  delivery_days integer check (delivery_days >= 0),
  valid_until date,
  notes text,
  status public.proposal_status not null default 'enviada',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, company_id)
);
create index proposals_company_idx on public.proposals (company_id);

create table public.proposal_items (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals(id) on delete cascade,
  request_item_id uuid not null references public.quote_request_items(id) on delete cascade,
  offered_product_name text not null,
  brand text,
  package text,
  quantity_offered numeric(14,3) not null check (quantity_offered > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  is_similar boolean not null default false,
  unique (proposal_id, request_item_id)
);
create index proposal_items_request_item_idx on public.proposal_items (request_item_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.quote_requests(id) on delete restrict,
  proposal_id uuid not null unique references public.proposals(id) on delete restrict,
  producer_id uuid not null,
  company_id uuid not null references public.companies(id) on delete restrict,
  rtv_id uuid not null,
  city text not null,
  state text not null,
  delivery_type public.delivery_type not null,
  delivery_name text,
  delivery_address text,
  delivery_reference text,
  desired_date date,
  payment_method text not null,
  total numeric(14,2) not null,
  status public.order_status not null default 'confirmado',
  created_at timestamptz not null default now()
);
create index orders_producer_idx on public.orders (producer_id, created_at desc);
create index orders_company_idx on public.orders (company_id, created_at desc);
create index orders_request_idx on public.orders (request_id);

-- helper functions (bypass RLS to avoid recursive policies)
create function public.user_company_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select company_id from public.company_members where user_id = auth.uid()
$$;
create function public.user_admin_company_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select company_id from public.company_members where user_id = auth.uid() and role = 'administrador'
$$;
create function public.owned_request_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public.quote_requests where producer_id = auth.uid()
$$;
create function public.company_request_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.request_id from public.quote_request_suppliers s
  where s.company_id in (select company_id from public.company_members where user_id = auth.uid())
$$;
revoke execute on function public.user_company_ids() from public, anon;
revoke execute on function public.user_admin_company_ids() from public, anon;
revoke execute on function public.owned_request_ids() from public, anon;
revoke execute on function public.company_request_ids() from public, anon;
grant execute on function public.user_company_ids() to authenticated, service_role;
grant execute on function public.user_admin_company_ids() to authenticated, service_role;
grant execute on function public.owned_request_ids() to authenticated, service_role;
grant execute on function public.company_request_ids() to authenticated, service_role;

-- grants
grant select, insert, update on public.companies to authenticated;
grant select on public.company_members to authenticated;
grant select, insert, update, delete on public.company_service_areas to authenticated;
grant select on public.catalog_products to authenticated;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, delete on public.favorite_companies to authenticated;
grant select on public.quote_requests, public.quote_request_items, public.quote_request_suppliers, public.proposals, public.proposal_items, public.orders to authenticated;
grant all on public.companies, public.company_members, public.company_service_areas, public.catalog_products, public.properties, public.favorite_companies, public.quote_requests, public.quote_request_items, public.quote_request_suppliers, public.proposals, public.proposal_items, public.orders to service_role;

alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.company_service_areas enable row level security;
alter table public.catalog_products enable row level security;
alter table public.properties enable row level security;
alter table public.favorite_companies enable row level security;
alter table public.quote_requests enable row level security;
alter table public.quote_request_items enable row level security;
alter table public.quote_request_suppliers enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_items enable row level security;
alter table public.orders enable row level security;

create policy "Signed-in users see companies" on public.companies for select to authenticated using (true);
create policy "Users create their company" on public.companies for insert to authenticated with check (created_by = (select auth.uid()));
create policy "Admins update their company" on public.companies for update to authenticated
  using (id in (select public.user_admin_company_ids())) with check (id in (select public.user_admin_company_ids()));

create policy "Members see their company team" on public.company_members for select to authenticated
  using (user_id = (select auth.uid()) or company_id in (select public.user_company_ids()));

create policy "Signed-in users see service areas" on public.company_service_areas for select to authenticated using (true);
create policy "Admins add service areas" on public.company_service_areas for insert to authenticated
  with check (company_id in (select public.user_admin_company_ids()));
create policy "Admins update service areas" on public.company_service_areas for update to authenticated
  using (company_id in (select public.user_admin_company_ids())) with check (company_id in (select public.user_admin_company_ids()));
create policy "Admins delete service areas" on public.company_service_areas for delete to authenticated
  using (company_id in (select public.user_admin_company_ids()));

create policy "Signed-in users see catalog" on public.catalog_products for select to authenticated using (true);

create policy "Own properties read" on public.properties for select to authenticated using (owner_id = (select auth.uid()));
create policy "Own properties insert" on public.properties for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Own properties update" on public.properties for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Own properties delete" on public.properties for delete to authenticated using (owner_id = (select auth.uid()));

create policy "Own favorites read" on public.favorite_companies for select to authenticated using (user_id = (select auth.uid()));
create policy "Own favorites insert" on public.favorite_companies for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Own favorites delete" on public.favorite_companies for delete to authenticated using (user_id = (select auth.uid()));

create policy "Producer and invited companies see request" on public.quote_requests for select to authenticated
  using (producer_id = (select auth.uid()) or id in (select public.company_request_ids()));
create policy "Producer and invited companies see items" on public.quote_request_items for select to authenticated
  using (request_id in (select public.owned_request_ids()) or request_id in (select public.company_request_ids()));
create policy "Producer sees chosen suppliers, company sees own" on public.quote_request_suppliers for select to authenticated
  using (request_id in (select public.owned_request_ids()) or company_id in (select public.user_company_ids()));
create policy "Producer sees all proposals, company sees own" on public.proposals for select to authenticated
  using (request_id in (select public.owned_request_ids()) or company_id in (select public.user_company_ids()));
create policy "Proposal items follow proposal" on public.proposal_items for select to authenticated
  using (proposal_id in (select id from public.proposals));
create policy "Producer and seller see order" on public.orders for select to authenticated
  using (producer_id = (select auth.uid()) or company_id in (select public.user_company_ids()));

-- triggers
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.handle_new_company() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.company_members (company_id, user_id, role, title)
  values (new.id, new.created_by, 'administrador', 'Responsável pela empresa');
  return new;
end $$;
create trigger on_company_created after insert on public.companies
  for each row execute function public.handle_new_company();

-- business actions
create function public.create_quote_request(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_hours integer;
  v_city text;
  v_state text;
  v_item jsonb;
  v_pos integer := 0;
  v_company uuid;
  v_property uuid;
  v_name text;
begin
  if v_uid is null then raise exception 'Entre na sua conta para solicitar uma cotação.'; end if;
  v_hours := (p->>'response_hours')::integer;
  if v_hours is null or v_hours not in (24, 48, 72) then raise exception 'Prazo de resposta inválido.'; end if;
  v_city := btrim(coalesce(p->>'city', ''));
  v_state := upper(btrim(coalesce(p->>'state', '')));
  if v_city = '' or length(v_state) <> 2 then raise exception 'Informe o município e o estado.'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'Adicione ao menos um produto.'; end if;
  if jsonb_array_length(coalesce(p->'payment_methods', '[]'::jsonb)) = 0 then raise exception 'Escolha ao menos uma forma de pagamento.'; end if;
  if jsonb_array_length(coalesce(p->'supplier_ids', '[]'::jsonb)) = 0 then raise exception 'Escolha ao menos um fornecedor.'; end if;
  v_property := nullif(p->>'property_id', '')::uuid;
  if v_property is not null and not exists (select 1 from properties where id = v_property and owner_id = v_uid) then
    raise exception 'Propriedade não encontrada.';
  end if;
  select full_name into v_name from profiles where id = v_uid;

  insert into quote_requests (producer_id, producer_name, city, state, property_id, response_hours, payment_methods,
    delivery_type, delivery_name, delivery_address, delivery_reference, desired_date, expires_at)
  values (v_uid, coalesce(v_name, ''), v_city, v_state, v_property, v_hours,
    array(select jsonb_array_elements_text(p->'payment_methods')),
    (p->>'delivery_type')::delivery_type,
    nullif(btrim(coalesce(p->>'delivery_name', '')), ''),
    nullif(btrim(coalesce(p->>'delivery_address', '')), ''),
    nullif(btrim(coalesce(p->>'delivery_reference', '')), ''),
    nullif(p->>'desired_date', '')::date,
    now() + make_interval(hours => v_hours))
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_pos := v_pos + 1;
    if btrim(coalesce(v_item->>'product_name', '')) = '' then raise exception 'Produto sem nome.'; end if;
    insert into quote_request_items (request_id, catalog_product_id, product_name, quantity, unit, preferred_brand, accepts_similar, position)
    values (v_id, nullif(v_item->>'catalog_product_id', '')::uuid, btrim(v_item->>'product_name'),
      (v_item->>'quantity')::numeric, coalesce(nullif(btrim(coalesce(v_item->>'unit', '')), ''), 'un'),
      nullif(btrim(coalesce(v_item->>'preferred_brand', '')), ''),
      coalesce((v_item->>'accepts_similar')::boolean, true), v_pos);
  end loop;

  for v_company in select (jsonb_array_elements_text(p->'supplier_ids'))::uuid loop
    if not exists (select 1 from company_service_areas a where a.company_id = v_company and a.state = v_state
        and (a.city is null or lower(a.city) = lower(v_city))) then
      raise exception 'Um dos fornecedores escolhidos não atende essa região.';
    end if;
    insert into quote_request_suppliers (request_id, company_id, assigned_rtv_id)
    values (v_id, v_company, (select a.rtv_user_id from company_service_areas a where a.company_id = v_company and a.state = v_state
        and (a.city is null or lower(a.city) = lower(v_city)) order by (a.city is null) limit 1));
  end loop;
  return v_id;
end $$;

create function public.submit_proposal(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_request uuid := (p->>'request_id')::uuid;
  v_company uuid := (p->>'company_id')::uuid;
  v_req quote_requests%rowtype;
  v_id uuid;
  v_status proposal_status;
  v_item jsonb;
  v_name text;
begin
  if v_uid is null then raise exception 'Entre na sua conta para responder.'; end if;
  if not exists (select 1 from company_members where company_id = v_company and user_id = v_uid) then
    raise exception 'Você não faz parte dessa empresa.';
  end if;
  if not exists (select 1 from quote_request_suppliers where request_id = v_request and company_id = v_company) then
    raise exception 'Essa solicitação não foi enviada para a sua empresa.';
  end if;
  select * into v_req from quote_requests where id = v_request;
  if v_req.status <> 'aberta' or v_req.expires_at <= now() then
    raise exception 'O prazo para responder essa cotação terminou.';
  end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'Informe ao menos um produto na proposta.'; end if;
  if btrim(coalesce(p->>'payment_method', '')) = '' then raise exception 'Informe a forma de pagamento.'; end if;
  select full_name into v_name from profiles where id = v_uid;

  select id, status into v_id, v_status from proposals where request_id = v_request and company_id = v_company;
  if v_id is not null then
    if v_status <> 'enviada' then raise exception 'Essa proposta não pode mais ser alterada.'; end if;
    update proposals set rtv_id = v_uid, rtv_name = coalesce(v_name, ''),
      freight = coalesce((p->>'freight')::numeric, 0),
      payment_method = btrim(p->>'payment_method'),
      payment_terms = nullif(btrim(coalesce(p->>'payment_terms', '')), ''),
      delivery_days = nullif(p->>'delivery_days', '')::integer,
      valid_until = nullif(p->>'valid_until', '')::date,
      notes = nullif(btrim(coalesce(p->>'notes', '')), ''),
      updated_at = now()
    where id = v_id;
    delete from proposal_items where proposal_id = v_id;
  else
    insert into proposals (request_id, company_id, rtv_id, rtv_name, freight, payment_method, payment_terms, delivery_days, valid_until, notes)
    values (v_request, v_company, v_uid, coalesce(v_name, ''), coalesce((p->>'freight')::numeric, 0), btrim(p->>'payment_method'),
      nullif(btrim(coalesce(p->>'payment_terms', '')), ''), nullif(p->>'delivery_days', '')::integer,
      nullif(p->>'valid_until', '')::date, nullif(btrim(coalesce(p->>'notes', '')), ''))
    returning id into v_id;
  end if;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    if not exists (select 1 from quote_request_items where id = (v_item->>'request_item_id')::uuid and request_id = v_request) then
      raise exception 'Produto fora da solicitação.';
    end if;
    insert into proposal_items (proposal_id, request_item_id, offered_product_name, brand, package, quantity_offered, unit_price, is_similar)
    values (v_id, (v_item->>'request_item_id')::uuid, btrim(v_item->>'offered_product_name'),
      nullif(btrim(coalesce(v_item->>'brand', '')), ''), nullif(btrim(coalesce(v_item->>'package', '')), ''),
      (v_item->>'quantity_offered')::numeric, (v_item->>'unit_price')::numeric,
      coalesce((v_item->>'is_similar')::boolean, false));
  end loop;
  return v_id;
end $$;

create function public.accept_proposal(p_proposal_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_prop proposals%rowtype;
  v_req quote_requests%rowtype;
  v_total numeric;
  v_order uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta para aceitar a proposta.'; end if;
  select * into v_prop from proposals where id = p_proposal_id;
  if not found then raise exception 'Proposta não encontrada.'; end if;
  select * into v_req from quote_requests where id = v_prop.request_id for update;
  if v_req.producer_id <> v_uid then raise exception 'Proposta não encontrada.'; end if;
  if v_req.status <> 'aberta' then raise exception 'Essa solicitação já foi concluída.'; end if;
  if v_prop.status <> 'enviada' then raise exception 'Essa proposta não está mais disponível.'; end if;
  if v_prop.valid_until is not null and v_prop.valid_until < current_date then
    raise exception 'A validade dessa proposta terminou.';
  end if;
  select coalesce(sum(quantity_offered * unit_price), 0) + v_prop.freight into v_total
  from proposal_items where proposal_id = v_prop.id;

  update proposals set status = case when id = v_prop.id then 'aceita'::proposal_status else 'nao_escolhida'::proposal_status end
  where request_id = v_req.id;
  update quote_requests set status = 'aceita' where id = v_req.id;

  insert into orders (request_id, proposal_id, producer_id, company_id, rtv_id, city, state, delivery_type,
    delivery_name, delivery_address, delivery_reference, desired_date, payment_method, total)
  values (v_req.id, v_prop.id, v_uid, v_prop.company_id, v_prop.rtv_id, v_req.city, v_req.state, v_req.delivery_type,
    v_req.delivery_name, v_req.delivery_address, v_req.delivery_reference, v_req.desired_date, v_prop.payment_method, round(v_total, 2))
  returning id into v_order;
  return v_order;
end $$;

revoke execute on function public.create_quote_request(jsonb) from public, anon;
revoke execute on function public.submit_proposal(jsonb) from public, anon;
revoke execute on function public.accept_proposal(uuid) from public, anon;
grant execute on function public.create_quote_request(jsonb) to authenticated, service_role;
grant execute on function public.submit_proposal(jsonb) to authenticated, service_role;
grant execute on function public.accept_proposal(uuid) to authenticated, service_role;

insert into public.catalog_products (name, manufacturer, active_ingredient, category, default_unit) values
  ('Roundup Original DI', 'Bayer', 'Glifosato', 'Defensivos', 'L'),
  ('Zapp QI 620', 'Syngenta', 'Glifosato potássico', 'Defensivos', 'L'),
  ('2,4-D Nortox', 'Nortox', '2,4-D', 'Defensivos', 'L'),
  ('Atrazina Nortox 500 SC', 'Nortox', 'Atrazina', 'Defensivos', 'L'),
  ('Verdict R', 'Corteva', 'Haloxifope-P-metílico', 'Defensivos', 'L'),
  ('Fox Xpro', 'Bayer', 'Bixafen + Protioconazol + Trifloxistrobina', 'Defensivos', 'L'),
  ('Elatus', 'Syngenta', 'Azoxistrobina + Benzovindiflupir', 'Defensivos', 'kg'),
  ('Priori Xtra', 'Syngenta', 'Azoxistrobina + Ciproconazol', 'Defensivos', 'L'),
  ('Orkestra SC', 'BASF', 'Fluxapiroxade + Piraclostrobina', 'Defensivos', 'L'),
  ('Engeo Pleno S', 'Syngenta', 'Tiametoxam + Lambda-cialotrina', 'Defensivos', 'L'),
  ('Connect', 'Bayer', 'Imidacloprido + Beta-ciflutrina', 'Defensivos', 'L'),
  ('Premio', 'FMC', 'Clorantraniliprole', 'Defensivos', 'L'),
  ('Standak Top', 'BASF', 'Fipronil + Piraclostrobina + Tiofanato-metílico', 'Defensivos', 'L'),
  ('Cruiser 350 FS', 'Syngenta', 'Tiametoxam', 'Defensivos', 'L'),
  ('Ureia 45% N', null, 'Nitrogênio', 'Fertilizantes', 't'),
  ('Cloreto de Potássio (KCl) 60%', null, 'Potássio', 'Fertilizantes', 't'),
  ('MAP 11-52-00', null, 'Nitrogênio + Fósforo', 'Fertilizantes', 't'),
  ('Superfosfato Simples', null, 'Fósforo + Cálcio + Enxofre', 'Fertilizantes', 't'),
  ('Sulfato de Amônio', null, 'Nitrogênio + Enxofre', 'Fertilizantes', 't'),
  ('NPK 04-14-08', null, 'Nitrogênio + Fósforo + Potássio', 'Fertilizantes', 't'),
  ('NPK 08-28-16', null, 'Nitrogênio + Fósforo + Potássio', 'Fertilizantes', 't'),
  ('NPK 20-00-20', null, 'Nitrogênio + Potássio', 'Fertilizantes', 't'),
  ('Calcário Dolomítico', null, 'Cálcio + Magnésio', 'Fertilizantes', 't'),
  ('Soja Brasmax Zeus IPRO', 'Brasmax', null, 'Sementes', 'sc'),
  ('Soja M 6410 IPRO', 'Monsoy', null, 'Sementes', 'sc'),
  ('Soja TMG 7062 IPRO', 'TMG', null, 'Sementes', 'sc'),
  ('Milho AG 8088 PRO2', 'Agroceres', null, 'Sementes', 'sc'),
  ('Milho DKB 290 PRO3', 'Dekalb', null, 'Sementes', 'sc'),
  ('Milho P3707VYH', 'Pioneer', null, 'Sementes', 'sc'),
  ('Masterfix L Soja', 'Stoller', 'Bradyrhizobium japonicum', 'Bioinsumos', 'L'),
  ('Azototal', 'Total Biotecnologia', 'Azospirillum brasilense', 'Bioinsumos', 'L'),
  ('Trichodermil SC', 'Koppert', 'Trichoderma harzianum', 'Bioinsumos', 'L'),
  ('Boveril WP', 'Koppert', 'Beauveria bassiana', 'Bioinsumos', 'kg'),
  ('Metarril WP', 'Koppert', 'Metarhizium anisopliae', 'Bioinsumos', 'kg'),
  ('Quartzo', 'FMC', 'Bacillus subtilis + Bacillus licheniformis', 'Bioinsumos', 'kg');
