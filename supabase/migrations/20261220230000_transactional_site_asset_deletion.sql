-- Serialize saved-draft writes and media deletion, and require Storage API
-- removal before metadata can be finalized. Authenticated clients cannot issue
-- direct client DELETE statements against metadata or Storage objects.
ALTER TABLE public.site_assets
  ADD COLUMN IF NOT EXISTS deletion_token uuid;

DROP POLICY IF EXISTS site_assets_delete_own ON public.site_assets;
REVOKE DELETE ON public.site_assets FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS site_assets_select_own ON public.site_assets;
CREATE POLICY site_assets_select_own ON public.site_assets FOR SELECT TO authenticated
  USING (deletion_token IS NULL AND owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS site_assets_insert_own ON public.site_assets;
CREATE POLICY site_assets_insert_own ON public.site_assets FOR INSERT TO authenticated
  WITH CHECK (deletion_token IS NULL AND owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS site_media_select_own ON storage.objects;
CREATE POLICY site_media_select_own ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'site-media' AND EXISTS (
    SELECT 1 FROM public.site_assets a
    JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
    WHERE a.owner_id = (SELECT auth.uid()) AND a.deletion_token IS NULL
      AND a.bucket_id = storage.objects.bucket_id AND a.object_path = storage.objects.name
  )
);
DROP POLICY IF EXISTS site_media_delete_own ON storage.objects;
DROP POLICY IF EXISTS site_media_delete_restrict_clients ON storage.objects;
-- Storage owns storage.objects and manages its table grants. Use a restrictive
-- RLS policy instead: it blocks authenticated DELETE even if another
-- permissive policy is added later. The server-only service_role API bypasses it.
CREATE POLICY site_media_delete_restrict_clients ON storage.objects
  AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id <> 'site-media');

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

  -- This is the serialization point shared with save_site_draft.
  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets AS a
  WHERE a.id = p_asset_id
    AND a.site_id = p_site_id
    AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_path_query(v_site.draft_content, '$.**.assetId') AS ref(value)
    WHERE pg_catalog.jsonb_typeof(ref.value) = 'string'
      AND pg_catalog.lower(pg_catalog.btrim(ref.value #>> '{}')) = v_asset.id::text
  ) THEN
    RAISE EXCEPTION 'Asset is referenced by the saved website draft'
      USING ERRCODE = '23514';
  END IF;

  IF v_asset.deletion_token IS NULL THEN
    UPDATE public.site_assets AS a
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
  IF p_deletion_token IS NULL THEN
    RETURN false;
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets AS a
  WHERE a.id = p_asset_id
    AND a.site_id = p_site_id
    AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    -- A concurrent retry may have completed the same prepared deletion.
    RETURN true;
  END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.objects AS object
    WHERE object.bucket_id = v_asset.bucket_id
      AND object.name = v_asset.object_path
  ) THEN
    RAISE EXCEPTION 'Storage object still exists; metadata cannot be finalized'
      USING ERRCODE = '23514';
  END IF;

  DELETE FROM public.site_assets AS a WHERE a.id = v_asset.id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_site_asset_metadata_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $guard$
BEGIN
  -- The authenticated finalize RPC locks the site row and validates the
  -- deletion token. This trigger is a second guard against privileged direct
  -- metadata deletion that would invalidate a saved reference.
  IF EXISTS (
    SELECT 1
    FROM public.sites AS s,
         pg_catalog.jsonb_path_query(s.draft_content, '$.**.assetId') AS ref(value)
    WHERE s.id = OLD.site_id
      AND pg_catalog.jsonb_typeof(ref.value) = 'string'
      AND pg_catalog.lower(pg_catalog.btrim(ref.value #>> '{}')) = OLD.id::text
  ) THEN
    RAISE EXCEPTION 'Cannot delete metadata for an asset referenced by the saved website draft'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.objects AS object
    WHERE object.bucket_id = OLD.bucket_id
      AND object.name = OLD.object_path
  ) THEN
    RAISE EXCEPTION 'Remove the Storage object before deleting its metadata'
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$guard$;

DROP TRIGGER IF EXISTS site_asset_metadata_delete_guard ON public.site_assets;
CREATE TRIGGER site_asset_metadata_delete_guard
  BEFORE DELETE ON public.site_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_site_asset_metadata_delete();

REVOKE ALL ON FUNCTION public.prepare_site_asset_deletion(uuid, uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_site_asset_deletion(uuid, uuid, uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_site_asset_metadata_delete()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_site_asset_deletion(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_site_asset_deletion(uuid, uuid, uuid)
  TO authenticated;
