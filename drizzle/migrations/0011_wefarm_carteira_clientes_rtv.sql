CREATE TABLE public.company_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  producer_id uuid NOT NULL,
  assigned_rtv_id uuid,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, producer_id)
);
GRANT SELECT ON public.company_clients TO authenticated;
GRANT ALL ON public.company_clients TO service_role;
ALTER TABLE public.company_clients ENABLE ROW LEVEL SECURITY;
CREATE INDEX company_clients_company_idx ON public.company_clients(company_id, created_at DESC);
CREATE INDEX company_clients_rtv_idx ON public.company_clients(assigned_rtv_id, company_id);
COMMENT ON TABLE public.company_clients IS 'Carteira comercial privada; nomes e regiões exibidos vêm das cotações já enviadas à empresa.';
COMMENT ON COLUMN public.company_clients.assigned_rtv_id IS 'Usuário com vínculo comercial ativo; vazio deixa o cliente com a gestão.';

ALTER TABLE public.company_role_permissions DROP CONSTRAINT company_role_permissions_permission_check;
ALTER TABLE public.company_role_permissions
  ADD CONSTRAINT company_role_permissions_permission_check CHECK (permission IN ('catalogo','pedidos','regioes','cotacoes','clientes'));

CREATE OR REPLACE FUNCTION public.company_role_allows(p_company uuid, p_role public.company_role, p_permission text)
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
        WHEN 'cotacoes' THEN p_role = 'gestor'
        WHEN 'clientes' THEN p_role = 'gestor'
        ELSE false
      END)
  END
$$;

CREATE FUNCTION public.can_manage_company_clients(p_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.company_members
    WHERE company_id = p_company AND user_id = auth.uid()
      AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
      AND public.company_role_allows(company_id, role, 'clientes')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_company_clients(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_company_clients(uuid) TO authenticated, service_role;

CREATE POLICY "Management reads portfolio and RTV reads own clients" ON public.company_clients
FOR SELECT TO authenticated USING (
  company_id IN (SELECT public.user_company_ids())
  AND (public.can_manage_company_clients(company_id) OR assigned_rtv_id = auth.uid())
);

CREATE FUNCTION public.company_client_candidates(p_company_id uuid)
RETURNS TABLE(producer_id uuid, producer_name text, city text, state text, last_request_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_company_clients(p_company_id) THEN
    RAISE EXCEPTION 'Você não tem permissão para gerenciar esta carteira.';
  END IF;
  RETURN QUERY
    SELECT latest.producer_id, latest.producer_name, latest.city, latest.state, latest.last_request_at
    FROM (
      SELECT DISTINCT ON (q.producer_id)
        q.producer_id, q.producer_name, q.city, q.state, q.created_at AS last_request_at
      FROM public.quote_requests q
      WHERE EXISTS(
        SELECT 1 FROM public.quote_request_suppliers s
        WHERE s.request_id = q.id AND s.company_id = p_company_id
      ) AND NOT EXISTS(
        SELECT 1 FROM public.company_clients c
        WHERE c.company_id = p_company_id AND c.producer_id = q.producer_id
      )
      ORDER BY q.producer_id, q.created_at DESC
    ) latest
    ORDER BY latest.last_request_at DESC
    LIMIT 200;
END $$;

CREATE FUNCTION public.company_clients_list(p_company_id uuid)
RETURNS TABLE(client_id uuid, producer_id uuid, producer_name text, city text, state text, last_request_at timestamptz, assigned_rtv_id uuid, notes text, created_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_manage boolean;
BEGIN
  IF auth.uid() IS NULL OR p_company_id NOT IN (SELECT public.user_company_ids()) THEN
    RAISE EXCEPTION 'Você não faz parte desta empresa.';
  END IF;
  v_manage := public.can_manage_company_clients(p_company_id);
  RETURN QUERY
    SELECT c.id, c.producer_id, coalesce(latest.producer_name, 'Produtor'), latest.city, latest.state,
      latest.last_request_at, c.assigned_rtv_id, c.notes, c.created_at, c.updated_at
    FROM public.company_clients c
    LEFT JOIN LATERAL (
      SELECT q.producer_name, q.city, q.state, q.created_at AS last_request_at
      FROM public.quote_requests q
      WHERE q.producer_id = c.producer_id AND EXISTS(
        SELECT 1 FROM public.quote_request_suppliers s
        WHERE s.request_id = q.id AND s.company_id = c.company_id
      )
      ORDER BY q.created_at DESC LIMIT 1
    ) latest ON true
    WHERE c.company_id = p_company_id AND (v_manage OR c.assigned_rtv_id = auth.uid())
    ORDER BY latest.last_request_at DESC NULLS LAST, c.created_at DESC
    LIMIT 500;
END $$;

CREATE FUNCTION public.save_company_client(p_company_id uuid, p_producer_id uuid, p_assigned_rtv_id uuid DEFAULT NULL, p_notes text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_company_clients(p_company_id) THEN
    RAISE EXCEPTION 'Você não tem permissão para gerenciar esta carteira.';
  END IF;
  IF p_producer_id IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.quote_requests q
    JOIN public.quote_request_suppliers s ON s.request_id = q.id
    WHERE q.producer_id = p_producer_id AND s.company_id = p_company_id
  ) THEN
    RAISE EXCEPTION 'Escolha um produtor que já enviou uma cotação a esta empresa.';
  END IF;
  IF p_assigned_rtv_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.company_members
    WHERE company_id = p_company_id AND user_id = p_assigned_rtv_id
      AND role IN ('administrador','gestor','representante')
      AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
  ) THEN
    RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.';
  END IF;
  IF char_length(coalesce(p_notes, '')) > 2000 THEN
    RAISE EXCEPTION 'As observações devem ter até 2000 caracteres.';
  END IF;
  INSERT INTO public.company_clients(company_id, producer_id, assigned_rtv_id, notes, created_by)
  VALUES (p_company_id, p_producer_id, p_assigned_rtv_id, btrim(coalesce(p_notes, '')), auth.uid())
  ON CONFLICT (company_id, producer_id) DO UPDATE SET
    assigned_rtv_id = excluded.assigned_rtv_id,
    notes = excluded.notes,
    updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION public.update_company_client_notes(p_client_id uuid, p_notes text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_client public.company_clients%rowtype;
BEGIN
  SELECT * INTO v_client FROM public.company_clients WHERE id = p_client_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado.'; END IF;
  IF auth.uid() IS NULL OR v_client.company_id NOT IN (SELECT public.user_company_ids())
    OR (NOT public.can_manage_company_clients(v_client.company_id) AND v_client.assigned_rtv_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a este cliente.';
  END IF;
  IF char_length(coalesce(p_notes, '')) > 2000 THEN
    RAISE EXCEPTION 'As observações devem ter até 2000 caracteres.';
  END IF;
  UPDATE public.company_clients SET notes = btrim(coalesce(p_notes, '')), updated_at = now() WHERE id = p_client_id;
END $$;

CREATE FUNCTION public.remove_company_client(p_client_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company uuid;
BEGIN
  SELECT company_id INTO v_company FROM public.company_clients WHERE id = p_client_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado.'; END IF;
  IF auth.uid() IS NULL OR NOT public.can_manage_company_clients(v_company) THEN
    RAISE EXCEPTION 'Você não tem permissão para gerenciar esta carteira.';
  END IF;
  DELETE FROM public.company_clients WHERE id = p_client_id;
END $$;

CREATE OR REPLACE FUNCTION public.manage_company_member(p_member_id uuid, p_role public.company_role DEFAULT NULL, p_title text DEFAULT '', p_remove boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member company_members%rowtype; v_company uuid;
BEGIN
 SELECT company_id INTO v_company FROM company_members WHERE id=p_member_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
 PERFORM id FROM companies WHERE id=v_company FOR UPDATE;
 SELECT * INTO v_member FROM company_members WHERE id=p_member_id AND company_id=v_company FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=auth.uid() AND role='administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar a equipe.'; END IF;
 IF v_member.role='administrador' AND (p_remove OR p_role IS DISTINCT FROM 'administrador'::company_role) AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND id<>v_member.id AND role='administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'A empresa precisa manter ao menos um administrador com vínculo ativo.'; END IF;
 IF p_remove OR p_role NOT IN ('administrador','gestor','representante') THEN
  UPDATE company_service_areas SET rtv_user_id=NULL WHERE company_id=v_company AND rtv_user_id=v_member.user_id AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=v_member.user_id AND id<>v_member.id AND role IN ('administrador','gestor','representante') AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date));
  UPDATE company_clients SET assigned_rtv_id=NULL, updated_at=now() WHERE company_id=v_company AND assigned_rtv_id=v_member.user_id AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=v_member.user_id AND id<>v_member.id AND role IN ('administrador','gestor','representante') AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date));
 END IF;
 IF p_remove THEN
  DELETE FROM company_members WHERE id=p_member_id;
 ELSE
  IF p_role IS NULL OR length(coalesce(p_title,''))>120 THEN RAISE EXCEPTION 'Informe um perfil e um cargo com até 120 caracteres.'; END IF;
  UPDATE company_members SET role=p_role,title=nullif(btrim(coalesce(p_title,'')),'') WHERE id=p_member_id;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.set_company_role_permission(p_company_id uuid, p_role public.company_role, p_permission text, p_allowed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = p_company_id AND user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN
    RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar as permissões.';
  END IF;
  IF p_role NOT IN ('gestor','representante','logistica') OR p_permission NOT IN ('catalogo','pedidos','regioes','cotacoes','clientes') OR p_allowed IS NULL THEN
    RAISE EXCEPTION 'Escolha um perfil e uma permissão válidos.';
  END IF;
  INSERT INTO public.company_role_permissions (company_id, role, permission, allowed)
  VALUES (p_company_id, p_role, p_permission, p_allowed)
  ON CONFLICT (company_id, role, permission) DO UPDATE SET allowed = excluded.allowed, updated_at = now();
END $$;

REVOKE EXECUTE ON FUNCTION public.company_client_candidates(uuid), public.company_clients_list(uuid), public.save_company_client(uuid,uuid,uuid,text), public.update_company_client_notes(uuid,text), public.remove_company_client(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.company_client_candidates(uuid), public.company_clients_list(uuid), public.save_company_client(uuid,uuid,uuid,text), public.update_company_client_notes(uuid,text), public.remove_company_client(uuid) TO authenticated, service_role;