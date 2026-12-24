-- Return the latest owner-recorded reminder timestamp for a bounded set of memberships.
-- This read-only owner-scoped function remains available for expired subscriptions.
CREATE OR REPLACE FUNCTION public.gym_latest_reminder_metadata_readonly(
  p_site_id uuid,
  p_membership_ids uuid[]
)
RETURNS TABLE (membership_id uuid, recorded_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_site_id IS NULL OR p_membership_ids IS NULL
    OR pg_catalog.cardinality(p_membership_ids) NOT BETWEEN 1 AND 100
    OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_membership_ids) AS ids(id) WHERE id IS NULL)
  THEN
    RAISE EXCEPTION 'Invalid membership list' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = p_site_id AND s.user_id = v_owner
      AND s.template_id = 'tpl_gym_membership_manager_v1'
  ) THEN
    RAISE EXCEPTION 'Gym workspace unavailable' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT DISTINCT ON (logs.membership_id) logs.membership_id, logs.recorded_at
  FROM public.gym_reminder_logs logs
  JOIN public.gym_memberships memberships
    ON memberships.id = logs.membership_id AND memberships.site_id = p_site_id
  WHERE logs.site_id = p_site_id AND logs.owner_id = v_owner
    AND logs.membership_id = ANY (p_membership_ids)
  ORDER BY logs.membership_id, logs.recorded_at DESC, logs.id DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.gym_latest_reminder_metadata_readonly(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_latest_reminder_metadata_readonly(uuid, uuid[]) TO authenticated;
