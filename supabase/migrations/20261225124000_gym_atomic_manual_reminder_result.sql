-- Return the owner-recorded reminder row from the same transaction that writes it.
-- This removes the follow-up metadata query and makes ambiguous HTTP retries safe.
DROP FUNCTION IF EXISTS public.gym_log_manual_reminder(uuid, uuid, uuid, uuid);

CREATE FUNCTION public.gym_log_manual_reminder(
  p_site_id uuid,
  p_member_id uuid,
  p_membership_id uuid,
  p_idempotency_key uuid
)
RETURNS TABLE (
  id uuid,
  member_id uuid,
  membership_id uuid,
  reminder_type text,
  recorded_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_member public.gym_members%ROWTYPE;
  v_membership public.gym_memberships%ROWTYPE;
  v_effective_membership_id uuid;
  v_days integer;
  v_log_id uuid;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL OR p_member_id IS NULL
     OR p_membership_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'A valid owner, site, member, membership and request key are required'
      USING ERRCODE = '22023';
  END IF;

  PERFORM public.gym_assert_owner_access(p_site_id);

  SELECT * INTO v_member
  FROM public.gym_members
  WHERE id = p_member_id AND site_id = p_site_id AND owner_id = v_owner
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT log.id INTO v_log_id
  FROM public.gym_reminder_logs log
  WHERE log.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.gym_reminder_logs log
      WHERE log.id = v_log_id AND log.site_id = p_site_id AND log.owner_id = v_owner
        AND log.member_id = p_member_id AND log.membership_id = p_membership_id
    ) THEN
      RAISE EXCEPTION 'The request key was already used for another reminder'
        USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT log.id, log.member_id, log.membership_id, log.reminder_type, log.recorded_at
    FROM public.gym_reminder_logs log
    WHERE log.id = v_log_id;
    RETURN;
  END IF;

  IF v_member.whatsapp_consent IS NOT TRUE THEN
    RAISE EXCEPTION 'Member has not consented to WhatsApp reminders' USING ERRCODE = '42501';
  END IF;

  SELECT gm.id INTO v_effective_membership_id
  FROM public.gym_memberships gm
  WHERE gm.member_id = p_member_id AND gm.site_id = p_site_id
    AND gm.starts_on <= v_today
  ORDER BY
    CASE WHEN gm.expires_on >= v_today THEN 0 ELSE 1 END,
    gm.expires_on DESC, gm.created_at DESC, gm.id DESC
  LIMIT 1;

  IF v_effective_membership_id IS NULL OR v_effective_membership_id <> p_membership_id THEN
    RAISE EXCEPTION 'The selected membership is no longer current. Refresh the renewal list.'
      USING ERRCODE = '40001';
  END IF;

  SELECT * INTO v_membership
  FROM public.gym_memberships
  WHERE id = p_membership_id AND member_id = p_member_id AND site_id = p_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership is unavailable' USING ERRCODE = 'P0002';
  END IF;

  v_days := v_membership.expires_on - v_today;
  IF v_days > 7 THEN
    RAISE EXCEPTION 'Manual renewal reminders are available within seven days of expiry'
      USING ERRCODE = '22023';
  END IF;

  -- A confirmed future renewal means the member has already renewed.
  -- Do not send an expiry reminder for the superseded current period, even
  -- when that current period has not expired yet.
  IF EXISTS (
    SELECT 1 FROM public.gym_memberships gm
    WHERE gm.member_id = p_member_id AND gm.site_id = p_site_id
      AND gm.starts_on > v_today
  ) THEN
    RAISE EXCEPTION 'A future renewal is already scheduled' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gym_reminder_logs (
    site_id, owner_id, member_id, membership_id, reminder_type, idempotency_key
  )
  VALUES (p_site_id, v_owner, p_member_id, p_membership_id, 'manual', p_idempotency_key)
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING gym_reminder_logs.id INTO v_log_id;

  IF v_log_id IS NULL THEN
    SELECT log.id INTO v_log_id
    FROM public.gym_reminder_logs log
    WHERE log.idempotency_key = p_idempotency_key
      AND log.site_id = p_site_id AND log.owner_id = v_owner
      AND log.member_id = p_member_id AND log.membership_id = p_membership_id;
    IF v_log_id IS NULL THEN
      RAISE EXCEPTION 'The request key was already used for another reminder'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN QUERY
  SELECT log.id, log.member_id, log.membership_id, log.reminder_type, log.recorded_at
  FROM public.gym_reminder_logs log
  WHERE log.id = v_log_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_log_manual_reminder(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_log_manual_reminder(uuid, uuid, uuid, uuid) TO authenticated;
