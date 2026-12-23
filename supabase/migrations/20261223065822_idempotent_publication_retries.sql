-- Make repeated publication requests idempotent for the same current draft revision.
-- This prevents retries after a lost response from appending identical immutable snapshots.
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
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_existing public.site_publications%ROWTYPE;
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

  -- The existing publication INSERT triggers enforce active entitlement,
  -- template publication status, deletion barriers and resource limits.
  -- Check the entitlement and registry explicitly before returning an existing
  -- publication, because an idempotent retry does not execute INSERT triggers.
  IF NOT EXISTS (
    SELECT 1 FROM public.site_publish_entitlements e
    WHERE e.site_id = v_site.id AND e.owner_id = v_user_id
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ) THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_registry t
    WHERE t.template_id = v_site.template_id
      AND t.template_version = v_site.template_version
      AND t.content_schema_version = v_site.content_schema_version
      AND t.publication_status = 'published'
  ) THEN
    RAISE EXCEPTION 'TEMPLATE_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  v_checksum := pg_catalog.md5(v_site.draft_content::text);

  -- A retry may carry the old expected publication version because the first
  -- request committed but its response was lost. Return the current immutable
  -- snapshot only when it represents this exact current draft revision.
  SELECT p.* INTO v_existing
  FROM public.site_publications p
  WHERE p.site_id = p_site_id
    AND p.publication_version = v_site.published_version
    AND p.source_draft_revision = v_site.revision
    AND p.snapshot_checksum = v_checksum
    AND p.action = 'publish';

  IF FOUND THEN
    RETURN QUERY SELECT p_site_id, v_existing.publication_version,
      v_existing.source_draft_revision, v_existing.snapshot_checksum, v_existing.created_at;
    RETURN;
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
$function$;

REVOKE ALL ON FUNCTION public.publish_site_snapshot(uuid, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_site_snapshot(uuid, bigint, bigint) TO authenticated;
