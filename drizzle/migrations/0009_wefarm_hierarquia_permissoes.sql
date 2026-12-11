CREATE TABLE public.company_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX company_levels_name_idx ON public.company_levels (company_id, lower(btrim(name)));
CREATE INDEX company_levels_company_idx ON public.company_levels (company_id, position);
GRANT SELECT, INSERT, DELETE ON public.company_levels TO authenticated;
GRANT UPDATE (name, position) ON public.company_levels TO authenticated;
GRANT ALL ON public.company_levels TO service_role;
ALTER TABLE public.company_levels ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read company levels" ON public.company_levels FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.user_company_ids()));
CREATE POLICY "Admins add company levels" ON public.company_levels FOR INSERT TO authenticated
  WITH CHECK (company_id IN (SELECT public.user_admin_company_ids()));
CREATE POLICY "Admins update company levels" ON public.company_levels FOR UPDATE TO authenticated
  USING (company_id IN (SELECT public.user_admin_company_ids()))
  WITH CHECK (company_id IN (SELECT public.user_admin_company_ids()));
CREATE POLICY "Admins delete company levels" ON public.company_levels FOR DELETE TO authenticated
  USING (company_id IN (SELECT public.user_admin_company_ids()));

ALTER TABLE public.company_members
  ADD COLUMN level_id uuid REFERENCES public.company_levels(id) ON DELETE SET NULL,
  ADD COLUMN leader_member_id uuid REFERENCES public.company_members(id) ON DELETE SET NULL;
CREATE INDEX company_members_level_idx ON public.company_members (level_id);
CREATE INDEX company_members_leader_idx ON public.company_members (leader_member_id);

CREATE TABLE public.company_role_permissions (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  role public.company_role NOT NULL CHECK (role IN ('gestor','representante','logistica')),
  permission text NOT NULL CHECK (permission IN ('catalogo','pedidos','regioes')),
  allowed boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, role, permission)
);
GRANT SELECT ON public.company_role_permissions TO authenticated;
GRANT ALL ON public.company_role_permissions TO service_role;
ALTER TABLE public.company_role_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read role permissions" ON public.company_role_permissions FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.user_company_ids()));

CREATE FUNCTION public.company_role_allows(p_company uuid, p_role public.company_role, p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_role = 'administrador' THEN true
    WHEN p_role = 'cliente' THEN false
    ELSE coalesce(
      (SELECT allowed FROM public.company_role_permissions
        WHERE company_id = p_company AND role = p_role AND permission = p_permission),
      CASE p_permission
        WHEN 'catalogo' THEN p_role = 'gestor'
        WHEN 'pedidos' THEN true
        ELSE false
      END)
  END
$$;
REVOKE EXECUTE ON FUNCTION public.company_role_allows(uuid, public.company_role, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_role_allows(uuid, public.company_role, text) TO service_role;

CREATE OR REPLACE FUNCTION public.user_catalog_manager_company_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND public.company_role_allows(company_id, role, 'catalogo')
$$;

CREATE FUNCTION public.user_area_manager_company_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND public.company_role_allows(company_id, role, 'regioes')
$$;
REVOKE EXECUTE ON FUNCTION public.user_area_manager_company_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_area_manager_company_ids() TO authenticated, service_role;

ALTER POLICY "Admins add service areas" ON public.company_service_areas
  WITH CHECK (company_id IN (SELECT public.user_area_manager_company_ids()));
ALTER POLICY "Admins update service areas" ON public.company_service_areas
  USING (company_id IN (SELECT public.user_area_manager_company_ids()))
  WITH CHECK (company_id IN (SELECT public.user_area_manager_company_ids()));
ALTER POLICY "Admins delete service areas" ON public.company_service_areas
  USING (company_id IN (SELECT public.user_area_manager_company_ids()));

CREATE FUNCTION public.set_company_role_permission(p_company_id uuid, p_role public.company_role, p_permission text, p_allowed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = p_company_id AND user_id = auth.uid() AND role = 'administrador') THEN
    RAISE EXCEPTION 'Somente administradores podem alterar as permissões.';
  END IF;
  IF p_role NOT IN ('gestor','representante','logistica') OR p_permission NOT IN ('catalogo','pedidos','regioes') OR p_allowed IS NULL THEN
    RAISE EXCEPTION 'Escolha um perfil e uma permissão válidos.';
  END IF;
  INSERT INTO company_role_permissions (company_id, role, permission, allowed)
  VALUES (p_company_id, p_role, p_permission, p_allowed)
  ON CONFLICT (company_id, role, permission) DO UPDATE SET allowed = excluded.allowed, updated_at = now();
END $$;
REVOKE EXECUTE ON FUNCTION public.set_company_role_permission(uuid, public.company_role, text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_company_role_permission(uuid, public.company_role, text, boolean) TO authenticated, service_role;

CREATE FUNCTION public.set_member_hierarchy(p_member_id uuid, p_level_id uuid DEFAULT NULL, p_leader_member_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member company_members%rowtype; v_company uuid; v_leader company_members%rowtype; v_cursor uuid; v_steps integer := 0;
BEGIN
  SELECT company_id INTO v_company FROM company_members WHERE id = p_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
  PERFORM id FROM companies WHERE id = v_company FOR UPDATE;
  SELECT * INTO v_member FROM company_members WHERE id = p_member_id AND company_id = v_company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = v_company AND user_id = auth.uid() AND role = 'administrador') THEN
    RAISE EXCEPTION 'Somente administradores podem alterar a equipe.';
  END IF;
  IF p_level_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM company_levels WHERE id = p_level_id AND company_id = v_company) THEN
    RAISE EXCEPTION 'Escolha um nível desta empresa.';
  END IF;
  IF p_leader_member_id IS NOT NULL THEN
    SELECT * INTO v_leader FROM company_members WHERE id = p_leader_member_id AND company_id = v_company;
    IF NOT FOUND THEN RAISE EXCEPTION 'Escolha um líder desta empresa.'; END IF;
    IF v_leader.user_id = v_member.user_id THEN RAISE EXCEPTION 'Uma pessoa não pode responder a si mesma.'; END IF;
    v_cursor := v_leader.leader_member_id;
    WHILE v_cursor IS NOT NULL LOOP
      v_steps := v_steps + 1;
      IF v_cursor = p_member_id OR v_steps > 200 THEN
        RAISE EXCEPTION 'Essa escolha cria um ciclo: o líder indicado já responde a esta pessoa.';
      END IF;
      SELECT leader_member_id INTO v_cursor FROM company_members WHERE id = v_cursor;
    END LOOP;
  END IF;
  UPDATE company_members SET level_id = p_level_id, leader_member_id = p_leader_member_id WHERE id = p_member_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_member_hierarchy(uuid, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_member_hierarchy(uuid, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_order_status(p_order_id uuid, p_status order_status, p_note text DEFAULT NULL::text)
 RETURNS order_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      and public.company_role_allows(company_id, role, 'pedidos')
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
end $function$;