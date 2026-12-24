-- Keep historical reminder categories readable while allowing the new generic manual type.
ALTER TABLE public.gym_reminder_logs
  DROP CONSTRAINT IF EXISTS gym_reminder_logs_reminder_type_check;
ALTER TABLE public.gym_reminder_logs
  ADD CONSTRAINT gym_reminder_logs_reminder_type_check
  CHECK (reminder_type IN ('7_day', '3_day', '1_day', 'expired', 'manual'));

-- Allow owner-initiated WhatsApp renewal reminders on any day in the seven-day window.
-- This replaces the former fixed 7/3/1-day schedule. It records an owner action only;
-- it never sends a WhatsApp message.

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
  IF p_reminder_type IS DISTINCT FROM 'manual' THEN
    RAISE EXCEPTION 'Only manual renewal reminders are supported' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member
  FROM public.gym_members
  WHERE id = p_member_id AND owner_id = auth.uid();

  IF NOT FOUND OR NOT v_member.whatsapp_consent THEN
    RAISE EXCEPTION 'Member has not consented to WhatsApp reminders' USING ERRCODE = '42501';
  END IF;

  PERFORM public.gym_assert_owner_access(v_member.site_id);

  SELECT * INTO v_membership
  FROM public.gym_memberships
  WHERE member_id = p_member_id
    AND site_id = v_member.site_id
    AND starts_on <= v_today
  ORDER BY
    CASE WHEN expires_on >= v_today THEN 0 ELSE 1 END,
    expires_on DESC,
    created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No current or expired membership found' USING ERRCODE = 'P0002';
  END IF;

  v_days := v_membership.expires_on - v_today;

  IF v_days > 7 THEN
    RAISE EXCEPTION 'Manual renewal reminders are available within seven days of expiry' USING ERRCODE = '22023';
  END IF;

  IF v_days < 0 AND EXISTS (
    SELECT 1 FROM public.gym_memberships
    WHERE member_id = p_member_id
      AND site_id = v_member.site_id
      AND starts_on > v_today
  ) THEN
    RAISE EXCEPTION 'A future renewal is already scheduled' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gym_reminder_logs(site_id, owner_id, member_id, membership_id, reminder_type)
  VALUES (v_member.site_id, v_member.owner_id, v_member.id, v_membership.id, 'manual')
  ON CONFLICT (membership_id, reminder_type)
  DO UPDATE SET recorded_at = EXCLUDED.recorded_at
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$function$;
