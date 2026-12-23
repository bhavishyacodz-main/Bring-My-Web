-- Durable publication after payment capture. The RPC is service-role-only and
-- idempotent per draft revision, so webhook and browser reconciliation may race safely.
CREATE OR REPLACE FUNCTION public.publish_paid_site_snapshot(p_site_id uuid)
RETURNS TABLE (
  disposition text,
  site_id uuid,
  publication_version bigint,
  source_draft_revision bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_site public.sites%ROWTYPE;
  v_version bigint;
  v_asset_ids uuid[];
  v_checksum text;
  v_latest_revision bigint;
BEGIN
  IF p_site_id IS NULL THEN
    RAISE EXCEPTION 'Site is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('site-publishing-renewal:' || p_site_id::text, 0)
  );

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'site_unavailable'::text, p_site_id, NULL::bigint, NULL::bigint;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.billing_orders b
    WHERE b.site_id = v_site.id
      AND b.owner_id = v_site.user_id
      AND b.status = 'paid'
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.site_publish_entitlements e
    WHERE e.site_id = v_site.id
      AND e.owner_id = v_site.user_id
      AND e.starts_at <= pg_catalog.now()
      AND e.expires_at > pg_catalog.now()
  ) THEN
    RETURN QUERY SELECT 'entitlement_unavailable'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  SELECT p.source_draft_revision INTO v_latest_revision
  FROM public.site_publications p
  WHERE p.site_id = v_site.id
  ORDER BY p.publication_version DESC
  LIMIT 1;

  IF v_latest_revision IS NOT DISTINCT FROM v_site.revision
     AND v_site.published_version IS NOT NULL THEN
    RETURN QUERY SELECT 'already_published'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  IF pg_catalog.octet_length(v_site.draft_content::text) > 1000000 THEN
    RETURN QUERY SELECT 'snapshot_too_large'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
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
        AND a.site_id = v_site.id
        AND a.owner_id = v_site.user_id
        AND a.bucket_id = 'site-media'
    )
  ) THEN
    RETURN QUERY SELECT 'media_unavailable'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  v_version := COALESCE(v_site.published_version, 0) + 1;
  v_checksum := pg_catalog.md5(v_site.draft_content::text);

  INSERT INTO public.site_publications (
    site_id, publication_version, source_draft_revision,
    template_id, template_version, content_schema_version,
    snapshot, snapshot_checksum, asset_ids, action,
    based_on_publication_version, created_by
  ) VALUES (
    v_site.id, v_version, v_site.revision,
    v_site.template_id, v_site.template_version, v_site.content_schema_version,
    v_site.draft_content, v_checksum, v_asset_ids, 'publish',
    NULL, v_site.user_id
  );

  UPDATE public.sites
  SET published_version = v_version
  WHERE id = v_site.id AND user_id = v_site.user_id;

  RETURN QUERY SELECT 'published'::text, v_site.id, v_version, v_site.revision;
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_paid_site_snapshot(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_paid_site_snapshot(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.publish_paid_site_snapshot(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.publish_paid_site_snapshot(uuid) TO service_role;
