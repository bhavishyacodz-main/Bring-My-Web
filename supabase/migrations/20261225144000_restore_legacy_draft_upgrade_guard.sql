-- Restore the narrowly approved legacy BioStudio / SkillBridge upgrade on save.
-- Preserve row lock, revision, asset ownership and pending-deletion guards.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE(id uuid, revision bigint, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_validation_schema jsonb;
  v_target_version text;
  v_target_schema integer;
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

  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending; cancel the request before editing'
      USING ERRCODE = '55000';
  END IF;

  v_target_version := v_site.template_version;
  v_target_schema := v_site.content_schema_version;
  IF v_site.template_id IN ('tpl_biostudio_v1','tpl_skillbridge_education_v1')
     AND v_site.template_version = '1.0.0' AND v_site.content_schema_version = 1
     AND p_content_schema_version = 2 THEN
    SELECT r.template_version, r.content_schema_version
      INTO v_target_version, v_target_schema
      FROM public.site_template_registry r
      WHERE r.template_id = v_site.template_id AND r.publication_status = 'published'
        AND r.template_version = '1.1.1' AND r.content_schema_version = 2;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No approved legacy upgrade' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_content_schema_version <> v_target_schema THEN RETURN; END IF;

  SELECT r.validation_schema INTO v_validation_schema
  FROM public.site_template_schema_registry r
  WHERE r.template_id = v_site.template_id
    AND r.template_version = v_target_version
    AND r.content_schema_version = v_target_schema;
  IF NOT FOUND OR NOT public.validate_template_document(p_draft_content, v_validation_schema) THEN
    RAISE EXCEPTION 'Draft does not match the immutable registered template schema'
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
      WHERE a.id = refs.asset_id AND a.site_id = p_site_id
        AND a.owner_id = v_user_id AND a.bucket_id = 'site-media'
        AND a.deletion_token IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'Draft references unavailable media' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    UPDATE public.sites s
    SET draft_content = p_draft_content, template_version = v_target_version,
        content_schema_version = v_target_schema, revision = s.revision + 1
    WHERE s.id = p_site_id AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
      AND s.content_schema_version = v_site.content_schema_version
    RETURNING s.id, s.revision, s.updated_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;
