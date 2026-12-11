ALTER TABLE public.company_members
  ADD COLUMN starts_on date NOT NULL DEFAULT current_date,
  ADD COLUMN ends_on date,
  ADD CONSTRAINT company_members_period_check CHECK (ends_on IS NULL OR ends_on >= starts_on);
COMMENT ON COLUMN public.company_members.starts_on IS 'Primeiro dia em que este vínculo comercial concede acesso.';
COMMENT ON COLUMN public.company_members.ends_on IS 'Último dia de acesso; vazio indica vínculo sem data de encerramento.';

ALTER TABLE public.company_role_permissions DROP CONSTRAINT company_role_permissions_permission_check;
ALTER TABLE public.company_role_permissions
  ADD CONSTRAINT company_role_permissions_permission_check CHECK (permission IN ('catalogo','pedidos','regioes','cotacoes'));

CREATE OR REPLACE FUNCTION public.user_company_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
$$;
CREATE OR REPLACE FUNCTION public.user_admin_company_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
$$;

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
        ELSE false
      END)
  END
$$;

CREATE OR REPLACE FUNCTION public.user_catalog_manager_company_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
    AND public.company_role_allows(company_id, role, 'catalogo')
$$;
CREATE OR REPLACE FUNCTION public.user_area_manager_company_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT company_id FROM public.company_members
  WHERE user_id = auth.uid() AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
    AND public.company_role_allows(company_id, role, 'regioes')
$$;

CREATE OR REPLACE FUNCTION public.can_respond_company_quote(p_request uuid,p_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(
    SELECT 1 FROM company_members m
    JOIN quote_request_suppliers s ON s.company_id=m.company_id
    WHERE s.request_id=p_request AND s.company_id=p_company AND m.user_id=auth.uid()
      AND m.starts_on <= current_date AND (m.ends_on IS NULL OR m.ends_on >= current_date)
      AND (m.role IN ('administrador','gestor') OR (m.role='representante' AND s.assigned_rtv_id=auth.uid()))
  )
$$;

CREATE OR REPLACE FUNCTION public.readable_company_supplier_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT s.id FROM quote_request_suppliers s
  WHERE EXISTS(
    SELECT 1 FROM company_members m
    WHERE m.company_id=s.company_id AND m.user_id=auth.uid()
      AND m.starts_on <= current_date AND (m.ends_on IS NULL OR m.ends_on >= current_date)
      AND (
        public.company_role_allows(m.company_id, m.role, 'cotacoes')
        OR (m.role='representante' AND s.assigned_rtv_id=auth.uid())
        OR EXISTS(SELECT 1 FROM orders o WHERE o.request_id=s.request_id AND o.company_id=s.company_id)
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.validate_service_area_rtv() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 NEW.state:=upper(btrim(NEW.state)); NEW.city:=nullif(btrim(NEW.city),'');
 IF NEW.state NOT IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') THEN RAISE EXCEPTION 'Escolha um estado válido.'; END IF;
 PERFORM id FROM companies WHERE id=NEW.company_id FOR UPDATE;
 IF NEW.rtv_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=NEW.company_id AND user_id=NEW.rtv_user_id AND role IN ('administrador','gestor','representante') AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.'; END IF;
 IF EXISTS(SELECT 1 FROM company_service_areas WHERE company_id=NEW.company_id AND state=NEW.state AND lower(coalesce(city,''))=lower(coalesce(NEW.city,'')) AND id<>NEW.id) THEN RAISE EXCEPTION 'Essa região já está cadastrada. Edite o responsável existente.'; END IF;
 RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.assign_new_quote_rtv() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE v_city text; v_state text; BEGIN
 SELECT city,state INTO v_city,v_state FROM quote_requests WHERE id=NEW.request_id;
 SELECT a.rtv_user_id INTO NEW.assigned_rtv_id FROM company_service_areas a WHERE a.company_id=NEW.company_id AND a.state=v_state AND (a.city IS NULL OR lower(btrim(a.city))=lower(btrim(v_city))) ORDER BY (a.city IS NULL),a.created_at DESC,a.id LIMIT 1;
 IF NEW.assigned_rtv_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=NEW.company_id AND user_id=NEW.assigned_rtv_id AND role IN ('administrador','gestor','representante') AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN NEW.assigned_rtv_id:=NULL; END IF;
 RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.assign_quote_representative(p_request_id uuid,p_company_id uuid,p_rtv_user_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE v_request quote_requests%rowtype; BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=p_company_id AND user_id=auth.uid() AND role IN ('administrador','gestor') AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'Somente a gestão com vínculo ativo pode redirecionar cotações.'; END IF;
 SELECT * INTO v_request FROM quote_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR v_request.status<>'aberta' OR v_request.expires_at<=now() THEN RAISE EXCEPTION 'Somente cotações abertas e dentro do prazo podem ser redirecionadas.'; END IF;
 IF p_rtv_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=p_company_id AND user_id=p_rtv_user_id AND role IN ('administrador','gestor','representante') AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.'; END IF;
 UPDATE quote_request_suppliers SET assigned_rtv_id=p_rtv_user_id WHERE request_id=p_request_id AND company_id=p_company_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Essa cotação não foi enviada à sua empresa.'; END IF; END $$;

CREATE OR REPLACE FUNCTION public.invite_company_member(p_company_id uuid, p_email text, p_role public.company_role, p_title text DEFAULT '') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
 DECLARE v_email text := lower(btrim(p_email)); v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=p_company_id AND user_id=auth.uid() AND role='administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'Somente administradores com vínculo ativo podem convidar pessoas.'; END IF;
 IF v_email IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR length(v_email)>254 OR p_role IS NULL THEN RAISE EXCEPTION 'Informe um e-mail válido e um perfil.'; END IF;
 IF length(coalesce(p_title,''))>120 THEN RAISE EXCEPTION 'O cargo deve ter até 120 caracteres.'; END IF;
 UPDATE company_invitations SET status='cancelado' WHERE company_id=p_company_id AND email=v_email AND status='pendente' AND expires_at<=now();
 IF EXISTS(SELECT 1 FROM company_invitations WHERE company_id=p_company_id AND email=v_email AND status='pendente') THEN RAISE EXCEPTION 'Já existe um convite pendente para esse e-mail.'; END IF;
 INSERT INTO company_invitations(company_id,email,role,title,created_by) VALUES(p_company_id,v_email,p_role,btrim(coalesce(p_title,'')),auth.uid()) RETURNING id INTO v_id;
 RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.cancel_company_invitation(p_invitation_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company uuid;
BEGIN
 SELECT company_id INTO v_company FROM company_invitations WHERE id=p_invitation_id;
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=auth.uid() AND role='administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN RAISE EXCEPTION 'Somente administradores com vínculo ativo podem cancelar convites.'; END IF;
 UPDATE company_invitations SET status='cancelado' WHERE id=p_invitation_id AND status='pendente';
 IF NOT FOUND THEN RAISE EXCEPTION 'O convite não está pendente.'; END IF;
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
 IF p_remove THEN
  UPDATE company_service_areas SET rtv_user_id=NULL WHERE company_id=v_company AND rtv_user_id=v_member.user_id AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=v_member.user_id AND id<>v_member.id AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date));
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
  IF p_role NOT IN ('gestor','representante','logistica') OR p_permission NOT IN ('catalogo','pedidos','regioes','cotacoes') OR p_allowed IS NULL THEN
    RAISE EXCEPTION 'Escolha um perfil e uma permissão válidos.';
  END IF;
  INSERT INTO company_role_permissions (company_id, role, permission, allowed)
  VALUES (p_company_id, p_role, p_permission, p_allowed)
  ON CONFLICT (company_id, role, permission) DO UPDATE SET allowed = excluded.allowed, updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.set_member_hierarchy(p_member_id uuid, p_level_id uuid DEFAULT NULL, p_leader_member_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member company_members%rowtype; v_company uuid; v_leader company_members%rowtype; v_cursor uuid; v_steps integer := 0;
BEGIN
  SELECT company_id INTO v_company FROM company_members WHERE id = p_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
  PERFORM id FROM companies WHERE id = v_company FOR UPDATE;
  SELECT * INTO v_member FROM company_members WHERE id = p_member_id AND company_id = v_company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = v_company AND user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN
    RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar a equipe.';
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

CREATE FUNCTION public.set_company_member_period(p_member_id uuid, p_starts_on date, p_ends_on date DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member company_members%rowtype; v_company uuid;
BEGIN
  SELECT company_id INTO v_company FROM company_members WHERE id = p_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
  PERFORM id FROM companies WHERE id = v_company FOR UPDATE;
  SELECT * INTO v_member FROM company_members WHERE id = p_member_id AND company_id = v_company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = v_company AND user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN
    RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar o período.';
  END IF;
  IF p_starts_on IS NULL OR (p_ends_on IS NOT NULL AND p_ends_on < p_starts_on) THEN
    RAISE EXCEPTION 'A data final deve ser igual ou posterior à data inicial.';
  END IF;
  IF v_member.role = 'administrador' AND NOT (p_starts_on <= current_date AND (p_ends_on IS NULL OR p_ends_on >= current_date)) AND NOT EXISTS (
    SELECT 1 FROM company_members WHERE company_id = v_company AND id <> v_member.id AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
  ) THEN
    RAISE EXCEPTION 'A empresa precisa manter ao menos um administrador com vínculo ativo.';
  END IF;
  UPDATE company_members SET starts_on = p_starts_on, ends_on = p_ends_on WHERE id = p_member_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_company_member_period(uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_company_member_period(uuid,date,date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_order_status(p_order_id uuid, p_status order_status, p_note text DEFAULT NULL::text)
 RETURNS order_status LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_order public.orders%rowtype;
begin
  if v_uid is null then raise exception 'Entre na sua conta para atualizar o pedido.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not exists (select 1 from public.company_members where company_id = v_order.company_id and user_id = v_uid and starts_on <= current_date and (ends_on is null or ends_on >= current_date) and public.company_role_allows(company_id, role, 'pedidos')) then
    raise exception 'Você não tem permissão para atualizar este pedido.';
  end if;
  if v_order.status in ('entregue', 'cancelado') then raise exception 'Este pedido já foi encerrado.'; end if;
  if p_status not in ('em_separacao', 'expedido', 'disponivel_retirada') then raise exception 'Escolha separação, envio ou disponibilidade para retirada.'; end if;
  if p_status = v_order.status then raise exception 'O pedido já está nesse andamento.'; end if;
  if p_status = 'em_separacao' and v_order.status not in ('confirmado', 'entregue_parcial') then raise exception 'Não é possível voltar o pedido para separação neste andamento.'; end if;
  if p_status in ('expedido', 'disponivel_retirada') and v_order.status not in ('em_separacao', 'entregue_parcial') then raise exception 'Antes de enviar ou liberar a retirada, marque o pedido como em separação.'; end if;
  if p_status = 'expedido' and v_order.delivery_type = 'retirada' then raise exception 'Para este pedido, informe quando estiver disponível para retirada.'; end if;
  if p_status = 'disponivel_retirada' and v_order.delivery_type <> 'retirada' then raise exception 'Esta opção é exclusiva para pedidos com retirada na revenda.'; end if;
  update public.orders set status = p_status where id = p_order_id;
  insert into public.order_status_history (order_id, status, note, created_by) values (p_order_id, p_status, nullif(btrim(coalesce(p_note, '')), ''), v_uid);
  return p_status;
end $function$;