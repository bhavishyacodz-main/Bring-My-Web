-- Return one authoritative effective membership per requested member, independent of
-- the paginated renewal-history collection. This keeps the member list correct even
-- when a gym has more than 50 (or 1,000) historical memberships.
CREATE OR REPLACE FUNCTION public.gym_member_latest_memberships_readonly(
  p_site_id uuid,
  p_member_ids uuid[]
)
RETURNS TABLE (
  member_id uuid,
  membership_id uuid,
  plan_id uuid,
  starts_on date,
  expires_on date,
  created_at timestamptz,
  membership_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL
     OR p_member_ids IS NULL
     OR pg_catalog.cardinality(p_member_ids) NOT BETWEEN 1 AND 100
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_member_ids) AS ids(id) WHERE id IS NULL) THEN
    RAISE EXCEPTION 'Invalid Gym member summary request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = p_site_id AND s.user_id = v_owner
      AND s.template_id = 'tpl_gym_membership_manager_v1'
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.unnest(p_member_ids) AS ids(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.gym_members m
      WHERE m.id = ids.id AND m.site_id = p_site_id AND m.owner_id = v_owner
    )
  ) THEN
    RAISE EXCEPTION 'Gym member records are unavailable' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH requested AS (
    SELECT DISTINCT ids.id AS member_id
    FROM pg_catalog.unnest(p_member_ids) AS ids(id)
  ),
  latest AS (
    SELECT DISTINCT ON (gm.member_id)
      gm.member_id, gm.id, gm.plan_id, gm.starts_on, gm.expires_on, gm.created_at
    FROM public.gym_memberships gm
    JOIN requested r ON r.member_id = gm.member_id
    WHERE gm.site_id = p_site_id AND gm.owner_id = v_owner
    ORDER BY gm.member_id,
      CASE
        WHEN gm.starts_on <= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
          AND gm.expires_on >= (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date THEN 0
        WHEN gm.starts_on > (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date THEN 1
        ELSE 2
      END,
      CASE WHEN gm.starts_on > (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
        THEN gm.starts_on END ASC,
      gm.expires_on DESC,
      gm.created_at DESC
  ),
  counts AS (
    SELECT gm.member_id, pg_catalog.count(*)::bigint AS membership_count
    FROM public.gym_memberships gm
    JOIN requested r ON r.member_id = gm.member_id
    WHERE gm.site_id = p_site_id AND gm.owner_id = v_owner
    GROUP BY gm.member_id
  )
  SELECT r.member_id, l.id, l.plan_id, l.starts_on, l.expires_on, l.created_at,
    COALESCE(c.membership_count, 0)
  FROM requested r
  LEFT JOIN latest l ON l.member_id = r.member_id
  LEFT JOIN counts c ON c.member_id = r.member_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_member_latest_memberships_readonly(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_member_latest_memberships_readonly(uuid, uuid[]) TO authenticated;
