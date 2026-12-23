-- Keep paused template versions out of the public sitemap.
CREATE OR REPLACE FUNCTION public.get_public_site_sitemap()
RETURNS TABLE(site_id uuid, public_slug text, last_modified timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT s.id, s.public_slug, COALESCE(p.created_at, s.updated_at)
  FROM public.sites s
  JOIN public.site_publications p
    ON p.site_id = s.id
   AND p.publication_version = s.published_version
   AND p.action = 'publish'
  WHERE s.published_version IS NOT NULL
    AND public.is_site_publication_entitled(s.id)
    AND NOT public.is_site_deletion_pending(s.id)
    AND public.is_site_template_publicly_available(s.id)
  ORDER BY COALESCE(p.created_at, s.updated_at) DESC;
$function$;
DO $verify$
BEGIN
  IF pg_catalog.pg_get_functiondef('public.get_public_site_sitemap()'::regprocedure)
       NOT LIKE '%is_site_template_publicly_available%' THEN
    RAISE EXCEPTION 'Paused-template sitemap guard was not installed';
  END IF;
END;
$verify$;
