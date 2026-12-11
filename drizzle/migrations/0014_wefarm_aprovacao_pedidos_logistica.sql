ALTER TABLE public.companies ADD COLUMN requires_order_approval boolean NOT NULL DEFAULT false;

ALTER TABLE public.orders
  ADD COLUMN approval_status text NOT NULL DEFAULT 'nao_exigida'
    CHECK (approval_status IN ('nao_exigida','pendente','aprovado','recusado')),
  ADD COLUMN approval_decided_by uuid,
  ADD COLUMN approval_decided_at timestamptz,
  ADD COLUMN approval_note text CHECK (approval_note IS NULL OR char_length(approval_note) <= 500);
CREATE INDEX orders_company_approval_idx ON public.orders (company_id, approval_status);

ALTER TABLE public.company_role_permissions DROP CONSTRAINT company_role_permissions_permission_check;
ALTER TABLE public.company_role_permissions ADD CONSTRAINT company_role_permissions_permission_check
  CHECK (permission = ANY (ARRAY['catalogo','pedidos','regioes','cotacoes','clientes','visitas','aprovacoes']));

CREATE OR REPLACE FUNCTION public.company_role_allows(p_company uuid, p_role company_role, p_permission text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
        WHEN 'visitas' THEN p_role = 'gestor'
        WHEN 'aprovacoes' THEN p_role = 'gestor'
        ELSE false
      END)
  END
$function$;

CREATE OR REPLACE FUNCTION public.set_company_role_permission(p_company_id uuid, p_role company_role, p_permission text, p_allowed boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = p_company_id AND user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN
    RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar as permissões.';
  END IF;
  IF p_role NOT IN ('gestor','representante','logistica') OR p_permission NOT IN ('catalogo','pedidos','regioes','cotacoes','clientes','visitas','aprovacoes') OR p_allowed IS NULL THEN
    RAISE EXCEPTION 'Escolha um perfil e uma permissão válidos.';
  END IF;
  INSERT INTO public.company_role_permissions (company_id, role, permission, allowed)
  VALUES (p_company_id, p_role, p_permission, p_allowed)
  ON CONFLICT (company_id, role, permission) DO UPDATE SET allowed = excluded.allowed, updated_at = now();
END $function$;

CREATE OR REPLACE FUNCTION public.set_new_order_approval()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  new.approval_status := case
    when (select requires_order_approval from public.companies where id = new.company_id) then 'pendente'
    else 'nao_exigida' end;
  new.approval_decided_by := null;
  new.approval_decided_at := null;
  new.approval_note := null;
  return new;
end $function$;
REVOKE EXECUTE ON FUNCTION public.set_new_order_approval() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER before_order_created BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_new_order_approval();

CREATE OR REPLACE FUNCTION public.decide_order_approval(p_order_id uuid, p_approve boolean, p_note text DEFAULT NULL)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then raise exception 'Entre na sua conta para decidir sobre o pedido.'; end if;
  if p_approve is null then raise exception 'Informe se o pedido foi aprovado ou recusado.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not exists (
    select 1 from public.company_members
    where company_id = v_order.company_id and user_id = v_uid
      and starts_on <= current_date and (ends_on is null or ends_on >= current_date)
  ) then raise exception 'Pedido não encontrado.'; end if;
  if not exists (
    select 1 from public.company_members
    where company_id = v_order.company_id and user_id = v_uid
      and starts_on <= current_date and (ends_on is null or ends_on >= current_date)
      and public.company_role_allows(company_id, role, 'aprovacoes')
  ) then raise exception 'Você não tem permissão para aprovar pedidos desta revenda.'; end if;
  if v_order.approval_status <> 'pendente' or v_order.status <> 'confirmado' then
    raise exception 'Este pedido não está aguardando aprovação.';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then raise exception 'A observação deve ter até 500 caracteres.'; end if;
  if not p_approve and v_note is null then raise exception 'Informe o motivo da recusa.'; end if;

  if p_approve then
    update public.orders set approval_status = 'aprovado', approval_decided_by = v_uid,
      approval_decided_at = now(), approval_note = v_note where id = p_order_id;
    insert into public.order_status_history (order_id, status, note, created_by)
    values (p_order_id, 'confirmado',
      'Pedido aprovado pela gestão e liberado para a logística.' || coalesce(' ' || v_note, ''), v_uid);
    return 'aprovado';
  end if;
  update public.orders set approval_status = 'recusado', status = 'cancelado', approval_decided_by = v_uid,
    approval_decided_at = now(), approval_note = v_note where id = p_order_id;
  insert into public.order_status_history (order_id, status, note, created_by)
  values (p_order_id, 'cancelado', 'Pedido recusado pela gestão da revenda. Motivo: ' || v_note, v_uid);
  return 'recusado';
end $function$;
REVOKE EXECUTE ON FUNCTION public.decide_order_approval(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_order_approval(uuid, boolean, text) TO authenticated;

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
  if v_order.approval_status = 'pendente' then raise exception 'Este pedido aguarda a aprovação da gestão antes de seguir para a logística.'; end if;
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