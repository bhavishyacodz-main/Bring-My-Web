-- Harden customer media metadata creation and remove broad service-role
-- table access from customer-owned site data.
-- This migration is staged in Git only; it is not applied to hosted Supabase.

REVOKE ALL ON TABLE public.sites FROM service_role;
REVOKE ALL ON TABLE public.site_assets FROM service_role;
REVOKE ALL ON TABLE public.site_publications FROM service_role;
REVOKE ALL ON TABLE public.site_deletion_requests FROM service_role;
REVOKE ALL ON TABLE public.site_template_registry FROM service_role;
REVOKE ALL ON TABLE public.site_template_schema_registry FROM service_role;
REVOKE ALL ON TABLE public.profiles FROM service_role;
REVOKE ALL ON TABLE public.site_enquiries FROM service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA rental FROM service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA rental FROM service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA rental REVOKE ALL ON TABLES FROM service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA rental REVOKE ALL ON SEQUENCES FROM service_role;

-- Browser sessions may read their own asset metadata but cannot manufacture
-- arbitrary metadata rows. The reservation RPC below validates ownership,
-- path, MIME type, byte size and deletion state in one database transaction.
REVOKE INSERT ON public.site_assets FROM authenticated;
DROP POLICY IF EXISTS site_assets_insert_own ON public.site_assets;
GRANT SELECT ON public.site_assets TO authenticated;

CREATE OR REPLACE FUNCTION public.create_site_asset_metadata(
  p_asset_id uuid,
  p_site_id uuid,
  p_object_path text,
  p_mime_type text,
  p_byte_size bigint,
  p_alt_text text
)
RETURNS TABLE (
  id uuid,
  site_id uuid,
  bucket_id text,
  object_path text,
  mime_type text,
  byte_size bigint,
  alt_text text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_extension text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_asset_id IS NULL OR p_site_id IS NULL
     OR p_byte_size IS NULL OR p_byte_size < 1 OR p_byte_size > 3145728
     OR p_alt_text IS NULL OR pg_catalog.char_length(p_alt_text) > 500
     OR p_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif') THEN
    RAISE EXCEPTION 'Invalid image metadata' USING ERRCODE = '22023';
  END IF;

  v_extension := CASE p_mime_type
    WHEN 'image/jpeg' THEN 'jpg'
    WHEN 'image/png' THEN 'png'
    WHEN 'image/webp' THEN 'webp'
    WHEN 'image/avif' THEN 'avif'
  END;
  IF p_object_path IS DISTINCT FROM
     p_site_id::text || '/' || p_asset_id::text || '/image.' || v_extension THEN
    RAISE EXCEPTION 'Invalid image object path' USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  INSERT INTO public.site_assets (
    id, site_id, owner_id, bucket_id, object_path, mime_type, byte_size, alt_text
  ) VALUES (
    p_asset_id, p_site_id, v_user_id, 'site-media', p_object_path, p_mime_type, p_byte_size, p_alt_text
  )
  RETURNING site_assets.id, site_assets.site_id, site_assets.bucket_id,
    site_assets.object_path, site_assets.mime_type, site_assets.byte_size,
    site_assets.alt_text, site_assets.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_site_asset_metadata(uuid, uuid, text, text, bigint, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_site_asset_metadata(uuid, uuid, text, text, bigint, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.site_media_references_available(
  p_site_id uuid,
  p_asset_ids uuid[]
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user_id IS NULL OR p_site_id IS NULL OR p_asset_ids IS NULL
     OR pg_catalog.cardinality(p_asset_ids) > 50000
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_asset_ids) AS refs(id) WHERE refs.id IS NULL) THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = p_site_id AND s.user_id = v_user_id
  ) THEN
    RETURN false;
  END IF;

  SELECT pg_catalog.count(DISTINCT refs.id) INTO v_count
  FROM pg_catalog.unnest(p_asset_ids) AS refs(id);
  IF v_count <> pg_catalog.cardinality(p_asset_ids) THEN
    RETURN false;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(p_asset_ids) AS refs(id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.site_assets a
      JOIN storage.objects o
        ON o.bucket_id = a.bucket_id AND o.name = a.object_path
      WHERE a.id = refs.id
        AND a.site_id = p_site_id
        AND a.owner_id = v_user_id
        AND a.bucket_id = 'site-media'
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.site_media_references_available(uuid, uuid[])
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.site_media_references_available(uuid, uuid[])
  TO authenticated;
