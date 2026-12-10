ALTER TABLE public.company_members ADD COLUMN display_name text NOT NULL DEFAULT '';
UPDATE public.company_members m SET display_name = p.full_name FROM public.profiles p WHERE p.id = m.user_id;
CREATE TABLE public.company_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
 email text NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 role public.company_role NOT NULL, title text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aceito','cancelado')),
 created_by uuid NOT NULL, accepted_by uuid, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
);
GRANT SELECT ON public.company_invitations TO authenticated;
GRANT ALL ON public.company_invitations TO service_role;
ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;
CREATE INDEX company_invitations_company_idx ON public.company_invitations(company_id);
CREATE INDEX company_invitations_email_idx ON public.company_invitations(email);
CREATE UNIQUE INDEX company_invitations_pending_idx ON public.company_invitations(company_id,email) WHERE status = 'pendente';
CREATE POLICY "Administrators read invitations" ON public.company_invitations FOR SELECT TO authenticated USING (company_id IN (SELECT public.user_admin_company_ids()));

CREATE FUNCTION public.invite_company_member(p_company_id uuid, p_email text, p_role public.company_role, p_title text DEFAULT '') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text := lower(btrim(p_email)); v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=p_company_id AND user_id=auth.uid() AND role='administrador') THEN RAISE EXCEPTION 'Somente administradores podem convidar pessoas.'; END IF;
 IF v_email IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR length(v_email)>254 OR p_role IS NULL THEN RAISE EXCEPTION 'Informe um e-mail válido e um perfil.'; END IF;
 IF length(coalesce(p_title,''))>120 THEN RAISE EXCEPTION 'O cargo deve ter até 120 caracteres.'; END IF;
 UPDATE company_invitations SET status='cancelado' WHERE company_id=p_company_id AND email=v_email AND status='pendente' AND expires_at<=now();
 IF EXISTS(SELECT 1 FROM company_invitations WHERE company_id=p_company_id AND email=v_email AND status='pendente') THEN RAISE EXCEPTION 'Já existe um convite pendente para esse e-mail.'; END IF;
 INSERT INTO company_invitations(company_id,email,role,title,created_by) VALUES(p_company_id,v_email,p_role,btrim(coalesce(p_title,'')),auth.uid()) RETURNING id INTO v_id;
 RETURN v_id;
END $$;

CREATE FUNCTION public.my_company_invitations() RETURNS TABLE(id uuid, company_name text, role public.company_role, title text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT i.id,c.name,i.role,i.title,i.expires_at FROM company_invitations i JOIN companies c ON c.id=i.company_id
 WHERE i.status='pendente' AND i.expires_at>now() AND i.email=(SELECT lower(email) FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL) ORDER BY i.created_at DESC
$$;

CREATE FUNCTION public.accept_company_invitation(p_invitation_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv company_invitations%rowtype; v_email text; v_name text;
BEGIN
 SELECT lower(email) INTO v_email FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL;
 IF v_email IS NULL THEN RAISE EXCEPTION 'Entre com uma conta de e-mail confirmado.'; END IF;
 SELECT * INTO v_inv FROM company_invitations WHERE id=p_invitation_id FOR UPDATE;
 IF NOT FOUND OR v_inv.email<>v_email THEN RAISE EXCEPTION 'Convite não encontrado para esta conta.'; END IF;
 IF v_inv.status<>'pendente' OR v_inv.expires_at<=now() THEN RAISE EXCEPTION 'Este convite já foi utilizado, cancelado ou expirou.'; END IF;
 SELECT full_name INTO v_name FROM profiles WHERE id=auth.uid();
 INSERT INTO company_members(company_id,user_id,role,title,display_name) VALUES(v_inv.company_id,auth.uid(),v_inv.role,nullif(v_inv.title,''),coalesce(nullif(v_name,''),v_email)) ON CONFLICT(company_id,user_id,role) DO NOTHING;
 UPDATE company_invitations SET status='aceito',accepted_by=auth.uid() WHERE id=v_inv.id;
 RETURN v_inv.company_id;
END $$;

CREATE FUNCTION public.cancel_company_invitation(p_invitation_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company uuid;
BEGIN
 SELECT company_id INTO v_company FROM company_invitations WHERE id=p_invitation_id;
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_company AND user_id=auth.uid() AND role='administrador') THEN RAISE EXCEPTION 'Somente administradores podem cancelar convites.'; END IF;
 UPDATE company_invitations SET status='cancelado' WHERE id=p_invitation_id AND status='pendente';
 IF NOT FOUND THEN RAISE EXCEPTION 'O convite não está pendente.'; END IF;
END $$;

CREATE FUNCTION public.manage_company_member(p_member_id uuid, p_role public.company_role DEFAULT NULL, p_title text DEFAULT '', p_remove boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member company_members%rowtype;
BEGIN
 SELECT * INTO v_member FROM company_members WHERE id=p_member_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo não encontrado.'; END IF;
 PERFORM id FROM companies WHERE id=v_member.company_id FOR UPDATE;
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_member.company_id AND user_id=auth.uid() AND role='administrador') THEN RAISE EXCEPTION 'Somente administradores podem alterar a equipe.'; END IF;
 IF v_member.role='administrador' AND (p_remove OR p_role IS DISTINCT FROM 'administrador'::company_role) AND (SELECT count(*) FROM company_members WHERE company_id=v_member.company_id AND role='administrador')<=1 THEN RAISE EXCEPTION 'A empresa precisa manter ao menos um administrador.'; END IF;
 IF p_remove THEN
  UPDATE company_service_areas SET rtv_user_id=NULL WHERE company_id=v_member.company_id AND rtv_user_id=v_member.user_id AND NOT EXISTS(SELECT 1 FROM company_members WHERE company_id=v_member.company_id AND user_id=v_member.user_id AND id<>v_member.id);
  DELETE FROM company_members WHERE id=p_member_id;
 ELSE
  IF p_role IS NULL OR length(coalesce(p_title,''))>120 THEN RAISE EXCEPTION 'Informe um perfil e um cargo com até 120 caracteres.'; END IF;
  UPDATE company_members SET role=p_role,title=nullif(btrim(coalesce(p_title,'')),'') WHERE id=p_member_id;
 END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.invite_company_member(uuid,text,public.company_role,text), public.my_company_invitations(), public.accept_company_invitation(uuid), public.cancel_company_invitation(uuid), public.manage_company_member(uuid,public.company_role,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.invite_company_member(uuid,text,public.company_role,text), public.my_company_invitations(), public.accept_company_invitation(uuid), public.cancel_company_invitation(uuid), public.manage_company_member(uuid,public.company_role,text,boolean) TO authenticated, service_role;