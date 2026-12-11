ALTER TABLE public.company_role_permissions DROP CONSTRAINT company_role_permissions_permission_check;
ALTER TABLE public.company_role_permissions
  ADD CONSTRAINT company_role_permissions_permission_check CHECK (permission IN ('catalogo','pedidos','regioes','cotacoes','clientes','visitas'));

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
        WHEN 'visitas' THEN p_role = 'gestor'
        ELSE false
      END)
  END
$$;

CREATE OR REPLACE FUNCTION public.set_company_role_permission(p_company_id uuid, p_role public.company_role, p_permission text, p_allowed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = p_company_id AND user_id = auth.uid() AND role = 'administrador' AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)) THEN
    RAISE EXCEPTION 'Somente administradores com vínculo ativo podem alterar as permissões.';
  END IF;
  IF p_role NOT IN ('gestor','representante','logistica') OR p_permission NOT IN ('catalogo','pedidos','regioes','cotacoes','clientes','visitas') OR p_allowed IS NULL THEN
    RAISE EXCEPTION 'Escolha um perfil e uma permissão válidos.';
  END IF;
  INSERT INTO public.company_role_permissions (company_id, role, permission, allowed)
  VALUES (p_company_id, p_role, p_permission, p_allowed)
  ON CONFLICT (company_id, role, permission) DO UPDATE SET allowed = excluded.allowed, updated_at = now();
END $$;

CREATE FUNCTION public.can_manage_company_visits(p_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.company_members
    WHERE company_id = p_company AND user_id = auth.uid()
      AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
      AND public.company_role_allows(company_id, role, 'visitas')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_company_visits(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_company_visits(uuid) TO authenticated, service_role;

CREATE TABLE public.company_visit_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 120),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX company_visit_checklist_label_idx ON public.company_visit_checklist_items (company_id, lower(btrim(label)));
CREATE INDEX company_visit_checklist_position_idx ON public.company_visit_checklist_items (company_id, position);
GRANT SELECT, INSERT, DELETE ON public.company_visit_checklist_items TO authenticated;
GRANT UPDATE (label, position) ON public.company_visit_checklist_items TO authenticated;
GRANT ALL ON public.company_visit_checklist_items TO service_role;
ALTER TABLE public.company_visit_checklist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read visit checklist" ON public.company_visit_checklist_items
  FOR SELECT TO authenticated USING (company_id IN (SELECT public.user_company_ids()));
CREATE POLICY "Visit managers add checklist items" ON public.company_visit_checklist_items
  FOR INSERT TO authenticated WITH CHECK (public.can_manage_company_visits(company_id));
CREATE POLICY "Visit managers change checklist items" ON public.company_visit_checklist_items
  FOR UPDATE TO authenticated USING (public.can_manage_company_visits(company_id)) WITH CHECK (public.can_manage_company_visits(company_id));
CREATE POLICY "Visit managers delete checklist items" ON public.company_visit_checklist_items
  FOR DELETE TO authenticated USING (public.can_manage_company_visits(company_id));

CREATE TABLE public.field_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.company_clients(id) ON DELETE SET NULL,
  producer_id uuid NOT NULL,
  producer_name text NOT NULL,
  city text,
  state text,
  rtv_id uuid NOT NULL,
  rtv_name text NOT NULL,
  scheduled_for timestamptz NOT NULL,
  purpose text NOT NULL DEFAULT '' CHECK (char_length(purpose) <= 300),
  status text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada','realizada','cancelada')),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  completed_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX field_visits_company_idx ON public.field_visits (company_id, scheduled_for DESC);
CREATE INDEX field_visits_rtv_idx ON public.field_visits (rtv_id, company_id);
CREATE INDEX field_visits_client_idx ON public.field_visits (client_id);
COMMENT ON TABLE public.field_visits IS 'Visitas de campo; produtor, região e RTV são gravados como estavam no agendamento.';
GRANT SELECT ON public.field_visits TO authenticated;
GRANT ALL ON public.field_visits TO service_role;
ALTER TABLE public.field_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Management reads all visits and RTV reads own" ON public.field_visits
  FOR SELECT TO authenticated USING (
    company_id IN (SELECT public.user_company_ids())
    AND (public.can_manage_company_visits(company_id) OR rtv_id = (select auth.uid()))
  );

CREATE TABLE public.field_visit_checklist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.field_visits(id) ON DELETE CASCADE,
  label text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  done boolean NOT NULL DEFAULT false
);
CREATE INDEX field_visit_checklist_visit_idx ON public.field_visit_checklist (visit_id, position);
GRANT SELECT ON public.field_visit_checklist TO authenticated;
GRANT ALL ON public.field_visit_checklist TO service_role;
ALTER TABLE public.field_visit_checklist ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Checklist follows visit access" ON public.field_visit_checklist
  FOR SELECT TO authenticated USING (visit_id IN (SELECT id FROM public.field_visits));

CREATE TABLE public.field_visit_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.field_visits(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 200),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX field_visit_photos_visit_idx ON public.field_visit_photos (visit_id, created_at);
GRANT SELECT ON public.field_visit_photos TO authenticated;
GRANT ALL ON public.field_visit_photos TO service_role;
ALTER TABLE public.field_visit_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Photos follow visit access" ON public.field_visit_photos
  FOR SELECT TO authenticated USING (visit_id IN (SELECT id FROM public.field_visits));

CREATE FUNCTION public.visit_rtv_name(p_company uuid, p_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(nullif(btrim(display_name), ''), nullif(btrim(coalesce(title, '')), ''), 'Integrante')
  FROM public.company_members
  WHERE company_id = p_company AND user_id = p_user
    AND role IN ('administrador','gestor','representante')
    AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
  ORDER BY created_at LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.visit_rtv_name(uuid, uuid) FROM public, anon, authenticated;

CREATE FUNCTION public.schedule_field_visit(p_client_id uuid, p_scheduled_for timestamptz, p_purpose text DEFAULT '', p_rtv_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_client public.company_clients%rowtype; v_manage boolean; v_rtv uuid; v_rtv_name text; v_id uuid;
  v_name text; v_city text; v_state text;
BEGIN
  SELECT * INTO v_client FROM public.company_clients WHERE id = p_client_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado.'; END IF;
  v_manage := public.can_manage_company_visits(v_client.company_id);
  IF auth.uid() IS NULL OR v_client.company_id NOT IN (SELECT public.user_company_ids())
    OR (NOT v_manage AND v_client.assigned_rtv_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Você só pode agendar visitas para clientes da sua carteira.';
  END IF;
  IF p_scheduled_for IS NULL OR p_scheduled_for < now() - interval '365 days' OR p_scheduled_for > now() + interval '365 days' THEN
    RAISE EXCEPTION 'Informe uma data de visita dentro de um ano.';
  END IF;
  IF char_length(coalesce(p_purpose, '')) > 300 THEN
    RAISE EXCEPTION 'O objetivo deve ter até 300 caracteres.';
  END IF;
  v_rtv := CASE WHEN v_manage THEN coalesce(p_rtv_id, v_client.assigned_rtv_id, auth.uid()) ELSE auth.uid() END;
  v_rtv_name := public.visit_rtv_name(v_client.company_id, v_rtv);
  IF v_rtv_name IS NULL THEN
    RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.';
  END IF;
  SELECT q.producer_name, q.city, q.state INTO v_name, v_city, v_state
  FROM public.quote_requests q
  WHERE q.producer_id = v_client.producer_id AND EXISTS(
    SELECT 1 FROM public.quote_request_suppliers s WHERE s.request_id = q.id AND s.company_id = v_client.company_id)
  ORDER BY q.created_at DESC LIMIT 1;
  INSERT INTO public.field_visits(company_id, client_id, producer_id, producer_name, city, state, rtv_id, rtv_name, scheduled_for, purpose, created_by)
  VALUES (v_client.company_id, v_client.id, v_client.producer_id, coalesce(nullif(btrim(v_name), ''), 'Produtor'), v_city, v_state,
    v_rtv, v_rtv_name, p_scheduled_for, btrim(coalesce(p_purpose, '')), auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.field_visit_checklist(visit_id, label, position)
  SELECT v_id, btrim(label), (row_number() OVER (ORDER BY position, created_at))::int
  FROM public.company_visit_checklist_items WHERE company_id = v_client.company_id;
  RETURN v_id;
END $$;

CREATE FUNCTION public.update_field_visit(p_visit_id uuid, p_scheduled_for timestamptz, p_purpose text DEFAULT '', p_rtv_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype; v_manage boolean; v_rtv uuid; v_rtv_name text;
BEGIN
  SELECT * INTO v_visit FROM public.field_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visita não encontrada.'; END IF;
  v_manage := public.can_manage_company_visits(v_visit.company_id);
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids())
    OR (NOT v_manage AND v_visit.rtv_id <> auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta visita.';
  END IF;
  IF v_visit.status <> 'agendada' THEN
    RAISE EXCEPTION 'Somente visitas agendadas podem ser alteradas.';
  END IF;
  IF p_scheduled_for IS NULL OR p_scheduled_for < now() - interval '365 days' OR p_scheduled_for > now() + interval '365 days' THEN
    RAISE EXCEPTION 'Informe uma data de visita dentro de um ano.';
  END IF;
  IF char_length(coalesce(p_purpose, '')) > 300 THEN
    RAISE EXCEPTION 'O objetivo deve ter até 300 caracteres.';
  END IF;
  v_rtv := v_visit.rtv_id; v_rtv_name := v_visit.rtv_name;
  IF v_manage AND p_rtv_id IS NOT NULL AND p_rtv_id <> v_visit.rtv_id THEN
    v_rtv := p_rtv_id;
    v_rtv_name := public.visit_rtv_name(v_visit.company_id, p_rtv_id);
    IF v_rtv_name IS NULL THEN
      RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.';
    END IF;
  END IF;
  UPDATE public.field_visits SET scheduled_for = p_scheduled_for, purpose = btrim(coalesce(p_purpose, '')),
    rtv_id = v_rtv, rtv_name = v_rtv_name, updated_at = now() WHERE id = p_visit_id;
END $$;

CREATE FUNCTION public.cancel_field_visit(p_visit_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype;
BEGIN
  SELECT * INTO v_visit FROM public.field_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visita não encontrada.'; END IF;
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids())
    OR (NOT public.can_manage_company_visits(v_visit.company_id) AND v_visit.rtv_id <> auth.uid()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta visita.';
  END IF;
  IF v_visit.status <> 'agendada' THEN
    RAISE EXCEPTION 'Somente visitas agendadas podem ser canceladas.';
  END IF;
  UPDATE public.field_visits SET status = 'cancelada', updated_at = now() WHERE id = p_visit_id;
END $$;

CREATE FUNCTION public.save_field_visit_report(p_visit_id uuid, p_notes text, p_checklist jsonb, p_complete boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype; v_item jsonb; v_rows int;
BEGIN
  SELECT * INTO v_visit FROM public.field_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visita não encontrada.'; END IF;
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids()) OR v_visit.rtv_id <> auth.uid() THEN
    RAISE EXCEPTION 'Somente o responsável pela visita preenche o relatório.';
  END IF;
  IF v_visit.status <> 'agendada' THEN
    RAISE EXCEPTION 'Esta visita já foi encerrada e não pode ser alterada.';
  END IF;
  IF char_length(coalesce(p_notes, '')) > 4000 THEN
    RAISE EXCEPTION 'As anotações devem ter até 4000 caracteres.';
  END IF;
  IF p_checklist IS NOT NULL AND jsonb_typeof(p_checklist) <> 'array' THEN
    RAISE EXCEPTION 'Checklist inválido.';
  END IF;
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_checklist, '[]'::jsonb)) LOOP
    UPDATE public.field_visit_checklist SET done = coalesce((v_item->>'done')::boolean, false)
    WHERE id = (v_item->>'id')::uuid AND visit_id = p_visit_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN RAISE EXCEPTION 'Item do checklist não pertence a esta visita.'; END IF;
  END LOOP;
  UPDATE public.field_visits SET notes = btrim(coalesce(p_notes, '')),
    status = CASE WHEN coalesce(p_complete, false) THEN 'realizada' ELSE status END,
    completed_at = CASE WHEN coalesce(p_complete, false) THEN now() ELSE completed_at END,
    updated_at = now()
  WHERE id = p_visit_id;
END $$;

CREATE FUNCTION public.can_read_visit_photo(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' AND EXISTS(
    SELECT 1 FROM public.field_visits v
    WHERE v.id::text = split_part(p_name, '/', 2) AND v.company_id::text = split_part(p_name, '/', 1)
      AND v.company_id IN (SELECT public.user_company_ids())
      AND (public.can_manage_company_visits(v.company_id) OR v.rtv_id = auth.uid())
  )
$$;
CREATE FUNCTION public.can_write_visit_photo(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' AND EXISTS(
    SELECT 1 FROM public.field_visits v
    WHERE v.id::text = split_part(p_name, '/', 2) AND v.company_id::text = split_part(p_name, '/', 1)
      AND v.company_id IN (SELECT public.user_company_ids())
      AND v.rtv_id = auth.uid() AND v.status = 'agendada'
  )
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_visit_photo(text), public.can_write_visit_photo(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_read_visit_photo(text), public.can_write_visit_photo(text) TO authenticated, service_role;

CREATE POLICY "Visit photos are read with the visit" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'visit-photos' AND public.can_read_visit_photo(name));
CREATE POLICY "Visit RTV uploads photos" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'visit-photos' AND public.can_write_visit_photo(name));
CREATE POLICY "Visit RTV removes photos" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'visit-photos' AND public.can_write_visit_photo(name));

CREATE FUNCTION public.add_field_visit_photo(p_visit_id uuid, p_path text, p_caption text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype; v_id uuid;
BEGIN
  SELECT * INTO v_visit FROM public.field_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visita não encontrada.'; END IF;
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids()) OR v_visit.rtv_id <> auth.uid() THEN
    RAISE EXCEPTION 'Somente o responsável pela visita envia fotos.';
  END IF;
  IF v_visit.status <> 'agendada' THEN
    RAISE EXCEPTION 'Esta visita já foi encerrada e não pode ser alterada.';
  END IF;
  IF p_path IS NULL OR p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    OR split_part(p_path, '/', 1) <> v_visit.company_id::text OR split_part(p_path, '/', 2) <> v_visit.id::text
    OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id = 'visit-photos' AND name = p_path) THEN
    RAISE EXCEPTION 'Foto inválida. Envie a imagem novamente.';
  END IF;
  IF (SELECT count(*) FROM public.field_visit_photos WHERE visit_id = p_visit_id) >= 12 THEN
    RAISE EXCEPTION 'Cada visita aceita até 12 fotos.';
  END IF;
  IF char_length(coalesce(p_caption, '')) > 200 THEN
    RAISE EXCEPTION 'A legenda deve ter até 200 caracteres.';
  END IF;
  INSERT INTO public.field_visit_photos(visit_id, storage_path, caption, created_by)
  VALUES (p_visit_id, p_path, btrim(coalesce(p_caption, '')), auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION public.remove_field_visit_photo(p_photo_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype; v_path text;
BEGIN
  SELECT v.* INTO v_visit FROM public.field_visits v
  JOIN public.field_visit_photos p ON p.visit_id = v.id WHERE p.id = p_photo_id FOR UPDATE OF v;
  IF NOT FOUND THEN RAISE EXCEPTION 'Foto não encontrada.'; END IF;
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids()) OR v_visit.rtv_id <> auth.uid() THEN
    RAISE EXCEPTION 'Somente o responsável pela visita remove fotos.';
  END IF;
  IF v_visit.status <> 'agendada' THEN
    RAISE EXCEPTION 'Esta visita já foi encerrada e não pode ser alterada.';
  END IF;
  DELETE FROM public.field_visit_photos WHERE id = p_photo_id RETURNING storage_path INTO v_path;
  RETURN v_path;
END $$;

REVOKE EXECUTE ON FUNCTION public.schedule_field_visit(uuid,timestamptz,text,uuid), public.update_field_visit(uuid,timestamptz,text,uuid), public.cancel_field_visit(uuid), public.save_field_visit_report(uuid,text,jsonb,boolean), public.add_field_visit_photo(uuid,text,text), public.remove_field_visit_photo(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.schedule_field_visit(uuid,timestamptz,text,uuid), public.update_field_visit(uuid,timestamptz,text,uuid), public.cancel_field_visit(uuid), public.save_field_visit_report(uuid,text,jsonb,boolean), public.add_field_visit_photo(uuid,text,text), public.remove_field_visit_photo(uuid) TO authenticated, service_role;