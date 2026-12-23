-- Reconcile the Gym reminder RPC after the original 24:00 migration timestamp was skipped
-- by the hosted migration runner. Keep this replacement idempotent and preserve the
-- owner, consent, active-membership, and reminder-date checks.

CREATE OR REPLACE FUNCTION public.gym_log_reminder(p_member_id uuid, p_reminder_type text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_member public.gym_members%ROWTYPE;
  v_membership public.gym_memberships%ROWTYPE;
  v_log_id uuid;
  v_days integer;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF p_reminder_type IS NULL OR p_reminder_type NOT IN ('7_day', '3_day', '1_day', 'expired') THEN
    RAISE EXCEPTION 'Invalid reminder type' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member
  FROM public.gym_members
  WHERE id = p_member_id AND owner_id = auth.uid();

  IF NOT FOUND OR NOT v_member.whatsapp_consent THEN
    RAISE EXCEPTION 'Member has not consented to WhatsApp reminders' USING ERRCODE = '42501';
  END IF;

  PERFORM public.gym_assert_owner_access(v_member.site_id);

  IF p_reminder_type = 'expired' AND EXISTS (
    SELECT 1 FROM public.gym_memberships
    WHERE member_id = p_member_id AND site_id = v_member.site_id AND starts_on > v_today
  ) THEN
    RAISE EXCEPTION 'A future renewal is already scheduled' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_membership
  FROM public.gym_memberships
  WHERE member_id = p_member_id AND site_id = v_member.site_id AND starts_on <= v_today
  ORDER BY
    CASE WHEN expires_on >= v_today THEN 0 ELSE 1 END,
    expires_on DESC,
    created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No current or expired membership found' USING ERRCODE = 'P0002';
  END IF;

  v_days := v_membership.expires_on - v_today;
  IF NOT (
    (p_reminder_type = '7_day' AND v_days BETWEEN 6 AND 7)
    OR (p_reminder_type = '3_day' AND v_days BETWEEN 2 AND 3)
    OR (p_reminder_type = '1_day' AND v_days BETWEEN 0 AND 1)
    OR (p_reminder_type = 'expired' AND v_days < 0)
  ) THEN
    RAISE EXCEPTION 'This reminder is not due today' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gym_reminder_logs(site_id, owner_id, member_id, membership_id, reminder_type)
  VALUES (v_member.site_id, v_member.owner_id, v_member.id, v_membership.id, p_reminder_type)
  ON CONFLICT (membership_id, reminder_type)
  DO UPDATE SET recorded_at = EXCLUDED.recorded_at
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$function$;
