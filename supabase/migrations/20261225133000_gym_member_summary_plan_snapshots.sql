-- Extend the complete owner-scoped member summary with immutable membership terms.
DROP FUNCTION IF EXISTS public.gym_member_latest_memberships_readonly(uuid, uuid[]);

CREATE FUNCTION public.gym_member_latest_memberships_readonly(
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
  membership_count bigint,
  plan_name_snapshot text,
  duration_months_snapshot integer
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
     OR p_member_ids IS NULL
     OR pg_catalog.cardinality(p_member_ids) NOT BETWEEN 1 AND 100
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_member_ids) AS ids(id) WHERE id IS NULL) THEN
    RAISE EXCEPTION 'Invalid Gym member summary request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites site
    WHERE site.id = p_site_id AND site.user_id = v_owner
      AND site.template_id = 'tpl_gym_membership_manager_v1'
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.unnest(p_member_ids) AS ids(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.gym_members member
      WHERE member.id = ids.id AND member.site_id = p_site_id AND member.owner_id = v_owner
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
    SELECT DISTINCT ON (membership.member_id)
      membership.member_id, membership.id, membership.plan_id,
      membership.starts_on, membership.expires_on, membership.created_at,
      membership.plan_name_snapshot, membership.duration_months_snapshot
    FROM public.gym_memberships membership
    JOIN requested request ON request.member_id = membership.member_id
    WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
    ORDER BY membership.member_id,
      CASE
        WHEN membership.starts_on <= v_today AND membership.expires_on >= v_today THEN 0
        WHEN membership.starts_on > v_today THEN 1
        ELSE 2
      END,
      CASE WHEN membership.starts_on > v_today THEN membership.starts_on END ASC,
      membership.expires_on DESC, membership.created_at DESC, membership.id DESC
  ),
  counts AS (
    SELECT membership.member_id, pg_catalog.count(*)::bigint AS membership_count
    FROM public.gym_memberships membership
    JOIN requested request ON request.member_id = membership.member_id
    WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
    GROUP BY membership.member_id
  )
  SELECT request.member_id, latest.id, latest.plan_id, latest.starts_on, latest.expires_on,
    latest.created_at, COALESCE(counts.membership_count, 0),
    latest.plan_name_snapshot, latest.duration_months_snapshot
  FROM requested request
  LEFT JOIN latest ON latest.member_id = request.member_id
  LEFT JOIN counts ON counts.member_id = request.member_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_member_latest_memberships_readonly(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_member_latest_memberships_readonly(uuid, uuid[]) TO authenticated;
