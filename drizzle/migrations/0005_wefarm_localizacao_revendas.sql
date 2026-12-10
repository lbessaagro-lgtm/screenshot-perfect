ALTER TABLE public.companies ADD COLUMN latitude double precision, ADD COLUMN longitude double precision;
ALTER TABLE public.companies ADD CONSTRAINT companies_location_valid CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180));
COMMENT ON COLUMN public.companies.latitude IS 'Localização comercial da sede para distância em linha reta; não representa trajeto.';
COMMENT ON COLUMN public.companies.longitude IS 'Localização comercial da sede, opcional e informada pelo administrador.';