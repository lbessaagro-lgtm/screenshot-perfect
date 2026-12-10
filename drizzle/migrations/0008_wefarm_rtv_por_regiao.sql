CREATE INDEX quote_request_suppliers_assigned_idx ON public.quote_request_suppliers(assigned_rtv_id,company_id);
CREATE FUNCTION public.can_respond_company_quote(p_request uuid,p_company uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM company_members m JOIN quote_request_suppliers s ON s.company_id=m.company_id WHERE s.request_id=p_request AND s.company_id=p_company AND m.user_id=auth.uid() AND (m.role IN ('administrador','gestor') OR (m.role='representante' AND s.assigned_rtv_id=auth.uid()))) $$;
CREATE FUNCTION public.readable_company_supplier_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT s.id FROM quote_request_suppliers s WHERE EXISTS(SELECT 1 FROM company_members m WHERE m.company_id=s.company_id AND m.user_id=auth.uid() AND (m.role IN ('administrador','gestor') OR (m.role='representante' AND s.assigned_rtv_id=auth.uid()) OR EXISTS(SELECT 1 FROM orders o WHERE o.request_id=s.request_id AND o.company_id=s.company_id))) $$;
CREATE OR REPLACE FUNCTION public.company_request_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT request_id FROM quote_request_suppliers WHERE id IN (SELECT public.readable_company_supplier_ids()) $$;
ALTER POLICY "Producer sees chosen suppliers, company sees own" ON public.quote_request_suppliers USING (request_id IN (SELECT public.owned_request_ids()) OR id IN (SELECT public.readable_company_supplier_ids()));
ALTER POLICY "Producer sees all proposals, company sees own" ON public.proposals USING (request_id IN (SELECT public.owned_request_ids()) OR EXISTS(SELECT 1 FROM quote_request_suppliers s WHERE s.request_id=proposals.request_id AND s.company_id=proposals.company_id AND s.id IN (SELECT public.readable_company_supplier_ids())));
CREATE FUNCTION public.validate_service_area_rtv() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 NEW.state:=upper(btrim(NEW.state)); NEW.city:=nullif(btrim(NEW.city),'');
 IF NEW.state NOT IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') THEN RAISE EXCEPTION 'Escolha um estado válido.'; END IF;
 PERFORM id FROM companies WHERE id=NEW.company_id FOR UPDATE;
 IF NEW.rtv_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=NEW.company_id AND user_id=NEW.rtv_user_id AND role IN ('administrador','gestor','representante')) THEN RAISE EXCEPTION 'Escolha um integrante comercial desta empresa.'; END IF;
 IF EXISTS(SELECT 1 FROM company_service_areas WHERE company_id=NEW.company_id AND state=NEW.state AND lower(coalesce(city,''))=lower(coalesce(NEW.city,'')) AND id<>NEW.id) THEN RAISE EXCEPTION 'Essa região já está cadastrada. Edite o responsável existente.'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER validate_service_area_rtv BEFORE INSERT OR UPDATE ON public.company_service_areas FOR EACH ROW EXECUTE FUNCTION public.validate_service_area_rtv();
CREATE FUNCTION public.assign_new_quote_rtv() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE v_city text; v_state text; BEGIN
 SELECT city,state INTO v_city,v_state FROM quote_requests WHERE id=NEW.request_id;
 SELECT a.rtv_user_id INTO NEW.assigned_rtv_id FROM company_service_areas a WHERE a.company_id=NEW.company_id AND a.state=v_state AND (a.city IS NULL OR lower(btrim(a.city))=lower(btrim(v_city))) ORDER BY (a.city IS NULL),a.created_at DESC,a.id LIMIT 1;
 IF NEW.assigned_rtv_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=NEW.company_id AND user_id=NEW.assigned_rtv_id AND role IN ('administrador','gestor','representante')) THEN NEW.assigned_rtv_id:=NULL; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER assign_new_quote_rtv BEFORE INSERT ON public.quote_request_suppliers FOR EACH ROW EXECUTE FUNCTION public.assign_new_quote_rtv();
CREATE FUNCTION public.guard_proposal_responder() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF TG_OP='UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 PERFORM id FROM quote_request_suppliers WHERE request_id=NEW.request_id AND company_id=NEW.company_id FOR UPDATE;
 IF NOT public.can_respond_company_quote(NEW.request_id,NEW.company_id) THEN RAISE EXCEPTION 'Somente o RTV responsável ou a gestão pode responder esta cotação.'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER guard_proposal_responder BEFORE INSERT OR UPDATE ON public.proposals FOR EACH ROW EXECUTE FUNCTION public.guard_proposal_responder();
CREATE FUNCTION public.assign_quote_representative(p_request_id uuid,p_company_id uuid,p_rtv_user_id uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE v_request quote_requests%rowtype; BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=p_company_id AND user_id=auth.uid() AND role IN ('administrador','gestor')) THEN RAISE EXCEPTION 'Somente a gestão pode redirecionar cotações.'; END IF;
 SELECT * INTO v_request FROM quote_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR v_request.status<>'aberta' OR v_request.expires_at<=now() THEN RAISE EXCEPTION 'Somente cotações abertas e dentro do prazo podem ser redirecionadas.'; END IF;
 IF p_rtv_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=p_company_id AND user_id=p_rtv_user_id AND role IN ('administrador','gestor','representante')) THEN RAISE EXCEPTION 'Escolha um integrante comercial desta empresa.'; END IF;
 UPDATE quote_request_suppliers SET assigned_rtv_id=p_rtv_user_id WHERE request_id=p_request_id AND company_id=p_company_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Essa cotação não foi enviada à sua empresa.'; END IF; END $$;
REVOKE EXECUTE ON FUNCTION public.can_respond_company_quote(uuid,uuid),public.readable_company_supplier_ids(),public.assign_quote_representative(uuid,uuid,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.can_respond_company_quote(uuid,uuid),public.readable_company_supplier_ids(),public.assign_quote_representative(uuid,uuid,uuid) TO authenticated,service_role;
REVOKE EXECUTE ON FUNCTION public.validate_service_area_rtv(),public.assign_new_quote_rtv(),public.guard_proposal_responder() FROM public,anon;