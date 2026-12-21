-- Complete the two-phase media deletion contract used by the application.
-- A prepared asset is hidden from reads, cannot be saved or published, and is
-- the only private site-media object an authenticated owner may remove.
-- This migration is staged in Git only; it is not applied to hosted Supabase.

ALTER TABLE public.site_assets
  ADD COLUMN IF NOT EXISTS deletion_token uuid;

CREATE OR REPLACE FUNCTION public.jsonb_referenced_asset_ids(p_document jsonb)
RETURNS TABLE (asset_id text)
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $
  WITH RECURSIVE nodes(value, depth) AS (
    SELECT p_document, 0
    UNION ALL
    SELECT child.value, parent.depth + 1
    FROM nodes parent
    CROSS JOIN LATERAL (
      SELECT item.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(parent.value) = 'array'
          THEN parent.value ELSE '[]'::jsonb END
      ) item(value)
      UNION ALL
      SELECT item.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(parent.value) = 'object'
          THEN parent.value ELSE '{}'::jsonb END
      ) item(key, value)
    ) child
    WHERE parent.depth < 64
  )
  SELECT property.value #>> '{}'
  FROM nodes node
  CROSS JOIN LATERAL pg_catalog.jsonb_each(
    CASE WHEN pg_catalog.jsonb_typeof(node.value) = 'object'
      THEN node.value ELSE '{}'::jsonb END
  ) property(key, value)
  WHERE property.key ~* 'assetid
  p_site_id uuid,
  p_asset_id uuid
)
RETURNS TABLE (deletion_token uuid, bucket_id text, object_path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_asset public.site_assets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending' USING ERRCODE = '55000';
  END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.id = p_asset_id AND a.site_id = p_site_id AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (
    SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
  ) OR EXISTS (
    SELECT 1 FROM public.site_publications p
    WHERE p.site_id = p_site_id AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
  ) THEN
    RAISE EXCEPTION 'Asset is retained by a draft or publication'
      USING ERRCODE = '23514';
  END IF;

  IF v_asset.deletion_token IS NULL THEN
    UPDATE public.site_assets a
    SET deletion_token = pg_catalog.gen_random_uuid()
    WHERE a.id = v_asset.id
    RETURNING a.* INTO v_asset;
  END IF;

  RETURN QUERY SELECT v_asset.deletion_token, v_asset.bucket_id, v_asset.object_path;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_site_asset_deletion(
  p_site_id uuid,
  p_asset_id uuid,
  p_deletion_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_asset public.site_assets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_deletion_token IS NULL THEN RETURN false; END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.id = p_asset_id AND a.site_id = p_site_id AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN true; END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
  ) OR EXISTS (
    SELECT 1 FROM public.site_publications p
    WHERE p.site_id = p_site_id AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
  ) THEN
    RAISE EXCEPTION 'Asset became referenced and cannot be finalized'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = v_asset.bucket_id AND o.name = v_asset.object_path
  ) THEN
    RAISE EXCEPTION 'Storage object still exists; metadata cannot be finalized'
      USING ERRCODE = '23514';
  END IF;

  DELETE FROM public.site_assets a WHERE a.id = v_asset.id;
  RETURN FOUND;
END;
$$;

CREATE INDEX IF NOT EXISTS site_assets_pending_deletion_idx
  ON public.site_assets (site_id, created_at) WHERE deletion_token IS NOT NULL;

CREATE OR REPLACE FUNCTION public.list_site_asset_deletion_reservations(p_site_id uuid)
RETURNS TABLE (asset_id uuid, deletion_token uuid, bucket_id text, object_path text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR public.is_site_deletion_pending(p_site_id) THEN
    RETURN;
  END IF;

  WITH candidates AS (
    SELECT a.id
    FROM public.site_assets a
    WHERE a.site_id = p_site_id AND a.owner_id = v_user_id
      AND NOT EXISTS (
        SELECT 1 FROM storage.objects o
        WHERE o.bucket_id = a.bucket_id AND o.name = a.object_path
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
        WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = a.id::text
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.site_publications p
        WHERE p.site_id = p_site_id AND p.asset_ids @> ARRAY[a.id]::uuid[]
      )
    ORDER BY a.created_at ASC
    LIMIT 20
    FOR UPDATE
  )
  UPDATE public.site_assets a
  SET deletion_token = COALESCE(a.deletion_token, pg_catalog.gen_random_uuid())
  FROM candidates c
  WHERE a.id = c.id;

  RETURN QUERY
  SELECT a.id, a.deletion_token, a.bucket_id, a.object_path
  FROM public.site_assets a
  WHERE a.site_id = p_site_id AND a.owner_id = v_user_id
    AND a.deletion_token IS NOT NULL
  ORDER BY a.created_at ASC
  LIMIT 20;
END;
$$;
REVOKE ALL ON FUNCTION public.list_site_asset_deletion_reservations(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.list_site_asset_deletion_reservations(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.can_delete_site_media_object(
  p_bucket_id text,
  p_object_path text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site_id uuid;
  v_site public.sites%ROWTYPE;
  v_asset public.site_assets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR p_bucket_id <> 'site-media' THEN RETURN false; END IF;

  SELECT a.site_id INTO v_site_id
  FROM public.site_assets a
  WHERE a.bucket_id = p_bucket_id AND a.object_path = p_object_path
    AND a.owner_id = v_user_id;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = v_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR public.is_site_deletion_pending(v_site_id) THEN RETURN false; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.site_id = v_site_id AND a.bucket_id = p_bucket_id
    AND a.object_path = p_object_path AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR v_asset.deletion_token IS NULL THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
  ) OR EXISTS (
    SELECT 1 FROM public.site_publications p
    WHERE p.site_id = v_site_id AND p.asset_ids @> ARRAY[v_asset.id]::uuid[]
  ) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_site_asset_deletion(uuid, uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.finalize_site_asset_deletion(uuid, uuid, uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.can_delete_site_media_object(text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.prepare_site_asset_deletion(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_site_asset_deletion(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_delete_site_media_object(text, text) TO authenticated;

DROP POLICY IF EXISTS site_media_delete_restrict_clients ON storage.objects;
DROP POLICY IF EXISTS site_media_delete_own ON storage.objects;
CREATE POLICY site_media_delete_own ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'site-media'
  AND public.can_delete_site_media_object(bucket_id, name)
);

DROP POLICY IF EXISTS site_assets_select_own ON public.site_assets;
CREATE POLICY site_assets_select_own ON public.site_assets FOR SELECT TO authenticated
  USING (
    deletion_token IS NULL
    AND owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON FUNCTION public.delete_site_asset_metadata(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reject_publication_with_deleting_media()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(NEW.asset_ids) refs(asset_id)
    JOIN public.site_assets a
      ON a.id = refs.asset_id AND a.site_id = NEW.site_id
    WHERE a.deletion_token IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Publication references media that is being deleted'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_publication_with_deleting_media()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_publications_reject_deleting_media
  BEFORE INSERT ON public.site_publications
  FOR EACH ROW EXECUTE FUNCTION public.reject_publication_with_deleting_media();

    AND pg_catalog.jsonb_typeof(property.value) = 'string';
$;
REVOKE ALL ON FUNCTION public.jsonb_referenced_asset_ids(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prepare_site_asset_deletion(
  p_site_id uuid,
  p_asset_id uuid
)
RETURNS TABLE (deletion_token uuid, bucket_id text, object_path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_asset public.site_assets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending' USING ERRCODE = '55000';
  END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.id = p_asset_id AND a.site_id = p_site_id AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (
    SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
  ) OR EXISTS (
    SELECT 1 FROM public.site_publications p
    WHERE p.site_id = p_site_id AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
  ) THEN
    RAISE EXCEPTION 'Asset is retained by a draft or publication'
      USING ERRCODE = '23514';
  END IF;

  IF v_asset.deletion_token IS NULL THEN
    UPDATE public.site_assets a
    SET deletion_token = pg_catalog.gen_random_uuid()
    WHERE a.id = v_asset.id
    RETURNING a.* INTO v_asset;
  END IF;

  RETURN QUERY SELECT v_asset.deletion_token, v_asset.bucket_id, v_asset.object_path;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_site_asset_deletion(
  p_site_id uuid,
  p_asset_id uuid,
  p_deletion_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_asset public.site_assets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_deletion_token IS NULL THEN RETURN false; END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.id = p_asset_id AND a.site_id = p_site_id AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN true; END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
  ) OR EXISTS (
    SELECT 1 FROM public.site_publications p
    WHERE p.site_id = p_site_id AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
  ) THEN
    RAISE EXCEPTION 'Asset became referenced and cannot be finalized'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = v_asset.bucket_id AND o.name = v_asset.object_path
  ) THEN
    RAISE EXCEPTION 'Storage object still exists; metadata cannot be finalized'
      USING ERRCODE = '23514';
  END IF;

  DELETE FROM public.site_assets a WHERE a.id = v_asset.id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_delete_site_media_object(
  p_bucket_id text,
  p_object_path text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site_id uuid;
  v_site public.sites%ROWTYPE;
  v_asset public.site_assets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR p_bucket_id <> 'site-media' THEN RETURN false; END IF;

  SELECT a.site_id INTO v_site_id
  FROM public.site_assets a
  WHERE a.bucket_id = p_bucket_id AND a.object_path = p_object_path
    AND a.owner_id = v_user_id;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = v_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR public.is_site_deletion_pending(v_site_id) THEN RETURN false; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.site_id = v_site_id AND a.bucket_id = p_bucket_id
    AND a.object_path = p_object_path AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR v_asset.deletion_token IS NULL THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM public.jsonb_referenced_asset_ids(v_site.draft_content) ref
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
  ) OR EXISTS (
    SELECT 1 FROM public.site_publications p
    WHERE p.site_id = v_site_id AND p.asset_ids @> ARRAY[v_asset.id]::uuid[]
  ) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_site_asset_deletion(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_site_asset_deletion(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_delete_site_media_object(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepare_site_asset_deletion(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_site_asset_deletion(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_delete_site_media_object(text, text) TO authenticated;

DROP POLICY IF EXISTS site_media_delete_restrict_clients ON storage.objects;
DROP POLICY IF EXISTS site_media_delete_own ON storage.objects;
CREATE POLICY site_media_delete_own ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'site-media'
  AND public.can_delete_site_media_object(bucket_id, name)
);

DROP POLICY IF EXISTS site_assets_select_own ON public.site_assets;
CREATE POLICY site_assets_select_own ON public.site_assets FOR SELECT TO authenticated
  USING (
    deletion_token IS NULL
    AND owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.reject_publication_with_deleting_media()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(NEW.asset_ids) refs(asset_id)
    JOIN public.site_assets a
      ON a.id = refs.asset_id AND a.site_id = NEW.site_id
    WHERE a.deletion_token IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Publication references media that is being deleted'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_publication_with_deleting_media()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_publications_reject_deleting_media
  BEFORE INSERT ON public.site_publications
  FOR EACH ROW EXECUTE FUNCTION public.reject_publication_with_deleting_media();
