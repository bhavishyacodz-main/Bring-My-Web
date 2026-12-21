CREATE OR REPLACE FUNCTION public.get_public_site_snapshot(p_site_id uuid)
RETURNS TABLE (
  site_id uuid, slug text, name text, publication_version bigint,
  template_id text, template_version text, content_schema_version integer,
  snapshot jsonb, asset_ids uuid[]
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.id, s.slug, s.name, p.publication_version,
    p.template_id, p.template_version, p.content_schema_version,
    p.snapshot, p.asset_ids
  FROM public.sites s
  JOIN public.site_publications p
    ON p.site_id = s.id AND p.publication_version = s.published_version
  WHERE s.id = p_site_id AND s.published_version IS NOT NULL
    AND public.is_site_publication_entitled(s.id)
    AND NOT public.is_site_deletion_pending(s.id)
    AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_site_snapshot(uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_snapshot(uuid) TO anon, authenticated;
