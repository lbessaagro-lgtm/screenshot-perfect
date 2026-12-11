ALTER TABLE public.company_members ADD COLUMN price_autonomy boolean NOT NULL DEFAULT true;

ALTER TABLE public.proposals
  ADD COLUMN approval_status text NOT NULL DEFAULT 'nao_exigida'
    CHECK (approval_status IN ('nao_exigida','pendente','aprovada','recusada')),
  ADD COLUMN approval_decided_by uuid,
  ADD COLUMN approval_decided_at timestamptz,
  ADD COLUMN approval_note text CHECK (approval_note IS NULL OR char_length(approval_note) <= 500);
CREATE INDEX proposals_company_approval_idx ON public.proposals (company_id, approval_status);

-- True when none of the person's active links in the company may set prices alone.
CREATE OR REPLACE FUNCTION public.proposal_needs_approval(p_company uuid, p_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT NOT EXISTS(
    SELECT 1 FROM public.company_members m
    WHERE m.company_id = p_company AND m.user_id = p_user
      AND m.starts_on <= current_date AND (m.ends_on IS NULL OR m.ends_on >= current_date)
      AND (m.price_autonomy OR public.company_role_allows(m.company_id, m.role, 'aprovacoes'))
  )
$function$;
REVOKE EXECUTE ON FUNCTION public.proposal_needs_approval(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_member_price_autonomy(p_member_id uuid, p_autonomy boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_member public.company_members%rowtype;
begin
  if v_uid is null then raise exception 'Entre na sua conta para alterar a equipe.'; end if;
  if p_autonomy is null then raise exception 'Informe se a pessoa tem autonomia de preços.'; end if;
  select * into v_member from public.company_members where id = p_member_id for update;
  if not found or not exists (
    select 1 from public.company_members m
    where m.company_id = v_member.company_id and m.user_id = v_uid
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
      and public.company_role_allows(m.company_id, m.role, 'aprovacoes')
  ) then raise exception 'Você não tem permissão para definir a autonomia de preços.'; end if;
  if v_member.user_id = v_uid then raise exception 'Você não pode alterar a sua própria autonomia de preços.'; end if;
  if v_member.role = 'administrador' then raise exception 'Administradores sempre têm autonomia de preços.'; end if;
  update public.company_members set price_autonomy = p_autonomy where id = p_member_id;
end $function$;
REVOKE EXECUTE ON FUNCTION public.set_member_price_autonomy(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_price_autonomy(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.readable_company_supplier_ids()
 RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.id FROM quote_request_suppliers s
  WHERE EXISTS(
    SELECT 1 FROM company_members m
    WHERE m.company_id=s.company_id AND m.user_id=auth.uid()
      AND m.starts_on <= current_date AND (m.ends_on IS NULL OR m.ends_on >= current_date)
      AND (
        public.company_role_allows(m.company_id, m.role, 'cotacoes')
        OR public.company_role_allows(m.company_id, m.role, 'aprovacoes')
        OR (m.role='representante' AND s.assigned_rtv_id=auth.uid())
        OR EXISTS(SELECT 1 FROM orders o WHERE o.request_id=s.request_id AND o.company_id=s.company_id)
      )
  )
$function$;

DROP POLICY "Producer sees all proposals, company sees own" ON public.proposals;
CREATE POLICY "Producer sees released proposals, company sees own" ON public.proposals
  FOR SELECT TO authenticated USING (
    (approval_status IN ('nao_exigida','aprovada') AND request_id IN (SELECT public.owned_request_ids()))
    OR EXISTS (SELECT 1 FROM public.quote_request_suppliers s
      WHERE s.request_id = proposals.request_id AND s.company_id = proposals.company_id
        AND s.id IN (SELECT public.readable_company_supplier_ids()))
  );

CREATE OR REPLACE FUNCTION public.guard_proposal_responder()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN
  IF TG_OP='UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  -- Set only inside decide_proposal_approval, which checks the approver itself.
  IF TG_OP='UPDATE' AND current_setting('wefarm.approval_decision', true) = '1' THEN RETURN NEW; END IF;
  PERFORM id FROM quote_request_suppliers WHERE request_id=NEW.request_id AND company_id=NEW.company_id FOR UPDATE;
  IF NOT public.can_respond_company_quote(NEW.request_id,NEW.company_id) THEN RAISE EXCEPTION 'Somente o RTV responsável ou a gestão pode responder esta cotação.'; END IF;
  RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.decide_proposal_approval(p_proposal_id uuid, p_approve boolean, p_note text DEFAULT NULL)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_prop public.proposals%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_result text;
begin
  if v_uid is null then raise exception 'Entre na sua conta para decidir sobre a proposta.'; end if;
  if p_approve is null then raise exception 'Informe se a proposta foi aprovada ou recusada.'; end if;
  select * into v_prop from public.proposals where id = p_proposal_id for update;
  if not found or not exists (
    select 1 from public.company_members m
    where m.company_id = v_prop.company_id and m.user_id = v_uid
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  ) then raise exception 'Proposta não encontrada.'; end if;
  if not exists (
    select 1 from public.company_members m
    where m.company_id = v_prop.company_id and m.user_id = v_uid
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
      and public.company_role_allows(m.company_id, m.role, 'aprovacoes')
  ) then raise exception 'Você não tem permissão para aprovar propostas desta revenda.'; end if;
  if v_prop.approval_status <> 'pendente' or v_prop.status <> 'enviada' then
    raise exception 'Esta proposta não está aguardando aprovação.';
  end if;
  if not exists (select 1 from public.quote_requests where id = v_prop.request_id and status = 'aberta') then
    raise exception 'Essa cotação já foi encerrada.';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then raise exception 'A observação deve ter até 500 caracteres.'; end if;
  if not p_approve and v_note is null then raise exception 'Informe o motivo da recusa.'; end if;
  v_result := case when p_approve then 'aprovada' else 'recusada' end;
  perform set_config('wefarm.approval_decision', '1', true);
  update public.proposals set approval_status = v_result, approval_decided_by = v_uid,
    approval_decided_at = now(), approval_note = v_note where id = p_proposal_id;
  perform set_config('wefarm.approval_decision', '', true);
  return v_result;
end $function$;
REVOKE EXECUTE ON FUNCTION public.decide_proposal_approval(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_proposal_approval(uuid, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_proposal(p jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_request uuid := (p->>'request_id')::uuid;
  v_company uuid := (p->>'company_id')::uuid;
  v_req quote_requests%rowtype;
  v_id uuid;
  v_status proposal_status;
  v_item jsonb;
  v_name text;
  v_approval text;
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
  v_approval := case when public.proposal_needs_approval(v_company, v_uid) then 'pendente' else 'nao_exigida' end;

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
      approval_status = v_approval, approval_decided_by = null, approval_decided_at = null, approval_note = null,
      updated_at = now()
    where id = v_id;
    delete from proposal_items where proposal_id = v_id;
  else
    insert into proposals (request_id, company_id, rtv_id, rtv_name, freight, payment_method, payment_terms, delivery_days, valid_until, notes, approval_status)
    values (v_request, v_company, v_uid, coalesce(v_name, ''), coalesce((p->>'freight')::numeric, 0), btrim(p->>'payment_method'),
      nullif(btrim(coalesce(p->>'payment_terms', '')), ''), nullif(p->>'delivery_days', '')::integer,
      nullif(p->>'valid_until', '')::date, nullif(btrim(coalesce(p->>'notes', '')), ''), v_approval)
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
end $function$;

CREATE OR REPLACE FUNCTION public.accept_proposal(p_proposal_id uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
  select * into v_prop from proposals where id = p_proposal_id;
  if v_prop.approval_status not in ('nao_exigida','aprovada') then raise exception 'Proposta não encontrada.'; end if;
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
end $function$;