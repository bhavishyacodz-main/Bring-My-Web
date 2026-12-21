-- Immutable, owner-scoped publication history.
-- This migration is staged in Git only; it has NOT been applied to any database.

ALTER TABLE public.sites
  ADD COLUMN published_version bigint,
  ADD CONSTRAINT sites_published_version_positive_check
    CHECK (published_version IS NULL OR published_version > 0);

COMMENT ON COLUMN public.sites.published_version IS
  'Pointer to the current immutable publication version. Draft saves never change this pointer.';

CREATE TABLE public.site_publications (
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  publication_version bigint NOT NULL,
  source_draft_revision bigint NOT NULL,
  template_id text NOT NULL,
  template_version text NOT NULL,
  content_schema_version integer NOT NULL,
  snapshot jsonb NOT NULL,
  snapshot_checksum text NOT NULL,
  asset_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  action text NOT NULL DEFAULT 'publish',
  based_on_publication_version bigint,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_publications_pk PRIMARY KEY (site_id, publication_version),
  CONSTRAINT site_publications_version_positive_check CHECK (publication_version > 0),
  CONSTRAINT site_publications_source_revision_nonnegative_check CHECK (source_draft_revision >= 0),
  CONSTRAINT site_publications_template_id_format_check CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT site_publications_template_version_length_check CHECK (char_length(template_version) BETWEEN 1 AND 64),
  CONSTRAINT site_publications_schema_version_positive_check CHECK (content_schema_version > 0),
  CONSTRAINT site_publications_snapshot_object_check CHECK (pg_catalog.jsonb_typeof(snapshot) = 'object'),
  CONSTRAINT site_publications_snapshot_size_check CHECK (pg_catalog.octet_length(snapshot::text) <= 1000000),
  CONSTRAINT site_publications_checksum_format_check CHECK (snapshot_checksum ~ '^[0-9a-f]{32}$'),
  CONSTRAINT site_publications_action_check CHECK (action IN ('publish', 'rollback')),
  CONSTRAINT site_publications_based_on_check CHECK (
    (action = 'publish' AND based_on_publication_version IS NULL)
    OR (action = 'rollback' AND based_on_publication_version IS NOT NULL
      AND based_on_publication_version > 0
      AND based_on_publication_version < publication_version)
  ),
  CONSTRAINT site_publications_asset_ids_count_check CHECK (pg_catalog.cardinality(asset_ids) <= 50000)
);

ALTER TABLE public.sites
  ADD CONSTRAINT sites_current_publication_fk
  FOREIGN KEY (id, published_version)
  REFERENCES public.site_publications (site_id, publication_version)
  DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX site_publications_site_created_idx
  ON public.site_publications (site_id, publication_version DESC);

COMMENT ON TABLE public.site_publications IS
  'Append-only immutable website snapshots. A rollback appends a new version copied from an earlier snapshot; history is never rewritten.';
COMMENT ON COLUMN public.site_publications.snapshot_checksum IS
  'Deterministic MD5 checksum of canonical jsonb text for accidental-corruption detection; not an authentication signature.';
COMMENT ON COLUMN public.site_publications.asset_ids IS
  'Distinct private media metadata IDs referenced by this immutable snapshot; referenced media cannot be deleted.';

ALTER TABLE public.site_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_publications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.site_publications TO authenticated;
GRANT SELECT ON public.site_publications TO service_role;

CREATE POLICY site_publications_select_own
  ON public.site_publications FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = site_publications.site_id
      AND s.user_id = (SELECT auth.uid())
  ));

-- Keep Storage bytes and metadata aligned: account/site deletion must not
-- cascade metadata away while leaving non-FK Storage objects orphaned.
ALTER TABLE public.site_assets
  DROP CONSTRAINT site_assets_site_id_fkey,
  DROP CONSTRAINT site_assets_owner_id_fkey,
  ADD CONSTRAINT site_assets_site_id_fkey
    FOREIGN KEY (site_id) REFERENCES public.sites(id) ON DELETE RESTRICT,
  ADD CONSTRAINT site_assets_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

-- Extract every nested *AssetId field from the snapshot. Reject malformed
-- references rather than silently publishing content with a broken image.
CREATE OR REPLACE FUNCTION public.site_snapshot_asset_ids(p_document jsonb)
RETURNS uuid[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_asset_ids uuid[];
BEGIN
  IF pg_catalog.jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Publication snapshot must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    WITH RECURSIVE nodes(value) AS (
      SELECT p_document
      UNION ALL
      SELECT child.value
      FROM nodes n
      CROSS JOIN LATERAL (
        SELECT e.value
        FROM pg_catalog.jsonb_each(
          CASE WHEN pg_catalog.jsonb_typeof(n.value) = 'object' THEN n.value ELSE '{}'::jsonb END
        ) AS e
        UNION ALL
        SELECT a.value
        FROM pg_catalog.jsonb_array_elements(
          CASE WHEN pg_catalog.jsonb_typeof(n.value) = 'array' THEN n.value ELSE '[]'::jsonb END
        ) AS a
      ) AS child
    )
    SELECT 1
    FROM nodes n
    CROSS JOIN LATERAL pg_catalog.jsonb_each(
      CASE WHEN pg_catalog.jsonb_typeof(n.value) = 'object' THEN n.value ELSE '{}'::jsonb END
    ) AS field
    WHERE field.key ~* 'assetId$'
      AND (
        pg_catalog.jsonb_typeof(field.value) IS DISTINCT FROM 'string'
        OR (
          pg_catalog.btrim(field.value #>> '{}') <> ''
          AND pg_catalog.btrim(field.value #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        )
      )
  ) THEN
    RAISE EXCEPTION 'Publication snapshot contains an invalid media reference'
      USING ERRCODE = '22023';
  END IF;

  WITH RECURSIVE nodes(value) AS (
    SELECT p_document
    UNION ALL
    SELECT child.value
    FROM nodes n
    CROSS JOIN LATERAL (
      SELECT e.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(n.value) = 'object' THEN n.value ELSE '{}'::jsonb END
      ) AS e
      UNION ALL
      SELECT a.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(n.value) = 'array' THEN n.value ELSE '[]'::jsonb END
      ) AS a
    ) AS child
  )
  SELECT COALESCE(
    pg_catalog.array_agg(DISTINCT (field.value #>> '{}')::uuid ORDER BY (field.value #>> '{}')::uuid),
    ARRAY[]::uuid[]
  )
  INTO v_asset_ids
  FROM nodes n
  CROSS JOIN LATERAL pg_catalog.jsonb_each(
    CASE WHEN pg_catalog.jsonb_typeof(n.value) = 'object' THEN n.value ELSE '{}'::jsonb END
  ) AS field
  WHERE field.key ~* 'assetId$'
    AND pg_catalog.jsonb_typeof(field.value) = 'string'
    AND pg_catalog.btrim(field.value #>> '{}') <> '';

  RETURN v_asset_ids;
END;
$$;

REVOKE ALL ON FUNCTION public.site_snapshot_asset_ids(jsonb) FROM PUBLIC, anon, authenticated;

-- Draft writes and media deletion serialize on the site row. This closes the
-- check-then-delete race where a draft could acquire a reference after Storage
-- had removed the object.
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
  v_asset_ids uuid[];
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
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR v_site.revision <> p_expected_revision
     OR v_site.content_schema_version <> p_content_schema_version THEN
    RETURN;
  END IF;

  v_asset_ids := public.site_snapshot_asset_ids(p_draft_content);
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_asset_ids) refs(asset_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.site_assets a
      JOIN storage.objects o
        ON o.bucket_id = a.bucket_id AND o.name = a.object_path
      WHERE a.id = refs.asset_id AND a.site_id = p_site_id
        AND a.owner_id = v_user_id AND a.bucket_id = 'site-media'
    )
  ) THEN
    RAISE EXCEPTION 'Draft references unavailable media' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    UPDATE public.sites s
    SET draft_content = p_draft_content, revision = s.revision + 1
    WHERE s.id = p_site_id AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.content_schema_version = p_content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_site_snapshot(
  p_site_id uuid,
  p_expected_draft_revision bigint,
  p_expected_publication_version bigint
)
RETURNS TABLE (
  site_id uuid,
  publication_version bigint,
  source_draft_revision bigint,
  snapshot_checksum text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_version bigint;
  v_asset_ids uuid[];
  v_checksum text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_draft_revision IS NULL OR p_expected_draft_revision < 0
     OR p_expected_publication_version < 0 THEN
    RAISE EXCEPTION 'Invalid publication concurrency token' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_site.revision <> p_expected_draft_revision THEN
    RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE = '40001';
  END IF;
  IF v_site.published_version IS DISTINCT FROM p_expected_publication_version THEN
    RAISE EXCEPTION 'Publication version conflict' USING ERRCODE = '40001';
  END IF;
  IF pg_catalog.octet_length(v_site.draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Publication snapshot exceeds the size limit' USING ERRCODE = '22023';
  END IF;

  v_asset_ids := public.site_snapshot_asset_ids(v_site.draft_content);
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_asset_ids) AS refs(asset_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.site_assets a
      JOIN storage.objects o
        ON o.bucket_id = a.bucket_id AND o.name = a.object_path
      WHERE a.id = refs.asset_id
        AND a.site_id = p_site_id
        AND a.owner_id = v_user_id
        AND a.bucket_id = 'site-media'
    )
  ) THEN
    RAISE EXCEPTION 'Publication snapshot references unavailable media' USING ERRCODE = '22023';
  END IF;

  v_version := COALESCE(v_site.published_version, 0) + 1;
  v_checksum := pg_catalog.md5(v_site.draft_content::text);

  INSERT INTO public.site_publications (
    site_id, publication_version, source_draft_revision,
    template_id, template_version, content_schema_version,
    snapshot, snapshot_checksum, asset_ids, action, based_on_publication_version, created_by
  ) VALUES (
    p_site_id, v_version, v_site.revision,
    v_site.template_id, v_site.template_version, v_site.content_schema_version,
    v_site.draft_content, v_checksum, v_asset_ids, 'publish', NULL, v_user_id
  );

  UPDATE public.sites
  SET published_version = v_version
  WHERE id = p_site_id AND user_id = v_user_id;

  RETURN QUERY SELECT p_site_id, v_version, v_site.revision, v_checksum,
    (SELECT p.created_at FROM public.site_publications p
      WHERE p.site_id = p_site_id AND p.publication_version = v_version);
END;
$$;

CREATE OR REPLACE FUNCTION public.rollback_site_publication(
  p_site_id uuid,
  p_target_publication_version bigint,
  p_expected_publication_version bigint
)
RETURNS TABLE (
  site_id uuid,
  publication_version bigint,
  source_draft_revision bigint,
  snapshot_checksum text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_source public.site_publications%ROWTYPE;
  v_version bigint;
  v_checksum text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_target_publication_version IS NULL OR p_target_publication_version < 1
     OR p_expected_publication_version < 0 THEN
    RAISE EXCEPTION 'Invalid rollback version' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_site.published_version IS DISTINCT FROM p_expected_publication_version THEN
    RAISE EXCEPTION 'Publication version conflict' USING ERRCODE = '40001';
  END IF;

  SELECT p.* INTO v_source
  FROM public.site_publications p
  WHERE p.site_id = p_site_id
    AND p.publication_version = p_target_publication_version;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target publication not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_target_publication_version = v_site.published_version THEN
    RAISE EXCEPTION 'Target publication is already current' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_source.asset_ids) AS refs(asset_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.site_assets a
      JOIN storage.objects o
        ON o.bucket_id = a.bucket_id AND o.name = a.object_path
      WHERE a.id = refs.asset_id AND a.site_id = p_site_id
        AND a.owner_id = v_user_id AND a.bucket_id = 'site-media'
    )
  ) THEN
    RAISE EXCEPTION 'Target publication media is unavailable' USING ERRCODE = '22023';
  END IF;

  v_version := COALESCE(v_site.published_version, 0) + 1;
  v_checksum := pg_catalog.md5(v_source.snapshot::text);

  INSERT INTO public.site_publications (
    site_id, publication_version, source_draft_revision,
    template_id, template_version, content_schema_version,
    snapshot, snapshot_checksum, asset_ids, action, based_on_publication_version, created_by
  ) VALUES (
    p_site_id, v_version, v_source.source_draft_revision,
    v_source.template_id, v_source.template_version, v_source.content_schema_version,
    v_source.snapshot, v_checksum, v_source.asset_ids, 'rollback',
    p_target_publication_version, v_user_id
  );

  UPDATE public.sites
  SET published_version = v_version
  WHERE id = p_site_id AND user_id = v_user_id;

  RETURN QUERY SELECT p_site_id, v_version, v_source.source_draft_revision, v_checksum,
    (SELECT p.created_at FROM public.site_publications p
      WHERE p.site_id = p_site_id AND p.publication_version = v_version);
END;
$$;

REVOKE ALL ON FUNCTION public.publish_site_snapshot(uuid, bigint, bigint)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_site_snapshot(uuid, bigint, bigint)
  TO authenticated;
REVOKE ALL ON FUNCTION public.rollback_site_publication(uuid, bigint, bigint)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rollback_site_publication(uuid, bigint, bigint)
  TO authenticated;

-- Publication history is append-only, including against accidental
-- privileged deletes and truncation. Parent deletion is RESTRICTed by the
-- foreign keys above so account/site cascades cannot erase publication history.
CREATE OR REPLACE FUNCTION public.reject_site_publication_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Publication snapshots are immutable'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_site_publication_mutation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER site_publications_immutable_update_delete
  BEFORE UPDATE OR DELETE ON public.site_publications
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_publication_mutation();
CREATE TRIGGER site_publications_immutable_truncate
  BEFORE TRUNCATE ON public.site_publications
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_site_publication_mutation();

-- A Storage deletion must serialize with draft writes and publication writes.
-- It is allowed only when neither the draft nor any historical publication uses
-- the asset. The site row lock is shared with save/publish/rollback RPCs.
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
  v_asset public.site_assets%ROWTYPE;
  v_site public.sites%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR p_bucket_id <> 'site-media' THEN
    RETURN false;
  END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.bucket_id = p_bucket_id AND a.object_path = p_object_path
    AND a.owner_id = v_user_id;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = v_asset.site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF public.site_snapshot_asset_ids(v_site.draft_content) @> ARRAY[v_asset.id]::uuid[]
     OR EXISTS (
       SELECT 1 FROM public.site_publications p
       WHERE p.site_id = v_asset.site_id
         AND p.asset_ids @> ARRAY[v_asset.id]::uuid[]
     ) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.can_delete_site_media_object(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_delete_site_media_object(text, text)
  TO authenticated;

-- Metadata can only be removed after Storage confirms the object is gone.
-- This prevents direct metadata deletion from orphaning private Storage bytes.
CREATE OR REPLACE FUNCTION public.delete_site_asset_metadata(
  p_site_id uuid,
  p_asset_id uuid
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

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT a.* INTO v_asset
  FROM public.site_assets a
  WHERE a.id = p_asset_id AND a.site_id = p_site_id
    AND a.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF public.site_snapshot_asset_ids(v_site.draft_content) @> ARRAY[p_asset_id]::uuid[]
     OR EXISTS (
       SELECT 1 FROM public.site_publications p
       WHERE p.site_id = p_site_id AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
     ) THEN
    RAISE EXCEPTION 'Media is retained by a draft or publication'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = v_asset.bucket_id AND o.name = v_asset.object_path
  ) THEN
    RAISE EXCEPTION 'Storage object must be removed before metadata'
      USING ERRCODE = '55000';
  END IF;

  DELETE FROM public.site_assets a
  WHERE a.id = p_asset_id AND a.site_id = p_site_id AND a.owner_id = v_user_id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_site_asset_metadata(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_site_asset_metadata(uuid, uuid)
  TO authenticated;

REVOKE DELETE ON public.site_assets FROM authenticated;
DROP POLICY IF EXISTS site_assets_delete_own ON public.site_assets;

DROP POLICY IF EXISTS site_media_delete_own ON storage.objects;
CREATE POLICY site_media_delete_own ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'site-media'
  AND public.can_delete_site_media_object(bucket_id, name)
);

-- Public reads are deliberately limited to the current publication pointer.
-- Draft rows and historical snapshots remain private.
CREATE OR REPLACE FUNCTION public.get_public_site_snapshot(p_site_id uuid)
RETURNS TABLE (
  site_id uuid,
  slug text,
  name text,
  publication_version bigint,
  template_id text,
  template_version text,
  content_schema_version integer,
  snapshot jsonb,
  asset_ids uuid[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id, s.slug, s.name, p.publication_version,
    p.template_id, p.template_version, p.content_schema_version,
    p.snapshot, p.asset_ids
  FROM public.sites s
  JOIN public.site_publications p
    ON p.site_id = s.id AND p.publication_version = s.published_version
  WHERE s.id = p_site_id
    AND s.published_version IS NOT NULL
    AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sites s
    JOIN public.site_publications p
      ON p.site_id = s.id AND p.publication_version = s.published_version
    JOIN public.site_assets a
      ON a.site_id = s.id AND a.id = p_asset_id
      AND a.owner_id = s.user_id AND a.bucket_id = 'site-media'
    WHERE s.id = p_site_id
      AND s.published_version IS NOT NULL
      AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  );
$$;

CREATE OR REPLACE FUNCTION public.get_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS TABLE (object_path text, mime_type text, alt_text text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT a.object_path, a.mime_type, a.alt_text
  FROM public.site_assets a
  WHERE a.site_id = p_site_id
    AND a.id = p_asset_id
    AND public.is_public_site_asset(p_site_id, p_asset_id)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_public_site_media_object(p_bucket_id text, p_object_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.site_assets a
    WHERE a.bucket_id = p_bucket_id
      AND a.object_path = p_object_path
      AND public.is_public_site_asset(a.site_id, a.id)
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_site_snapshot(uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_snapshot(uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_site_asset(uuid, uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_public_site_asset(uuid, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_asset(uuid, uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.is_public_site_media_object(text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_site_media_object(text, text) TO anon;

-- Storage table privileges remain constrained by the row-level policy below.
GRANT SELECT ON storage.objects TO anon;
CREATE POLICY site_media_select_published
  ON storage.objects FOR SELECT TO anon
  USING (
    bucket_id = 'site-media'
    AND public.is_public_site_media_object(bucket_id, name)
  );
