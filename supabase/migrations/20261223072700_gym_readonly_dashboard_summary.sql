-- Read-only aggregate access remains available after Gym Manager entitlement expiry.
CREATE OR REPLACE FUNCTION public.gym_dashboard_summary_readonly(p_site_id uuid)
RETURNS TABLE(total_members bigint, active_members bigint, expiring_soon bigint, expired bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_owner uuid := auth.uid(); v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF v_owner IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=v_owner
      AND s.template_id='tpl_gym_membership_manager_v1'
  ) THEN RAISE EXCEPTION 'Gym workspace not found' USING ERRCODE='P0002'; END IF;
  RETURN QUERY
  WITH latest_memberships AS (
    SELECT DISTINCT ON (gm.member_id) gm.member_id,gm.starts_on,gm.expires_on
    FROM public.gym_memberships gm
    WHERE gm.site_id=p_site_id AND gm.owner_id=v_owner
    ORDER BY gm.member_id,
      CASE WHEN gm.starts_on<=v_today AND gm.expires_on>=v_today THEN 0
        WHEN gm.starts_on>v_today THEN 1 ELSE 2 END,
      CASE WHEN gm.starts_on>v_today THEN gm.starts_on END ASC,
      gm.expires_on DESC,gm.created_at DESC
  )
  SELECT
    (SELECT pg_catalog.count(*) FROM public.gym_members m0 WHERE m0.site_id=p_site_id AND m0.owner_id=v_owner),
    pg_catalog.count(*) FILTER (WHERE lm.starts_on<=v_today AND lm.expires_on>=v_today),
    pg_catalog.count(*) FILTER (WHERE lm.starts_on<=v_today AND lm.expires_on BETWEEN v_today AND v_today+7),
    pg_catalog.count(*) FILTER (WHERE lm.expires_on<v_today)
  FROM public.gym_members m
  LEFT JOIN latest_memberships lm ON lm.member_id=m.id
  WHERE m.site_id=p_site_id AND m.owner_id=v_owner;
END;
$$;
REVOKE ALL ON FUNCTION public.gym_dashboard_summary_readonly(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gym_dashboard_summary_readonly(uuid) TO authenticated;
