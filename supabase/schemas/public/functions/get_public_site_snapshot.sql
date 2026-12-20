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
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sites s
    JOIN public.site_publications p
      ON p.site_id = s.id AND p.publication_version = s.published_version
    JOIN public.site_assets a ON a.site_id = s.id AND a.id = p_asset_id
    WHERE s.id = p_site_id AND s.published_version IS NOT NULL
      AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
  );
$$;

CREATE OR REPLACE FUNCTION public.get_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS TABLE (object_path text, mime_type text, alt_text text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT a.object_path, a.mime_type, a.alt_text
  FROM public.site_assets a
  WHERE a.site_id = p_site_id AND a.id = p_asset_id
    AND public.is_public_site_asset(p_site_id, p_asset_id)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_site_snapshot(uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_snapshot(uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_site_asset(uuid, uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_public_site_asset(uuid, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_asset(uuid, uuid) TO anon, authenticated;


CREATE OR REPLACE FUNCTION public.is_public_site_media_object(p_bucket_id text, p_object_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.site_assets a
    WHERE a.bucket_id = p_bucket_id AND a.object_path = p_object_path
      AND public.is_public_site_asset(a.site_id, a.id)
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_site_media_object(text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_site_media_object(text, text) TO anon;

CREATE POLICY site_media_select_published ON storage.objects FOR SELECT TO anon
  USING (
    bucket_id = 'site-media'
    AND public.is_public_site_media_object(bucket_id, name)
  );
