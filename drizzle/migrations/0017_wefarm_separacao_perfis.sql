CREATE TABLE public.account_profiles (
  user_id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('produtor', 'revenda')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.account_profiles TO authenticated;
GRANT ALL ON public.account_profiles TO service_role;
ALTER TABLE public.account_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own account profile read" ON public.account_profiles
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Audit of existing accounts: buying history makes a producer, a created company makes a reseller.
INSERT INTO public.account_profiles (user_id, kind)
SELECT u.id, 'produtor' FROM auth.users u
WHERE EXISTS (SELECT 1 FROM public.quote_requests q WHERE q.producer_id = u.id)
   OR EXISTS (SELECT 1 FROM public.properties p WHERE p.owner_id = u.id)
   OR EXISTS (SELECT 1 FROM public.orders o WHERE o.producer_id = u.id)
ON CONFLICT DO NOTHING;
INSERT INTO public.account_profiles (user_id, kind)
SELECT DISTINCT c.created_by, 'revenda' FROM public.companies c
WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = c.created_by)
ON CONFLICT DO NOTHING;

CREATE FUNCTION public.account_kind_is(p_kind text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.account_profiles WHERE user_id = auth.uid() AND kind = p_kind)
$$;
REVOKE EXECUTE ON FUNCTION public.account_kind_is(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.account_kind_is(text) TO authenticated, service_role;

-- The base profile is chosen once; other profiles come only from a company's invitation.
CREATE FUNCTION public.choose_account_profile(p_kind text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para continuar.'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('produtor', 'revenda') THEN RAISE EXCEPTION 'Escolha um perfil válido.'; END IF;
  IF EXISTS (SELECT 1 FROM public.account_profiles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'O perfil desta conta já foi definido.';
  END IF;
  INSERT INTO public.account_profiles (user_id, kind) VALUES (auth.uid(), p_kind);
  RETURN p_kind;
END $$;
REVOKE EXECUTE ON FUNCTION public.choose_account_profile(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.choose_account_profile(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''))
  on conflict (id) do nothing;
  if new.raw_user_meta_data->>'account_kind' in ('produtor', 'revenda') then
    insert into public.account_profiles (user_id, kind)
    values (new.id, new.raw_user_meta_data->>'account_kind')
    on conflict (user_id) do nothing;
  end if;
  return new;
end $$;

-- Producer-only writes.
CREATE FUNCTION public.guard_producer_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.account_profiles WHERE user_id = new.producer_id AND kind = 'produtor') THEN
    RAISE EXCEPTION 'Somente contas de produtor rural solicitam cotações.';
  END IF;
  RETURN new;
END $$;
CREATE TRIGGER guard_producer_request BEFORE INSERT ON public.quote_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_producer_request();

DROP POLICY "Own properties insert" ON public.properties;
CREATE POLICY "Own properties insert" ON public.properties FOR INSERT TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()) AND (SELECT public.account_kind_is('produtor')));
DROP POLICY "Own properties update" ON public.properties;
CREATE POLICY "Own properties update" ON public.properties FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND (SELECT public.account_kind_is('produtor')));
DROP POLICY "Own favorites insert" ON public.favorite_companies;
CREATE POLICY "Own favorites insert" ON public.favorite_companies FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.account_kind_is('produtor')));

-- Reseller-only: registering a company.
DROP POLICY "Users create their company" ON public.companies;
CREATE POLICY "Users create their company" ON public.companies FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (SELECT public.account_kind_is('revenda')));

-- Orders on the selling side: administration, management and logistics only (never the RTV).
CREATE FUNCTION public.user_order_company_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND role IN ('administrador', 'gestor', 'logistica')
    AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
$$;
REVOKE EXECUTE ON FUNCTION public.user_order_company_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_order_company_ids() TO authenticated, service_role;

DROP POLICY "Producer and seller see order" ON public.orders;
CREATE POLICY "Producer and seller see order" ON public.orders FOR SELECT TO authenticated
  USING (producer_id = (SELECT auth.uid()) OR company_id IN (SELECT public.user_order_company_ids()));
DROP POLICY "Producer and seller see order items" ON public.order_items;
CREATE POLICY "Producer and seller see order items" ON public.order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id
    AND (o.producer_id = (SELECT auth.uid()) OR o.company_id IN (SELECT public.user_order_company_ids()))));
DROP POLICY "Producer and seller see receipts" ON public.order_receipts;
CREATE POLICY "Producer and seller see receipts" ON public.order_receipts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_receipts.order_id
    AND (o.producer_id = (SELECT auth.uid()) OR o.company_id IN (SELECT public.user_order_company_ids()))));
DROP POLICY "Producer and seller see receipt items" ON public.order_receipt_items;
CREATE POLICY "Producer and seller see receipt items" ON public.order_receipt_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.order_receipts r JOIN public.orders o ON o.id = r.order_id
    WHERE r.id = order_receipt_items.receipt_id
    AND (o.producer_id = (SELECT auth.uid()) OR o.company_id IN (SELECT public.user_order_company_ids()))));
DROP POLICY "Producer and seller see order history" ON public.order_status_history;
CREATE POLICY "Producer and seller see order history" ON public.order_status_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_status_history.order_id
    AND (o.producer_id = (SELECT auth.uid()) OR o.company_id IN (SELECT public.user_order_company_ids()))));

-- Profile matrix: the RTV holds no management permission, logistics only moves orders,
-- the manager keeps what the company configures.
CREATE OR REPLACE FUNCTION public.company_role_allows(p_company uuid, p_role company_role, p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT CASE
    WHEN p_role = 'administrador' THEN true
    WHEN p_role IN ('cliente', 'representante') THEN false
    WHEN p_role = 'logistica' AND p_permission <> 'pedidos' THEN false
    ELSE coalesce(
      (SELECT allowed FROM public.company_role_permissions
        WHERE company_id = p_company AND role = p_role AND permission = p_permission),
      CASE p_permission
        WHEN 'catalogo' THEN p_role = 'gestor'
        WHEN 'pedidos' THEN true
        WHEN 'cotacoes' THEN p_role = 'gestor'
        WHEN 'clientes' THEN p_role = 'gestor'
        WHEN 'visitas' THEN p_role = 'gestor'
        WHEN 'aprovacoes' THEN p_role = 'gestor'
        ELSE false
      END)
  END
$function$;

CREATE OR REPLACE FUNCTION public.set_company_role_permission(p_company_id uuid, p_role company_role, p_permission text, p_allowed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = p_company_id AND user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN
    RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar as permissões.';
  END IF;
  IF p_allowed IS NULL
     OR p_permission NOT IN ('catalogo','pedidos','regioes','cotacoes','clientes','visitas','aprovacoes')
     OR NOT (p_role = 'gestor' OR (p_role = 'logistica' AND p_permission = 'pedidos')) THEN
    RAISE EXCEPTION 'Escolha um perfil e uma permissão válidos.';
  END IF;
  INSERT INTO public.company_role_permissions (company_id, role, permission, allowed)
  VALUES (p_company_id, p_role, p_permission, p_allowed)
  ON CONFLICT (company_id, role, permission) DO UPDATE SET allowed = excluded.allowed, updated_at = now();
END $function$;