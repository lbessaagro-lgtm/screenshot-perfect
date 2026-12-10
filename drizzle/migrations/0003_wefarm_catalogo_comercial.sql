create table public.company_products (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 catalog_product_id uuid references public.catalog_products(id) on delete set null,
 name text not null check (length(trim(name)) > 0),
 brand text not null default '',
 package text not null default '',
 unit text not null check (unit in ('L','kg','t','sc','un')),
 unit_price numeric(14,2) not null check (unit_price > 0),
 available boolean not null default true,
 created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.company_products to authenticated;
grant all on public.company_products to service_role;
alter table public.company_products enable row level security;
create index company_products_company_idx on public.company_products(company_id);
create function public.user_catalog_manager_company_ids() returns setof uuid language sql stable security definer set search_path = public as $$
 select company_id from public.company_members where user_id = auth.uid() and role in ('administrador','gestor')
$$;
revoke execute on function public.user_catalog_manager_company_ids() from public, anon;
grant execute on function public.user_catalog_manager_company_ids() to authenticated, service_role;
create policy "Company members read catalog" on public.company_products for select to authenticated using (company_id in (select public.user_company_ids()));
create policy "Catalog managers insert products" on public.company_products for insert to authenticated with check (company_id in (select public.user_catalog_manager_company_ids()));
create policy "Catalog managers update products" on public.company_products for update to authenticated using (company_id in (select public.user_catalog_manager_company_ids())) with check (company_id in (select public.user_catalog_manager_company_ids()));
create policy "Catalog managers delete products" on public.company_products for delete to authenticated using (company_id in (select public.user_catalog_manager_company_ids()));