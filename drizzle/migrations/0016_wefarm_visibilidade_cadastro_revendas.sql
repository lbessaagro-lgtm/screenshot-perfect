DROP POLICY "Signed-in users see companies" ON public.companies;

CREATE POLICY "Signed-in users see companies"
ON public.companies
FOR SELECT
TO authenticated
USING (
  id IN (SELECT public.user_company_ids())
  OR EXISTS (
    SELECT 1
    FROM public.company_service_areas AS areas
    WHERE areas.company_id = companies.id
  )
  OR EXISTS (
    SELECT 1
    FROM public.quote_request_suppliers AS suppliers
    WHERE suppliers.company_id = companies.id
      AND suppliers.request_id IN (SELECT public.owned_request_ids())
  )
);