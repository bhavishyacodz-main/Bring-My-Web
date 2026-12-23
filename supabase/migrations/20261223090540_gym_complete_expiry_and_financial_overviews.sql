-- Complete, owner-scoped Gym dashboard data must not be limited to the first
-- 50 recently created members or payments.
CREATE OR REPLACE FUNCTION public.gym_membership_expiry_readonly(
  p_site_id uuid,
  p_status text,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  member_id uuid,
  member_name text,
  whatsapp_number text,
  email text,
  location text,
  whatsapp_consent boolean,
  member_created_at timestamptz,
  membership_id uuid,
  plan_id uuid,
  payment_id uuid,
  starts_on date,
  expires_on date,
  membership_created_at timestamptz,
  days_remaining integer,
  total_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL
     OR p_status IS NULL OR p_status NOT IN ('expiring', 'expired')
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000 THEN
    RAISE EXCEPTION 'Invalid Gym expiry query' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = p_site_id AND s.user_id = v_owner
      AND s.template_id = 'tpl_gym_membership_manager_v1'
  ) THEN
    RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  WITH latest_memberships AS (
    SELECT DISTINCT ON (gm.member_id)
      gm.member_id, gm.id, gm.plan_id, gm.payment_id,
      gm.starts_on, gm.expires_on, gm.created_at
    FROM public.gym_memberships gm
    WHERE gm.site_id = p_site_id AND gm.owner_id = v_owner
    ORDER BY gm.member_id,
      CASE
        WHEN gm.starts_on <= v_today AND gm.expires_on >= v_today THEN 0
        WHEN gm.starts_on > v_today THEN 1
        ELSE 2
      END,
      CASE WHEN gm.starts_on > v_today THEN gm.starts_on END ASC,
      gm.expires_on DESC,
      gm.created_at DESC
  ),
  eligible AS (
    SELECT
      m.id AS member_id, m.name AS member_name, m.whatsapp_number,
      m.email, m.location, m.whatsapp_consent, m.created_at AS member_created_at,
      lm.id AS membership_id, lm.plan_id, lm.payment_id,
      lm.starts_on, lm.expires_on, lm.created_at AS membership_created_at,
      (lm.expires_on - v_today)::integer AS days_remaining
    FROM public.gym_members m
    JOIN latest_memberships lm ON lm.member_id = m.id
    WHERE m.site_id = p_site_id AND m.owner_id = v_owner
      AND (
        (p_status = 'expiring'
          AND lm.starts_on <= v_today
          AND lm.expires_on BETWEEN v_today AND v_today + 7)
        OR
        (p_status = 'expired' AND lm.expires_on < v_today)
      )
  )
  SELECT e.member_id, e.member_name, e.whatsapp_number, e.email, e.location,
    e.whatsapp_consent, e.member_created_at, e.membership_id, e.plan_id,
    e.payment_id, e.starts_on, e.expires_on, e.membership_created_at,
    e.days_remaining, pg_catalog.count(*) OVER ()
  FROM eligible e
  ORDER BY e.expires_on ASC, e.member_name ASC, e.member_id ASC
  LIMIT p_limit OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_membership_expiry_readonly(uuid, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_membership_expiry_readonly(uuid, text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.gym_dashboard_financial_summary_readonly(p_site_id uuid)
RETURNS TABLE (
  paid_total_inr bigint,
  paid_count bigint,
  pending_count bigint,
  total_payment_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = p_site_id AND s.user_id = v_owner
      AND s.template_id = 'tpl_gym_membership_manager_v1'
  ) THEN
    RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(pg_catalog.sum(p.amount_inr) FILTER (WHERE p.status = 'paid'), 0)::bigint,
    pg_catalog.count(*) FILTER (WHERE p.status = 'paid'),
    pg_catalog.count(*) FILTER (WHERE p.status = 'pending'),
    pg_catalog.count(*)
  FROM public.gym_payments p
  WHERE p.site_id = p_site_id AND p.owner_id = v_owner;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_dashboard_financial_summary_readonly(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_dashboard_financial_summary_readonly(uuid) TO authenticated;
