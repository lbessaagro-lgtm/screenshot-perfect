-- Painel do gerente de RTVs: vendas, metas e potencial por município.
-- Vendas e metas são dados comerciais da empresa: ficam isoladas por empresa,
-- a gestão (permissão 'visitas', a mesma da agenda da equipe) lê tudo, o RTV lê só o que é dele.
-- Escrita só pelas funções abaixo; as tabelas não têm política de insert/update.

CREATE TABLE public.sales_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rtv_user_id uuid NOT NULL,
  client_id uuid REFERENCES public.company_clients(id) ON DELETE SET NULL,
  client_name text NOT NULL CHECK (char_length(btrim(client_name)) BETWEEN 1 AND 160),
  city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 1 AND 120),
  state text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
  product_name text NOT NULL CHECK (char_length(btrim(product_name)) BETWEEN 1 AND 160),
  product_line text NOT NULL DEFAULT '' CHECK (char_length(product_line) <= 80),
  liters numeric(14,3) NOT NULL CHECK (liters >= 0),
  value numeric(14,2) NOT NULL CHECK (value >= 0),
  sold_on date NOT NULL,
  -- Número do pedido ou da nota no sistema da empresa: reimportar a mesma planilha não duplica.
  external_ref text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_records_company_date_idx ON public.sales_records (company_id, sold_on);
CREATE UNIQUE INDEX sales_records_external_ref_idx ON public.sales_records (company_id, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE TABLE public.sales_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rtv_user_id uuid NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end >= period_start),
  value numeric(14,2) NOT NULL CHECK (value > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, rtv_user_id, period_start, period_end)
);

-- Potencial de cada município: área da cultura (ha) × R$/ha de referência que a gestão escolhe.
CREATE TABLE public.sales_city_potential (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  city text NOT NULL,
  state text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
  area_ha numeric(12,2) NOT NULL CHECK (area_ha >= 0),
  value_per_ha numeric(10,2) NOT NULL CHECK (value_per_ha >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, city, state)
);

ALTER TABLE public.sales_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_city_potential ENABLE ROW LEVEL SECURITY;

CREATE POLICY sales_records_read ON public.sales_records FOR SELECT TO authenticated
  USING (public.can_manage_company_visits(company_id) OR rtv_user_id = auth.uid());
CREATE POLICY sales_targets_read ON public.sales_targets FOR SELECT TO authenticated
  USING (public.can_manage_company_visits(company_id) OR rtv_user_id = auth.uid());
CREATE POLICY sales_city_potential_read ON public.sales_city_potential FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.user_company_ids()));

-- Meta de um RTV num período (cria ou troca).
CREATE FUNCTION public.set_sales_target(
  p_company uuid, p_rtv uuid, p_start date, p_end date, p_value numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_company_visits(p_company) THEN
    RAISE EXCEPTION 'Só a gestão define metas.';
  END IF;
  IF public.visit_rtv_name(p_company, p_rtv) IS NULL THEN
    RAISE EXCEPTION 'Escolha um integrante comercial com vínculo ativo nesta empresa.';
  END IF;
  INSERT INTO public.sales_targets (company_id, rtv_user_id, period_start, period_end, value)
  VALUES (p_company, p_rtv, p_start, p_end, p_value)
  ON CONFLICT (company_id, rtv_user_id, period_start, period_end)
  DO UPDATE SET value = excluded.value, updated_at = now();
END $$;

-- Potencial de um município (cria ou troca).
CREATE FUNCTION public.set_sales_city_potential(
  p_company uuid, p_city text, p_state text, p_area_ha numeric, p_value_per_ha numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_company_visits(p_company) THEN
    RAISE EXCEPTION 'Só a gestão define o potencial.';
  END IF;
  INSERT INTO public.sales_city_potential (company_id, city, state, area_ha, value_per_ha)
  VALUES (p_company, btrim(p_city), upper(btrim(p_state)), p_area_ha, p_value_per_ha)
  ON CONFLICT (company_id, city, state)
  DO UPDATE SET area_ha = excluded.area_ha, value_per_ha = excluded.value_per_ha, updated_at = now();
END $$;

-- Importação de vendas (planilha do sistema da empresa). Cada linha:
-- {rtv_user_id, client_name, city, state, product_name, product_line, liters, value, sold_on, external_ref}
-- Linhas com external_ref já importado são ignoradas. Devolve quantas entraram.
CREATE FUNCTION public.import_sales_records(p_company uuid, p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count integer;
BEGIN
  IF NOT public.can_manage_company_visits(p_company) THEN
    RAISE EXCEPTION 'Só a gestão importa vendas.';
  END IF;
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 5000 THEN
    RAISE EXCEPTION 'Envie até 5.000 linhas por vez.';
  END IF;
  INSERT INTO public.sales_records (company_id, rtv_user_id, client_name, city, state,
    product_name, product_line, liters, value, sold_on, external_ref)
  SELECT p_company, (r->>'rtv_user_id')::uuid, btrim(r->>'client_name'), btrim(r->>'city'),
    upper(btrim(r->>'state')), btrim(r->>'product_name'), coalesce(r->>'product_line', ''),
    (r->>'liters')::numeric, (r->>'value')::numeric, (r->>'sold_on')::date, nullif(btrim(r->>'external_ref'), '')
  FROM jsonb_array_elements(p_rows) r
  WHERE public.visit_rtv_name(p_company, (r->>'rtv_user_id')::uuid) IS NOT NULL
  ON CONFLICT (company_id, external_ref) WHERE external_ref IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- Tudo o que o painel precisa numa leitura. A gestão vê a equipe; o RTV, só a própria linha.
CREATE FUNCTION public.sales_panel_data(p_company uuid, p_start date, p_end date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_manage boolean;
BEGIN
  IF auth.uid() IS NULL OR p_company NOT IN (SELECT public.user_company_ids()) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta empresa.';
  END IF;
  v_manage := public.can_manage_company_visits(p_company);
  RETURN jsonb_build_object(
    'rtvs', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.user_id,
        'name', coalesce(nullif(m.display_name, ''), m.title, 'RTV'),
        'region', coalesce((SELECT a.city FROM public.company_service_areas a
                   WHERE a.company_id = p_company AND a.rtv_user_id = m.user_id AND a.city IS NOT NULL
                   ORDER BY a.created_at LIMIT 1), ''),
        'cities', coalesce((SELECT jsonb_agg(a.city || '/' || a.state ORDER BY a.city)
                   FROM public.company_service_areas a
                   WHERE a.company_id = p_company AND a.rtv_user_id = m.user_id AND a.city IS NOT NULL), '[]'::jsonb),
        'clients', (SELECT count(*) FROM public.company_clients c
                   WHERE c.company_id = p_company AND c.assigned_rtv_id = m.user_id)
      ))
      FROM (SELECT DISTINCT ON (user_id) * FROM public.company_members
            WHERE company_id = p_company AND role = 'representante'
              AND starts_on <= current_date AND (ends_on IS NULL OR ends_on >= current_date)
              AND (v_manage OR user_id = auth.uid())) m
    ), '[]'::jsonb),
    'sales', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id, 'rtv_id', s.rtv_user_id, 'client', s.client_name, 'city', s.city,
        'state', s.state, 'product', s.product_name, 'line', s.product_line,
        'liters', s.liters, 'value', s.value, 'sold_on', s.sold_on))
      FROM public.sales_records s
      WHERE s.company_id = p_company AND s.sold_on BETWEEN p_start AND p_end
        AND (v_manage OR s.rtv_user_id = auth.uid())
    ), '[]'::jsonb),
    'targets', coalesce((
      SELECT jsonb_agg(jsonb_build_object('rtv_id', t.rtv_user_id, 'value', t.value))
      FROM public.sales_targets t
      WHERE t.company_id = p_company AND t.period_start = p_start AND t.period_end = p_end
        AND (v_manage OR t.rtv_user_id = auth.uid())
    ), '[]'::jsonb),
    'potential', coalesce((
      SELECT jsonb_agg(jsonb_build_object('city', p.city, 'state', p.state,
        'area_ha', p.area_ha, 'value_per_ha', p.value_per_ha))
      FROM public.sales_city_potential p WHERE p.company_id = p_company
    ), '[]'::jsonb)
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.set_sales_target(uuid, uuid, date, date, numeric) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_sales_city_potential(uuid, text, text, numeric, numeric) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.import_sales_records(uuid, jsonb) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.sales_panel_data(uuid, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_sales_target(uuid, uuid, date, date, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_sales_city_potential(uuid, text, text, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_sales_records(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sales_panel_data(uuid, date, date) TO authenticated;
