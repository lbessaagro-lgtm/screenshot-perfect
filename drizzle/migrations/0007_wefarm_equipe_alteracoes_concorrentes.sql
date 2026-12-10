CREATE OR REPLACE FUNCTION public.manage_company_member(p_member_id uuid, p_role public.company_role DEFAULT NULL, p_title text DEFAULT '', p_remove boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member company_members%rowtype; v_company uuid;
BEGIN
 SELECT company_id INTO v_company FROM company_members WHERE id=p_member_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
 PERFORM id FROM companies WHERE id=v_company FOR UPDATE;
 SELECT * INTO v_member FROM company_members WHERE id=p_member_id AND company_id=v_company FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=auth.uid() AND role='administrador') THEN RAISE EXCEPTION 'Somente administradores podem alterar a equipe.'; END IF;
 IF v_member.role='administrador' AND (p_remove OR p_role IS DISTINCT FROM 'administrador'::company_role) AND (SELECT count(*) FROM company_members WHERE company_id=v_company AND role='administrador')<=1 THEN RAISE EXCEPTION 'A empresa precisa manter ao menos um administrador.'; END IF;
 IF p_remove THEN
  UPDATE company_service_areas SET rtv_user_id=NULL WHERE company_id=v_company AND rtv_user_id=v_member.user_id AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=v_member.user_id AND id<>v_member.id);
  DELETE FROM company_members WHERE id=p_member_id;
 ELSE
  IF p_role IS NULL OR length(coalesce(p_title,''))>120 THEN RAISE EXCEPTION 'Informe um perfil e um cargo com até 120 caracteres.'; END IF;
  UPDATE company_members SET role=p_role,title=nullif(btrim(coalesce(p_title,'')),'') WHERE id=p_member_id;
 END IF;
END $$;