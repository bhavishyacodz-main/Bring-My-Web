-- Enforce site-scoped media ownership inside the authenticated draft RPC.
-- API validation is not a security boundary: authenticated clients can invoke
-- save_site_draft directly through PostgREST.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (
  id uuid,
  revision bigint,
  updated_at timestamptz
)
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
  WHERE s.id = p_site_id AND s.user_id = v_user_id;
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

  -- Match the application asset-reference contract across the entire bounded
  -- JSON document. An asset may only be reused by the exact site and owner
  -- that owns its private Storage object, even through a direct RPC call.
  WITH RECURSIVE nodes(value, node_key, depth) AS (
    SELECT p_draft_content, NULL::text, 0
    UNION ALL
    SELECT child.value, child.node_key, nodes.depth + 1
    FROM nodes
    CROSS JOIN LATERAL (
      SELECT NULL::text AS node_key, array_item.value
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(nodes.value) = 'array'
          THEN nodes.value ELSE '[]'::jsonb END
      ) AS array_item(value)
      UNION ALL
      SELECT object_item.key AS node_key, object_item.value
      FROM pg_catalog.jsonb_each(
        CASE WHEN pg_catalog.jsonb_typeof(nodes.value) = 'object'
          THEN nodes.value ELSE '{}'::jsonb END
      ) AS object_item(key, value)
    ) AS child
    WHERE nodes.depth < 64
  )
  SELECT EXISTS (
    SELECT 1
    FROM nodes
    WHERE node_key ~* 'assetId$'
      AND pg_catalog.jsonb_typeof(value) = 'string'
      AND pg_catalog.btrim(value #>> '{}') <> ''
      AND NOT EXISTS (
        SELECT 1
        FROM public.site_assets AS asset
        WHERE asset.id::text = pg_catalog.btrim(value #>> '{}')
          AND asset.site_id = p_site_id
          AND asset.owner_id = v_user_id
      )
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
