-- Require the amount shown in the owner's preview when creating pending payments.
-- The old 8-argument entry point is revoked by dropping it, so callers cannot bypass
-- the expected-price contract through PostgREST.
DROP FUNCTION IF EXISTS public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid);
DROP FUNCTION IF EXISTS public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid,integer);

CREATE FUNCTION public.gym_record_payment(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_payment_method text,
  p_status text,
  p_starts_on date,
  p_note text,
  p_idempotency_key uuid,
  p_expected_amount_inr integer,
  p_expected_starts_on date,
  p_expected_expires_on date,
  p_expected_duration_months integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := public.gym_assert_owner_access(p_site_id);
  v_amount integer;
  v_plan_name text;
  v_months integer;
  v_payment_id uuid;
  v_fingerprint text;
  v_existing_fingerprint text;
  v_existing_amount integer;
  v_legacy_fingerprint text;
  v_existing_duration integer;
  v_existing_requested_start date;
  v_latest_expiry date;
  v_start date;
  v_end date;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF p_site_id IS NULL OR p_member_id IS NULL OR p_plan_id IS NULL
     OR p_idempotency_key IS NULL OR p_expected_amount_inr IS NULL
     OR p_expected_amount_inr NOT BETWEEN 1 AND 10000000
     OR p_expected_starts_on IS NULL OR p_expected_expires_on IS NULL
     OR p_expected_expires_on < p_expected_starts_on
     OR p_expected_duration_months IS NULL OR p_expected_duration_months NOT BETWEEN 1 AND 36
     OR p_status IS DISTINCT FROM 'pending'
     OR p_payment_method IS NULL OR p_payment_method NOT IN ('cash', 'upi', 'bank', 'other')
     OR pg_catalog.char_length(COALESCE(p_note, '')) > 300 THEN
    RAISE EXCEPTION 'Invalid pending payment details' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_site_id::text || ':' || v_owner::text || ':' || p_idempotency_key::text, 0)
  );
  v_fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.jsonb_build_array(p_site_id, p_member_id, p_plan_id, p_payment_method,
      p_status, p_starts_on, COALESCE(p_note, ''), p_expected_amount_inr,
      p_expected_starts_on, p_expected_expires_on, p_expected_duration_months)::text, 'UTF8'
  )), 'hex');

  v_legacy_fingerprint := pg_catalog.md5(pg_catalog.concat_ws('|', p_site_id::text, p_member_id::text,
    p_plan_id::text, p_payment_method, p_status, COALESCE(p_starts_on::text, ''), COALESCE(p_note, '')));
  SELECT payment.id, payment.request_fingerprint, payment.amount_inr,
    payment.duration_months_snapshot, payment.requested_starts_on
  INTO v_payment_id, v_existing_fingerprint, v_existing_amount,
    v_existing_duration, v_existing_requested_start
  FROM public.gym_payments payment
  WHERE payment.site_id = p_site_id
    AND payment.owner_id = v_owner
    AND payment.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF (v_existing_fingerprint IS DISTINCT FROM v_fingerprint
        AND v_existing_fingerprint IS DISTINCT FROM v_legacy_fingerprint)
       OR v_existing_amount IS DISTINCT FROM p_expected_amount_inr
       OR v_existing_duration IS DISTINCT FROM p_expected_duration_months
       OR (v_existing_fingerprint IS DISTINCT FROM v_fingerprint
           AND v_existing_requested_start IS DISTINCT FROM p_starts_on) THEN
      RAISE EXCEPTION 'This payment request key was already used for different details' USING ERRCODE = '22023';
    END IF;
    RETURN v_payment_id;
  END IF;

  PERFORM 1 FROM public.gym_members member
  WHERE member.id = p_member_id AND member.site_id = p_site_id AND member.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  SELECT plan.price_inr, plan.name, plan.duration_months
  INTO v_amount, v_plan_name, v_months
  FROM public.gym_membership_plans plan
  WHERE plan.id = p_plan_id AND plan.site_id = p_site_id
    AND plan.owner_id = v_owner AND plan.is_active
  FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  IF v_amount <> p_expected_amount_inr OR v_months <> p_expected_duration_months THEN
    RAISE EXCEPTION 'The plan price or duration changed. Preview again before recording the pending payment'
      USING ERRCODE = '40001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gym_payments existing
    WHERE existing.site_id = p_site_id AND existing.owner_id = v_owner
      AND existing.member_id = p_member_id AND existing.plan_id = p_plan_id
      AND existing.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A pending payment already exists for this member and plan. Confirm or cancel it before creating another.'
      USING ERRCODE = '23505';
  END IF;

  SELECT pg_catalog.max(membership.expires_on) INTO v_latest_expiry
  FROM public.gym_memberships membership
  WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
    AND membership.member_id = p_member_id;
  v_start := COALESCE(p_starts_on, CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END);
  v_end := ((v_start + pg_catalog.make_interval(months => v_months))::date - 1);
  IF v_start <> p_expected_starts_on OR v_end <> p_expected_expires_on THEN
    RAISE EXCEPTION 'Membership dates changed. Preview again before recording the pending payment'
      USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.gym_memberships membership
    WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
      AND membership.member_id = p_member_id
      AND pg_catalog.daterange(membership.starts_on, membership.expires_on + 1, '[)')
          && pg_catalog.daterange(v_start, v_end + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'The selected membership dates overlap an existing membership'
      USING ERRCODE = '23P01';
  END IF;

  INSERT INTO public.gym_payments(
    site_id, owner_id, member_id, plan_id, amount_inr, payment_method, status,
    note, requested_starts_on, paid_at, idempotency_key, request_fingerprint,
    plan_name_snapshot, duration_months_snapshot
  )
  VALUES (
    p_site_id, v_owner, p_member_id, p_plan_id, v_amount, p_payment_method, 'pending',
    COALESCE(p_note, ''), v_start, NULL, p_idempotency_key, v_fingerprint,
    v_plan_name, v_months
  )
  RETURNING id INTO v_payment_id;

  RETURN v_payment_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid,integer,date,date,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid,integer,date,date,integer) TO authenticated;
