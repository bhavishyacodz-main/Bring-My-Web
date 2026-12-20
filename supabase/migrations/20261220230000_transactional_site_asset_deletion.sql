-- Transaction-safe site asset deletion.
-- Draft saves and deletion preparation serialize on the owning site row.
-- Storage bytes are removed through the server-only Storage API between prepare
-- and finalize; metadata cannot be deleted while a draft references it or while
-- the Storage object still exists.

CREATE OR REPLACE FUNCTION public.jsonb_referenced_asset_ids(p_document jsonb)
RETURNS TABLE (asset_id text)
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  WITH RECURSIVE nodes(value, depth) AS (
    SELECT p_document, 0
    UNION ALL
    SELECT child.value, parent.depth + 1
    FROM nodes AS parent
    CROSS JOIN LATERAL (
      SELECT item.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(parent.value) = 'array'
          THEN parent.value ELSE '[]'::jsonb END
      ) AS item(value)
      UNION ALL
      SELECT item.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(parent.value) = 'object'
          THEN parent.value ELSE '{}'::jsonb END
      ) AS item(key, value)
    ) AS child
    WHERE parent.depth < 64
  )
  SELECT property.value #>> '{}'
  FROM nodes AS node
  CROSS JOIN LATERAL pg_catalog.jsonb_each(
    CASE
      WHEN pg_catalog.jsonb_typeof(node.value) = 'object'
        THEN node.value
      ELSE '{}'::jsonb
    END
  ) AS property(key, value)
  WHERE property.key ~* 'assetid$'
    AND pg_catalog.jsonb_typeof(property.value) = 'string';
$$;
REVOKE ALL ON FUNCTION public.jsonb_referenced_asset_ids(jsonb)
  FROM PUBLIC, anon, authenticated;

-- Keep the existing save RPC contract, but validate asset references using the
-- structural walker and reject assets already marked for deletion.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (id uuid, revision bigint, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_validation_schema jsonb;
  v_bad_asset_reference boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object'
     OR pg_catalog.octet_length(p_draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Invalid draft save parameters' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_site.revision <> p_expected_revision
     OR v_site.content_schema_version <> p_content_schema_version THEN
    RETURN;
  END IF;

  SELECT registry.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry AS registry
  WHERE registry.template_id = v_site.template_id
    AND registry.template_version = v_site.template_version
    AND registry.content_schema_version = v_site.content_schema_version;
  IF v_validation_schema IS NULL THEN
    RAISE EXCEPTION 'No immutable validation schema is registered for this template version'
      USING ERRCODE = '23514';
  END IF;
  IF NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match its registered template schema'
      USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.jsonb_referenced_asset_ids(p_draft_content) AS reference(asset_id)
    WHERE pg_catalog.btrim(reference.asset_id) <> ''
      AND CASE
        WHEN pg_catalog.btrim(reference.asset_id)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN NOT EXISTS (
          SELECT 1
          FROM public.site_assets AS asset
          WHERE asset.id = pg_catalog.btrim(reference.asset_id)::uuid
            AND asset.site_id = p_site_id
            AND asset.owner_id = v_user_id
            AND asset.deletion_token IS NULL
        )
        ELSE true
      END
  ) INTO v_bad_asset_reference;
  IF v_bad_asset_reference THEN
    RAISE EXCEPTION 'Draft references an image that does not belong to this website'
      USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
    UPDATE public.sites AS s
    SET draft_content = p_draft_content,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.template_id = v_site.template_id
      AND s.template_version = v_site.template_version
      AND s.content_schema_version = p_content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;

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
    FROM public.jsonb_referenced_asset_ids(v_site.draft_content) AS ref(asset_id)
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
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
  IF p_deletion_token IS NULL THEN RETURN false; END IF;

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
  IF NOT FOUND THEN RETURN true; END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN RETURN false; END IF;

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
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.sites AS s,
         public.jsonb_referenced_asset_ids(s.draft_content) AS ref(asset_id)
    WHERE s.id = OLD.site_id
      AND pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = OLD.id::text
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
$$;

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

    AND pg_catalog.jsonb_typeof(property.value) = 'string';
$$;
REVOKE ALL ON FUNCTION public.jsonb_referenced_asset_ids(jsonb)
  FROM PUBLIC, anon, authenticated;

-- Keep the existing save RPC contract, but validate asset references using the
-- structural walker and reject assets already marked for deletion.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (id uuid, revision bigint, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_validation_schema jsonb;
  v_bad_asset_reference boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object'
     OR pg_catalog.octet_length(p_draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Invalid draft save parameters' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_site.revision <> p_expected_revision
     OR v_site.content_schema_version <> p_content_schema_version THEN
    RETURN;
  END IF;

  SELECT registry.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry AS registry
  WHERE registry.template_id = v_site.template_id
    AND registry.template_version = v_site.template_version
    AND registry.content_schema_version = v_site.content_schema_version;
  IF v_validation_schema IS NULL THEN
    RAISE EXCEPTION 'No immutable validation schema is registered for this template version'
      USING ERRCODE = '23514';
  END IF;
  IF NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match its registered template schema'
      USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.jsonb_referenced_asset_ids(p_draft_content) AS reference(asset_id)
    WHERE pg_catalog.btrim(reference.asset_id) <> ''
      AND CASE
        WHEN pg_catalog.btrim(reference.asset_id)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN NOT EXISTS (
          SELECT 1
          FROM public.site_assets AS asset
          WHERE asset.id = pg_catalog.btrim(reference.asset_id)::uuid
            AND asset.site_id = p_site_id
            AND asset.owner_id = v_user_id
            AND asset.deletion_token IS NULL
        )
        ELSE true
      END
  ) INTO v_bad_asset_reference;
  IF v_bad_asset_reference THEN
    RAISE EXCEPTION 'Draft references an image that does not belong to this website'
      USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
    UPDATE public.sites AS s
    SET draft_content = p_draft_content,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.template_id = v_site.template_id
      AND s.template_version = v_site.template_version
      AND s.content_schema_version = p_content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;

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
    FROM public.jsonb_referenced_asset_ids(v_site.draft_content) AS ref(asset_id)
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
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
  IF p_deletion_token IS NULL THEN RETURN false; END IF;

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
  IF NOT FOUND THEN RETURN true; END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN RETURN false; END IF;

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
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.sites AS s,
         public.jsonb_referenced_asset_ids(s.draft_content) AS ref(asset_id)
    WHERE s.id = OLD.site_id
      AND pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = OLD.id::text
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
$$;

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

    AND pg_catalog.jsonb_typeof(property.value) = 'string';
$;
REVOKE ALL ON FUNCTION public.jsonb_referenced_asset_ids(jsonb)
  FROM PUBLIC, anon, authenticated;

-- Keep the existing save RPC contract, but validate asset references using the
-- structural walker and reject assets already marked for deletion.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (id uuid, revision bigint, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_validation_schema jsonb;
  v_bad_asset_reference boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object'
     OR pg_catalog.octet_length(p_draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Invalid draft save parameters' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_site.revision <> p_expected_revision
     OR v_site.content_schema_version <> p_content_schema_version THEN
    RETURN;
  END IF;

  SELECT registry.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry AS registry
  WHERE registry.template_id = v_site.template_id
    AND registry.template_version = v_site.template_version
    AND registry.content_schema_version = v_site.content_schema_version;
  IF v_validation_schema IS NULL THEN
    RAISE EXCEPTION 'No immutable validation schema is registered for this template version'
      USING ERRCODE = '23514';
  END IF;
  IF NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match its registered template schema'
      USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.jsonb_referenced_asset_ids(p_draft_content) AS reference(asset_id)
    WHERE pg_catalog.btrim(reference.asset_id) <> ''
      AND CASE
        WHEN pg_catalog.btrim(reference.asset_id)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN NOT EXISTS (
          SELECT 1
          FROM public.site_assets AS asset
          WHERE asset.id = pg_catalog.btrim(reference.asset_id)::uuid
            AND asset.site_id = p_site_id
            AND asset.owner_id = v_user_id
            AND asset.deletion_token IS NULL
        )
        ELSE true
      END
  ) INTO v_bad_asset_reference;
  IF v_bad_asset_reference THEN
    RAISE EXCEPTION 'Draft references an image that does not belong to this website'
      USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
    UPDATE public.sites AS s
    SET draft_content = p_draft_content,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.template_id = v_site.template_id
      AND s.template_version = v_site.template_version
      AND s.content_schema_version = p_content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;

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
    FROM public.jsonb_referenced_asset_ids(v_site.draft_content) AS ref(asset_id)
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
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
  IF p_deletion_token IS NULL THEN RETURN false; END IF;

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
  IF NOT FOUND THEN RETURN true; END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN RETURN false; END IF;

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
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.sites AS s,
         public.jsonb_referenced_asset_ids(s.draft_content) AS ref(asset_id)
    WHERE s.id = OLD.site_id
      AND pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = OLD.id::text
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
$$;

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

    AND pg_catalog.jsonb_typeof(property.value) = 'string';
$$;
REVOKE ALL ON FUNCTION public.jsonb_referenced_asset_ids(jsonb)
  FROM PUBLIC, anon, authenticated;

-- Keep the existing save RPC contract, but validate asset references using the
-- structural walker and reject assets already marked for deletion.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (id uuid, revision bigint, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_validation_schema jsonb;
  v_bad_asset_reference boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object'
     OR pg_catalog.octet_length(p_draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Invalid draft save parameters' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites AS s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_site.revision <> p_expected_revision
     OR v_site.content_schema_version <> p_content_schema_version THEN
    RETURN;
  END IF;

  SELECT registry.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry AS registry
  WHERE registry.template_id = v_site.template_id
    AND registry.template_version = v_site.template_version
    AND registry.content_schema_version = v_site.content_schema_version;
  IF v_validation_schema IS NULL THEN
    RAISE EXCEPTION 'No immutable validation schema is registered for this template version'
      USING ERRCODE = '23514';
  END IF;
  IF NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match its registered template schema'
      USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.jsonb_referenced_asset_ids(p_draft_content) AS reference(asset_id)
    WHERE pg_catalog.btrim(reference.asset_id) <> ''
      AND CASE
        WHEN pg_catalog.btrim(reference.asset_id)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN NOT EXISTS (
          SELECT 1
          FROM public.site_assets AS asset
          WHERE asset.id = pg_catalog.btrim(reference.asset_id)::uuid
            AND asset.site_id = p_site_id
            AND asset.owner_id = v_user_id
            AND asset.deletion_token IS NULL
        )
        ELSE true
      END
  ) INTO v_bad_asset_reference;
  IF v_bad_asset_reference THEN
    RAISE EXCEPTION 'Draft references an image that does not belong to this website'
      USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
    UPDATE public.sites AS s
    SET draft_content = p_draft_content,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.template_id = v_site.template_id
      AND s.template_version = v_site.template_version
      AND s.content_schema_version = p_content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;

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
    FROM public.jsonb_referenced_asset_ids(v_site.draft_content) AS ref(asset_id)
    WHERE pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = v_asset.id::text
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
  IF p_deletion_token IS NULL THEN RETURN false; END IF;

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
  IF NOT FOUND THEN RETURN true; END IF;
  IF v_asset.deletion_token IS DISTINCT FROM p_deletion_token THEN RETURN false; END IF;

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
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.sites AS s,
         public.jsonb_referenced_asset_ids(s.draft_content) AS ref(asset_id)
    WHERE s.id = OLD.site_id
      AND pg_catalog.lower(pg_catalog.btrim(ref.asset_id)) = OLD.id::text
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
$$;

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
