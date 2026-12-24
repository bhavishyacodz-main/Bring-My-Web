-- Include reminder metadata and the database clock in the initial bootstrap.
-- This removes a second round trip and keeps dashboard calculations on one snapshot.
CREATE INDEX IF NOT EXISTS gym_reminder_logs_membership_recorded_idx
  ON public.gym_reminder_logs (site_id, membership_id, recorded_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.gym_dashboard_bootstrap(p_site_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_site record;
  v_result jsonb;
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.id, s.name
  INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id
    AND s.user_id = v_owner
    AND s.template_id = 'tpl_gym_membership_manager_v1';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'server_now', v_now,
    'site', pg_catalog.to_jsonb(v_site),
    'active_entitlement', (
      SELECT pg_catalog.to_jsonb(e)
      FROM (
        SELECT id, starts_at, expires_at
        FROM public.site_publish_entitlements
        WHERE site_id = p_site_id AND owner_id = v_owner
          AND starts_at <= v_now AND expires_at > v_now
        ORDER BY expires_at DESC, id DESC
        LIMIT 1
      ) e
    ),
    'latest_entitlement', (
      SELECT pg_catalog.to_jsonb(e)
      FROM (
        SELECT id, starts_at, expires_at
        FROM public.site_publish_entitlements
        WHERE site_id = p_site_id AND owner_id = v_owner
        ORDER BY expires_at DESC, starts_at DESC, id DESC
        LIMIT 1
      ) e
    ),
    'upcoming_entitlements', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) ORDER BY e.starts_at, e.expires_at, e.id)
      FROM (
        SELECT id, starts_at, expires_at, plan_duration_days, price_paid_inr
        FROM public.site_publish_entitlements
        WHERE site_id = p_site_id AND owner_id = v_owner
          AND starts_at > v_now AND expires_at > v_now
      ) e
    ), '[]'::jsonb),
    'deletion_pending', EXISTS (
      SELECT 1 FROM public.site_deletion_requests d
      WHERE d.site_id = p_site_id AND d.owner_id = v_owner AND d.status = 'pending'
    ),
    'publication_entitlement', (
      SELECT pg_catalog.to_jsonb(e)
      FROM public.get_my_site_publication_entitlement(p_site_id) e
      LIMIT 1
    ),
    'profile', (
      SELECT pg_catalog.to_jsonb(p)
      FROM (
        SELECT site_id, gym_name, whatsapp_number, email, location
        FROM public.gym_profiles
        WHERE site_id = p_site_id AND owner_id = v_owner
        LIMIT 1
      ) p
    ),
    'plans', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) ORDER BY p.duration_months, p.price_inr, p.name, p.id)
      FROM (
        SELECT id, name, duration_months, price_inr, is_active
        FROM public.gym_membership_plans
        WHERE site_id = p_site_id AND owner_id = v_owner
      ) p
    ), '[]'::jsonb),
    'summary', (
      SELECT pg_catalog.to_jsonb(s)
      FROM public.gym_dashboard_summary_readonly(p_site_id) s
      LIMIT 1
    ),
    'expiring', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) ORDER BY e.expires_on, e.member_name, e.member_id)
      FROM (
        SELECT expiry.*,
          (
            SELECT log.recorded_at
            FROM public.gym_reminder_logs log
            WHERE log.site_id = p_site_id AND log.owner_id = v_owner
              AND log.membership_id = expiry.membership_id
            ORDER BY log.recorded_at DESC, log.id DESC
            LIMIT 1
          ) AS latest_reminder_at
        FROM public.gym_membership_expiry_readonly(p_site_id, 'expiring', 5, 0) expiry
      ) e
    ), '[]'::jsonb),
    'expired', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) ORDER BY e.expires_on, e.member_name, e.member_id)
      FROM (
        SELECT expiry.*,
          (
            SELECT log.recorded_at
            FROM public.gym_reminder_logs log
            WHERE log.site_id = p_site_id AND log.owner_id = v_owner
              AND log.membership_id = expiry.membership_id
            ORDER BY log.recorded_at DESC, log.id DESC
            LIMIT 1
          ) AS latest_reminder_at
        FROM public.gym_membership_expiry_readonly(p_site_id, 'expired', 5, 0) expiry
      ) e
    ), '[]'::jsonb),
    'financial', (
      SELECT pg_catalog.to_jsonb(f)
      FROM public.gym_dashboard_financial_summary_readonly(p_site_id) f
      LIMIT 1
    )
  )
  INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_dashboard_bootstrap(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_dashboard_bootstrap(uuid) TO authenticated;
