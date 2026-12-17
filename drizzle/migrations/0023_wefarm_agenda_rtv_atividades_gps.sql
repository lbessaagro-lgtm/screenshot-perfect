-- Agenda do RTV no modelo do Relatório Semanal de Atividade (PDCA):
-- tipo da atividade, atividade interna sem cliente, início (check-in) e encerramento (check-out) com uma posição de GPS cada.
-- O GPS é gravado só nesses dois toques do RTV; nada rastreia o dia do empregado.

ALTER TABLE public.field_visits
  ADD COLUMN activity_type text NOT NULL DEFAULT 'visita' CHECK (activity_type IN ('visita','reclamacao','outras')),
  ADD COLUMN title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 120),
  ADD COLUMN checkin_at timestamptz,
  ADD COLUMN checkin_lat double precision CHECK (checkin_lat BETWEEN -90 AND 90),
  ADD COLUMN checkin_lng double precision CHECK (checkin_lng BETWEEN -180 AND 180),
  ADD COLUMN checkin_accuracy real CHECK (checkin_accuracy >= 0),
  ADD COLUMN checkout_at timestamptz,
  ADD COLUMN checkout_lat double precision CHECK (checkout_lat BETWEEN -90 AND 90),
  ADD COLUMN checkout_lng double precision CHECK (checkout_lng BETWEEN -180 AND 180),
  ADD COLUMN checkout_accuracy real CHECK (checkout_accuracy >= 0);

-- Atividade interna (reunião, treinamento, escritório) não tem produtor.
ALTER TABLE public.field_visits ALTER COLUMN producer_id DROP NOT NULL;
ALTER TABLE public.field_visits ADD CONSTRAINT field_visits_client_or_internal
  CHECK (producer_id IS NOT NULL OR (activity_type = 'outras' AND char_length(btrim(title)) > 0));

COMMENT ON COLUMN public.field_visits.checkin_at IS 'Primeiro toque em Iniciar; gravado uma vez.';
COMMENT ON COLUMN public.field_visits.checkout_at IS 'Momento em que o RTV salvou a atividade como realizada.';

CREATE FUNCTION public.schedule_field_activity(
  p_company_id uuid, p_activity_type text, p_client_id uuid, p_title text,
  p_scheduled_for timestamptz, p_purpose text DEFAULT '', p_rtv_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_manage boolean; v_rtv uuid; v_rtv_name text; v_title text := btrim(coalesce(p_title, ''));
BEGIN
  IF p_activity_type IS NULL OR p_activity_type NOT IN ('visita','reclamacao','outras') THEN
    RAISE EXCEPTION 'Escolha o tipo da atividade.';
  END IF;
  IF char_length(v_title) > 120 THEN RAISE EXCEPTION 'O título deve ter até 120 caracteres.'; END IF;
  IF p_client_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.company_clients WHERE id = p_client_id AND company_id = p_company_id) THEN
      RAISE EXCEPTION 'Cliente não encontrado.';
    END IF;
    -- Mesmas regras de carteira, data e responsável da visita comum.
    v_id := public.schedule_field_visit(p_client_id, p_scheduled_for, p_purpose, p_rtv_id);
    UPDATE public.field_visits SET activity_type = p_activity_type, title = v_title WHERE id = v_id;
    RETURN v_id;
  END IF;
  IF p_activity_type <> 'outras' OR v_title = '' THEN
    RAISE EXCEPTION 'Sem cliente, só atividades do tipo Outras, com título.';
  END IF;
  IF auth.uid() IS NULL OR p_company_id NOT IN (SELECT public.user_company_ids()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta empresa.';
  END IF;
  IF p_scheduled_for IS NULL OR p_scheduled_for < now() - interval '365 days' OR p_scheduled_for > now() + interval '365 days' THEN
    RAISE EXCEPTION 'Informe uma data dentro de um ano.';
  END IF;
  IF char_length(coalesce(p_purpose, '')) > 300 THEN
    RAISE EXCEPTION 'O objetivo deve ter até 300 caracteres.';
  END IF;
  v_manage := public.can_manage_company_visits(p_company_id);
  v_rtv := CASE WHEN v_manage THEN coalesce(p_rtv_id, auth.uid()) ELSE auth.uid() END;
  v_rtv_name := public.visit_rtv_name(p_company_id, v_rtv);
  IF v_rtv_name IS NULL THEN
    RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.';
  END IF;
  INSERT INTO public.field_visits(company_id, client_id, producer_id, producer_name, rtv_id, rtv_name,
    scheduled_for, purpose, created_by, activity_type, title)
  VALUES (p_company_id, NULL, NULL, v_title, v_rtv, v_rtv_name, p_scheduled_for,
    btrim(coalesce(p_purpose, '')), auth.uid(), 'outras', v_title)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Check-in: o primeiro toque em Iniciar vale; os seguintes não mudam nada.
CREATE FUNCTION public.start_field_visit(p_visit_id uuid, p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL, p_accuracy real DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype;
BEGIN
  SELECT * INTO v_visit FROM public.field_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visita não encontrada.'; END IF;
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids()) OR v_visit.rtv_id <> auth.uid() THEN
    RAISE EXCEPTION 'Somente o responsável inicia a visita.';
  END IF;
  IF v_visit.status <> 'agendada' THEN RAISE EXCEPTION 'Esta visita já foi encerrada.'; END IF;
  IF v_visit.checkin_at IS NOT NULL THEN RETURN v_visit.checkin_at; END IF;
  IF (p_lat IS NULL) <> (p_lng IS NULL) THEN RAISE EXCEPTION 'Posição incompleta.'; END IF;
  UPDATE public.field_visits SET checkin_at = now(), checkin_lat = p_lat, checkin_lng = p_lng,
    checkin_accuracy = p_accuracy, updated_at = now()
  WHERE id = p_visit_id;
  RETURN now();
END $$;

-- Check-out: posição ao salvar como realizada. Chamado antes de save_field_visit_report(..., true).
CREATE FUNCTION public.finish_field_visit_position(p_visit_id uuid, p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL, p_accuracy real DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_visit public.field_visits%rowtype;
BEGIN
  SELECT * INTO v_visit FROM public.field_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visita não encontrada.'; END IF;
  IF auth.uid() IS NULL OR v_visit.company_id NOT IN (SELECT public.user_company_ids()) OR v_visit.rtv_id <> auth.uid() THEN
    RAISE EXCEPTION 'Somente o responsável encerra a visita.';
  END IF;
  IF v_visit.status <> 'agendada' THEN RAISE EXCEPTION 'Esta visita já foi encerrada.'; END IF;
  IF (p_lat IS NULL) <> (p_lng IS NULL) THEN RAISE EXCEPTION 'Posição incompleta.'; END IF;
  UPDATE public.field_visits SET checkout_at = now(), checkout_lat = p_lat, checkout_lng = p_lng,
    checkout_accuracy = p_accuracy,
    -- Quem encerra sem ter tocado em Iniciar fica com o início no mesmo momento.
    checkin_at = coalesce(checkin_at, now()), updated_at = now()
  WHERE id = p_visit_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.schedule_field_activity(uuid,text,uuid,text,timestamptz,text,uuid),
  public.start_field_visit(uuid,double precision,double precision,real),
  public.finish_field_visit_position(uuid,double precision,double precision,real) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.schedule_field_activity(uuid,text,uuid,text,timestamptz,text,uuid),
  public.start_field_visit(uuid,double precision,double precision,real),
  public.finish_field_visit_position(uuid,double precision,double precision,real) TO authenticated, service_role;