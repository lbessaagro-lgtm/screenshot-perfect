DROP POLICY "Producer reads own stock movements" ON public.stock_movements;
CREATE POLICY "Producer reads own stock movements" ON public.stock_movements
  FOR SELECT TO authenticated USING (owner_id = (select auth.uid()));