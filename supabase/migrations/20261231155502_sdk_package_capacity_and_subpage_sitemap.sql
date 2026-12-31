-- 256 KiB compact package limit in application; allow bounded JSONB formatting overhead.
ALTER TABLE public.studio_designs DROP CONSTRAINT studio_designs_package_check;
ALTER TABLE public.studio_designs ADD CONSTRAINT studio_designs_package_check
 CHECK (jsonb_typeof(package)='object' AND octet_length(package::text)<=524288);

-- Return only validated page slug identifiers from already-public, entitled snapshots.
CREATE OR REPLACE FUNCTION public.get_public_site_sitemap_subpages()
RETURNS TABLE(site_id uuid, public_slug text, page_slug text, last_modified timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
 SELECT DISTINCT v.site_id, v.public_slug, x.value->>'slug', v.last_modified
 FROM public.get_public_site_sitemap() v
 JOIN public.sites s ON s.id=v.site_id
 JOIN public.site_publications p ON p.site_id=s.id AND p.publication_version=s.published_version
 CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
   CASE WHEN pg_catalog.jsonb_typeof(p.snapshot->'metadata'->'studio'->'pages')='array'
   THEN p.snapshot->'metadata'->'studio'->'pages' ELSE '[]'::jsonb END
 ) WITH ORDINALITY x(value, n)
 WHERE x.n<=5 AND x.value->>'slug' ~ '^[a-z][a-z0-9-]{0,39}$'
   AND x.value->>'slug'<>'home'
$$;
REVOKE ALL ON FUNCTION public.get_public_site_sitemap_subpages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_sitemap_subpages() TO anon, authenticated;
