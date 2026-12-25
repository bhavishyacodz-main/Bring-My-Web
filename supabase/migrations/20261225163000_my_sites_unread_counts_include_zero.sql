-- Batch the My Sites card data without returning draft or publication documents.
-- The authenticated caller's RLS policies remain the source of table access.
CREATE OR REPLACE FUNCTION public.get_my_sites_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_probe_site_id uuid;
  v_account_entitlement jsonb := NULL;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.id
  INTO v_probe_site_id
  FROM public.sites s
  LEFT JOIN LATERAL (
    SELECT
      COALESCE(pg_catalog.bool_or(e.starts_at <= v_now AND e.expires_at > v_now), false) AS has_active,
      pg_catalog.max(e.expires_at) FILTER (
        WHERE e.starts_at <= v_now AND e.expires_at > v_now
      ) AS active_expires_at
    FROM public.site_publish_entitlements e
    WHERE e.site_id = s.id AND e.owner_id = v_owner
  ) entitlement_state ON true
  WHERE s.user_id = v_owner
  ORDER BY
    CASE WHEN entitlement_state.has_active THEN 1 ELSE 0 END,
    entitlement_state.active_expires_at ASC NULLS FIRST,
    s.updated_at DESC,
    s.id DESC
  LIMIT 1;

  IF v_probe_site_id IS NOT NULL THEN
    SELECT pg_catalog.to_jsonb(e)
    INTO v_account_entitlement
    FROM public.get_my_site_publication_entitlement(v_probe_site_id) e
    LIMIT 1;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'sites', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) ORDER BY s.updated_at DESC, s.id DESC)
      FROM (
        SELECT id, public_id, name, slug, template_id, status, updated_at, published_version
        FROM public.sites
        WHERE user_id = v_owner
      ) s
    ), '[]'::jsonb),
    'deletion_requests', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(d) ORDER BY d.requested_at DESC, d.site_id)
      FROM (
        SELECT site_id, requested_at, grace_until
        FROM public.site_deletion_requests
        WHERE owner_id = v_owner AND status = 'pending'
      ) d
    ), '[]'::jsonb),
    'entitlements', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) ORDER BY e.site_id, e.starts_at, e.expires_at)
      FROM (
        SELECT site_id, source, starts_at, expires_at, plan_duration_days, price_paid_inr
        FROM public.site_publish_entitlements
        WHERE owner_id = v_owner
      ) e
    ), '[]'::jsonb),
    'trials', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.template_id, t.activated_at)
      FROM (
        SELECT template_id, activated_at, expires_at
        FROM public.site_template_trial_redemptions
        WHERE owner_id = v_owner
      ) t
    ), '[]'::jsonb),
    'first_publications', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) ORDER BY p.template_id, p.first_published_at)
      FROM (
        SELECT template_id, entitlement_source, first_published_at
        FROM public.site_template_first_publications
        WHERE owner_id = v_owner
      ) p
    ), '[]'::jsonb),
    'account_entitlement', v_account_entitlement,
    'unread_counts', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('site_id', unread.site_id, 'count', unread.unread_count)
        ORDER BY unread.site_id
      )
      FROM (
        SELECT s.id AS site_id, pg_catalog.count(e.id)::bigint AS unread_count
        FROM public.sites s
        LEFT JOIN public.site_enquiries e
          ON e.site_id = s.id
          AND e.owner_id = v_owner
          AND e.read_at IS NULL
          AND e.archived_at IS NULL
        WHERE s.user_id = v_owner
        GROUP BY s.id
      ) unread
    ), '[]'::jsonb),
    'server_now', v_now
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_sites_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_sites_overview() TO authenticated;
