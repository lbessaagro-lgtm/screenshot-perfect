DROP POLICY "Management reads portfolio and RTV reads own clients" ON public.company_clients;
CREATE POLICY "Management reads portfolio and RTV reads own clients" ON public.company_clients
FOR SELECT TO authenticated USING (
  company_id IN (SELECT public.user_company_ids())
  AND (public.can_manage_company_clients(company_id) OR assigned_rtv_id = (select auth.uid()))
);