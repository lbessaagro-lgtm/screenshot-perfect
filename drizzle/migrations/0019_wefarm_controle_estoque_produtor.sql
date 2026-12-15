CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('entrada', 'saida')),
  product_name text NOT NULL CHECK (char_length(product_name) BETWEEN 1 AND 160),
  unit text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  occurred_on date NOT NULL DEFAULT current_date,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  property_name text,
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_owner_idx ON public.stock_movements (owner_id, occurred_on DESC);
CREATE INDEX stock_movements_property_idx ON public.stock_movements (property_id);

GRANT SELECT ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Producer reads own stock movements" ON public.stock_movements
  FOR SELECT TO authenticated USING (owner_id = auth.uid());

-- Balance of one product for one producer: received in orders + manual entries - exits.
CREATE OR REPLACE FUNCTION public.stock_balance(p_owner uuid, p_product text, p_unit text)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    COALESCE((
      SELECT sum(ri.quantity)
      FROM public.order_receipt_items ri
      JOIN public.order_items oi ON oi.id = ri.order_item_id
      JOIN public.orders o ON o.id = oi.order_id
      WHERE o.producer_id = p_owner AND oi.product_name = p_product AND oi.unit = p_unit
    ), 0)
    + COALESCE((
      SELECT sum(CASE WHEN m.kind = 'entrada' THEN m.quantity ELSE -m.quantity END)
      FROM public.stock_movements m
      WHERE m.owner_id = p_owner AND m.product_name = p_product AND m.unit = p_unit
    ), 0);
$$;
REVOKE ALL ON FUNCTION public.stock_balance(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_stock_movement(
  p_kind text,
  p_product_name text,
  p_unit text,
  p_quantity numeric,
  p_occurred_on date,
  p_property_id uuid,
  p_note text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_product text := btrim(COALESCE(p_product_name, ''));
  v_unit text := btrim(COALESCE(p_unit, ''));
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_property_name text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.'; END IF;
  IF NOT public.account_kind_is('produtor') THEN
    RAISE EXCEPTION 'Somente o produtor controla o estoque.';
  END IF;
  IF p_kind NOT IN ('entrada', 'saida') THEN RAISE EXCEPTION 'Tipo de movimentação inválido.'; END IF;
  IF char_length(v_product) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Informe o produto.'; END IF;
  IF char_length(v_unit) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Informe a unidade.'; END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 99999999 THEN
    RAISE EXCEPTION 'Informe uma quantidade maior que zero.';
  END IF;
  IF p_occurred_on IS NULL OR p_occurred_on > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 1 THEN
    RAISE EXCEPTION 'A data não pode ser futura.';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 300 THEN
    RAISE EXCEPTION 'A observação deve ter até 300 caracteres.';
  END IF;
  IF p_property_id IS NOT NULL THEN
    SELECT name INTO v_property_name FROM public.properties
      WHERE id = p_property_id AND owner_id = v_uid;
    IF v_property_name IS NULL THEN RAISE EXCEPTION 'Propriedade não encontrada.'; END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || chr(0) || v_product || chr(0) || v_unit, 0));
  IF p_kind = 'saida'
     AND round(p_quantity, 3) > public.stock_balance(v_uid, v_product, v_unit) THEN
    RAISE EXCEPTION 'A saída é maior que o saldo em estoque.';
  END IF;

  INSERT INTO public.stock_movements
    (owner_id, kind, product_name, unit, quantity, occurred_on, property_id, property_name, note)
  VALUES
    (v_uid, p_kind, v_product, v_unit, round(p_quantity, 3), p_occurred_on, p_property_id, v_property_name, v_note)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.register_stock_movement(text, text, text, numeric, date, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_stock_movement(text, text, text, numeric, date, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_stock_movement(p_movement_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.stock_movements;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.'; END IF;
  SELECT * INTO v_row FROM public.stock_movements WHERE id = p_movement_id AND owner_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimentação não encontrada.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || chr(0) || v_row.product_name || chr(0) || v_row.unit, 0));
  IF v_row.kind = 'entrada'
     AND public.stock_balance(v_uid, v_row.product_name, v_row.unit) - v_row.quantity < 0 THEN
    RAISE EXCEPTION 'Esta entrada já foi usada em saídas. Exclua as saídas antes.';
  END IF;
  DELETE FROM public.stock_movements WHERE id = p_movement_id AND owner_id = v_uid;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_stock_movement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_stock_movement(uuid) TO authenticated;