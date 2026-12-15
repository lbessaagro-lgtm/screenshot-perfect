CREATE OR REPLACE FUNCTION public.readable_company_supplier_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.id FROM quote_request_suppliers s
  WHERE EXISTS(
    SELECT 1 FROM company_members m
    WHERE m.company_id=s.company_id AND m.user_id=auth.uid()
      AND m.starts_on <= current_date AND (m.ends_on IS NULL OR m.ends_on >= current_date)
      AND (
        public.company_role_allows(m.company_id, m.role, 'cotacoes')
        OR public.company_role_allows(m.company_id, m.role, 'aprovacoes')
        OR (m.role='representante' AND s.assigned_rtv_id=auth.uid())
        OR (m.role IN ('administrador','gestor','logistica')
            AND EXISTS(SELECT 1 FROM orders o WHERE o.request_id=s.request_id AND o.company_id=s.company_id))
      )
  )
$function$;