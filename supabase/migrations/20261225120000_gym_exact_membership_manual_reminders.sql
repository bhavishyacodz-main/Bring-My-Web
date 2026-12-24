-- Bind every owner-recorded manual reminder to one exact membership.
-- A fresh idempotency key permits a later legitimate reminder; retries of the
-- same request return the original activity row.
ALTER TABLE public.gym_reminder_logs
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;

CREATE UNIQUE INDEX IF NOT EXISTS gym_reminder_logs_idempotency_key_unique
  ON public.gym_reminder_logs (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- The previous marker allowed only one row per membership/type and therefore
-- prevented a later legitimate manual reminder. Remove that exact uniqueness
-- rule; retries are now protected by idempotency_key instead.
DO $migration$
DECLARE
  v_constraint record;
  v_index record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.gym_reminder_logs'::regclass
      AND contype = 'u'
      AND pg_catalog.pg_get_constraintdef(oid) = 'UNIQUE (membership_id, reminder_type)'
  LOOP
    EXECUTE pg_catalog.format(
      'ALTER TABLE public.gym_reminder_logs DROP CONSTRAINT %I',
      v_constraint.conname
    );
  END LOOP;

  FOR v_index IN
    SELECT idx.relname
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_catalog.pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_catalog.pg_namespace ns ON ns.oid = tbl.relnamespace
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'gym_reminder_logs'
      AND i.indisunique
      AND NOT i.indisprimary
      AND pg_catalog.pg_get_indexdef(i.indexrelid) ~
        '^CREATE UNIQUE INDEX .* ON public\\.gym_reminder_logs USING btree \\(membership_id, reminder_type\\)
CREATE OR REPLACE FUNCTION public.gym_log_manual_reminder(
  p_site_id uuid,
  p_member_id uuid,
  p_membership_id uuid,
  p_idempotency_key uuid
)
RETURNS uuid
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

  IF v_member.whatsapp_consent IS NOT TRUE THEN
    RAISE EXCEPTION 'Member has not consented to WhatsApp reminders' USING ERRCODE = '42501';
  END IF;

  SELECT gm.id INTO v_effective_membership_id
  FROM public.gym_memberships gm
  WHERE gm.member_id = p_member_id
    AND gm.site_id = p_site_id
    AND gm.starts_on <= v_today
  ORDER BY
    CASE WHEN gm.expires_on >= v_today THEN 0 ELSE 1 END,
    gm.expires_on DESC,
    gm.created_at DESC,
    gm.id DESC
  LIMIT 1;

  IF v_effective_membership_id IS NULL OR v_effective_membership_id <> p_membership_id THEN
    RAISE EXCEPTION 'The selected membership is no longer current. Refresh the renewal list.'
      USING ERRCODE = '40001';
  END IF;

  SELECT * INTO v_membership
  FROM public.gym_memberships
  WHERE id = p_membership_id
    AND member_id = p_member_id
    AND site_id = p_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership is unavailable' USING ERRCODE = 'P0002';
  END IF;

  v_days := v_membership.expires_on - v_today;
  IF v_days > 7 THEN
    RAISE EXCEPTION 'Manual renewal reminders are available within seven days of expiry'
      USING ERRCODE = '22023';
  END IF;

  IF v_days < 0 AND EXISTS (
    SELECT 1
    FROM public.gym_memberships gm
    WHERE gm.member_id = p_member_id
      AND gm.site_id = p_site_id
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
  RETURNING id INTO v_log_id;

  IF v_log_id IS NULL THEN
    SELECT id INTO v_log_id
    FROM public.gym_reminder_logs
    WHERE idempotency_key = p_idempotency_key
      AND site_id = p_site_id
      AND owner_id = v_owner
      AND member_id = p_member_id
      AND membership_id = p_membership_id;

    IF v_log_id IS NULL THEN
      RAISE EXCEPTION 'The request key was already used for another reminder'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN v_log_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_log_manual_reminder(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_log_manual_reminder(uuid, uuid, uuid, uuid) TO authenticated;

-- The old member-only RPC cannot safely identify which renewal the owner acted on.
REVOKE ALL ON FUNCTION public.gym_log_reminder(uuid, text) FROM PUBLIC, anon, authenticated;

  LOOP
    EXECUTE pg_catalog.format('DROP INDEX public.%I', v_index.relname);
  END LOOP;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.gym_log_manual_reminder(
  p_site_id uuid,
  p_member_id uuid,
  p_membership_id uuid,
  p_idempotency_key uuid
)
RETURNS uuid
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

  IF v_member.whatsapp_consent IS NOT TRUE THEN
    RAISE EXCEPTION 'Member has not consented to WhatsApp reminders' USING ERRCODE = '42501';
  END IF;

  SELECT gm.id INTO v_effective_membership_id
  FROM public.gym_memberships gm
  WHERE gm.member_id = p_member_id
    AND gm.site_id = p_site_id
    AND gm.starts_on <= v_today
  ORDER BY
    CASE WHEN gm.expires_on >= v_today THEN 0 ELSE 1 END,
    gm.expires_on DESC,
    gm.created_at DESC,
    gm.id DESC
  LIMIT 1;

  IF v_effective_membership_id IS NULL OR v_effective_membership_id <> p_membership_id THEN
    RAISE EXCEPTION 'The selected membership is no longer current. Refresh the renewal list.'
      USING ERRCODE = '40001';
  END IF;

  SELECT * INTO v_membership
  FROM public.gym_memberships
  WHERE id = p_membership_id
    AND member_id = p_member_id
    AND site_id = p_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership is unavailable' USING ERRCODE = 'P0002';
  END IF;

  v_days := v_membership.expires_on - v_today;
  IF v_days > 7 THEN
    RAISE EXCEPTION 'Manual renewal reminders are available within seven days of expiry'
      USING ERRCODE = '22023';
  END IF;

  IF v_days < 0 AND EXISTS (
    SELECT 1
    FROM public.gym_memberships gm
    WHERE gm.member_id = p_member_id
      AND gm.site_id = p_site_id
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
  RETURNING id INTO v_log_id;

  IF v_log_id IS NULL THEN
    SELECT id INTO v_log_id
    FROM public.gym_reminder_logs
    WHERE idempotency_key = p_idempotency_key
      AND site_id = p_site_id
      AND owner_id = v_owner
      AND member_id = p_member_id
      AND membership_id = p_membership_id;

    IF v_log_id IS NULL THEN
      RAISE EXCEPTION 'The request key was already used for another reminder'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN v_log_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_log_manual_reminder(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_log_manual_reminder(uuid, uuid, uuid, uuid) TO authenticated;

-- The old member-only RPC cannot safely identify which renewal the owner acted on.
REVOKE ALL ON FUNCTION public.gym_log_reminder(uuid, text) FROM PUBLIC, anon, authenticated;
