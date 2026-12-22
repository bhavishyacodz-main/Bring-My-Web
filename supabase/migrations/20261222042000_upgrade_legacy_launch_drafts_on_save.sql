-- Upgrade supported 1.0.0 launch-template drafts atomically on their first save.
-- The API adapts the old document in memory; this RPC validates that submitted
-- current document against the published schema and advances the site's version
-- metadata in the same transaction as the draft write.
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
  v_template public.site_template_registry%ROWTYPE;
  v_validation_schema jsonb;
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
  IF NOT FOUND OR v_site.revision <> p_expected_revision THEN
    RETURN;
  END IF;

  SELECT r.* INTO v_template
  FROM public.site_template_registry r
  WHERE r.template_id = v_site.template_id
    AND r.publication_status = 'published';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template is not published for draft upgrades'
      USING ERRCODE = '22023';
  END IF;

  IF p_content_schema_version <> v_template.content_schema_version THEN
    RAISE EXCEPTION 'Draft schema version does not match the published template'
      USING ERRCODE = '22023';
  END IF;

  IF (v_site.template_version, v_site.content_schema_version)
       IS DISTINCT FROM (v_template.template_version, v_template.content_schema_version)
     AND NOT (
       v_site.template_id IN ('tpl_biostudio_v1', 'tpl_skillbridge_education_v1')
       AND v_site.template_version = '1.0.0'
       AND v_site.content_schema_version = 1
       AND v_template.template_version = '1.1.0'
       AND v_template.content_schema_version = 2
     ) THEN
    RAISE EXCEPTION 'This stored template version has no approved upgrade path'
      USING ERRCODE = '22023';
  END IF;

  SELECT r.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry r
  WHERE r.template_id = v_template.template_id
    AND r.template_version = v_template.template_version
    AND r.content_schema_version = v_template.content_schema_version;
  IF NOT FOUND OR NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match the published template schema'
      USING ERRCODE = '22023';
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
      WHERE a.id = refs.asset_id
        AND a.site_id = p_site_id
        AND a.owner_id = v_user_id
        AND a.bucket_id = 'site-media'
    )
  ) THEN
    RAISE EXCEPTION 'Draft references unavailable media' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    UPDATE public.sites s
    SET draft_content = p_draft_content,
        template_version = v_template.template_version,
        content_schema_version = v_template.content_schema_version,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;
