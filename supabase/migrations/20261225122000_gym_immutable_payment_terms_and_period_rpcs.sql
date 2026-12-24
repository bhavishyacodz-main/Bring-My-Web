-- Immutable Gym purchase terms and server-authoritative payment-period RPCs.
-- A pending payment keeps the price and duration selected when it was created,
-- even if the owner later disables or edits the corresponding plan.

ALTER TABLE public.gym_payments
  ADD COLUMN IF NOT EXISTS plan_name_snapshot text,
  ADD COLUMN IF NOT EXISTS duration_months_snapshot integer;

UPDATE public.gym_payments payment
SET plan_name_snapshot = plan.name,
    duration_months_snapshot = plan.duration_months
FROM public.gym_membership_plans plan
WHERE plan.id = payment.plan_id
  AND plan.site_id = payment.site_id
  AND (payment.plan_name_snapshot IS NULL OR payment.duration_months_snapshot IS NULL);

ALTER TABLE public.gym_payments
  ALTER COLUMN plan_name_snapshot SET NOT NULL,
  ALTER COLUMN duration_months_snapshot SET NOT NULL;

ALTER TABLE public.gym_payments
  DROP CONSTRAINT IF EXISTS gym_payments_duration_months_snapshot_check;
ALTER TABLE public.gym_payments
  ADD CONSTRAINT gym_payments_duration_months_snapshot_check
  CHECK (duration_months_snapshot BETWEEN 1 AND 36);

-- Preview either a new purchase from the current active plan, or a pending
-- payment using the immutable terms captured when that payment was recorded.
CREATE OR REPLACE FUNCTION public.gym_preview_payment_period(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_starts_on date DEFAULT NULL,
  p_payment_id uuid DEFAULT NULL
)
RETURNS TABLE (
  starts_on date,
  expires_on date,
  amount_inr integer,
  duration_months integer,
  current_expires_on date
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := public.gym_assert_owner_access(p_site_id);
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_amount integer;
  v_months integer;
  v_start date;
  v_end date;
  v_latest_expiry date;
  v_payment public.gym_payments%ROWTYPE;
BEGIN
  IF p_member_id IS NULL OR p_plan_id IS NULL THEN
    RAISE EXCEPTION 'A member and plan are required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.gym_members member
    WHERE member.id = p_member_id AND member.site_id = p_site_id AND member.owner_id = v_owner
  ) THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_payment_id IS NOT NULL THEN
    SELECT * INTO v_payment
    FROM public.gym_payments payment
    WHERE payment.id = p_payment_id
      AND payment.site_id = p_site_id
      AND payment.owner_id = v_owner
      AND payment.member_id = p_member_id
      AND payment.plan_id = p_plan_id
      AND payment.status = 'pending';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pending payment not found' USING ERRCODE = 'P0002';
    END IF;
    v_amount := v_payment.amount_inr;
    v_months := v_payment.duration_months_snapshot;
  ELSE
    SELECT plan.price_inr, plan.duration_months
    INTO v_amount, v_months
    FROM public.gym_membership_plans plan
    WHERE plan.id = p_plan_id
      AND plan.site_id = p_site_id
      AND plan.owner_id = v_owner
      AND plan.is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  SELECT pg_catalog.max(membership.expires_on)
  INTO v_latest_expiry
  FROM public.gym_memberships membership
  WHERE membership.site_id = p_site_id
    AND membership.owner_id = v_owner
    AND membership.member_id = p_member_id;

  v_start := COALESCE(
    p_starts_on,
    CASE WHEN p_payment_id IS NOT NULL THEN v_payment.requested_starts_on END,
    CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END
  );
  v_end := ((v_start + pg_catalog.make_interval(months => v_months))::date - 1);

  IF EXISTS (
    SELECT 1 FROM public.gym_memberships membership
    WHERE membership.site_id = p_site_id
      AND membership.owner_id = v_owner
      AND membership.member_id = p_member_id
      AND pg_catalog.daterange(membership.starts_on, membership.expires_on + 1, '[)')
          && pg_catalog.daterange(v_start, v_end + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'The selected membership dates overlap an existing membership'
      USING ERRCODE = '23P01';
  END IF;

  RETURN QUERY SELECT v_start, v_end, v_amount, v_months, v_latest_expiry;
END;
$function$;

-- Pending manual payments also snapshot plan terms. Repeated requests with the
-- same idempotency key return the original record only when all terms match.
CREATE OR REPLACE FUNCTION public.gym_record_payment(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_payment_method text,
  p_status text,
  p_starts_on date DEFAULT NULL,
  p_note text DEFAULT '',
  p_idempotency_key uuid DEFAULT NULL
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
BEGIN
  IF p_idempotency_key IS NULL
     OR p_status <> 'pending'
     OR p_payment_method NOT IN ('cash', 'upi', 'bank', 'other')
     OR pg_catalog.char_length(COALESCE(p_note, '')) > 300 THEN
    RAISE EXCEPTION 'Invalid pending payment details' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_site_id::text || ':' || v_owner::text || ':' || p_idempotency_key::text, 0)
  );
  v_fingerprint := pg_catalog.md5(pg_catalog.concat_ws('|', p_site_id::text, p_member_id::text,
    p_plan_id::text, p_payment_method, p_status, COALESCE(p_starts_on::text, ''), COALESCE(p_note, '')));

  SELECT payment.id, payment.request_fingerprint
  INTO v_payment_id, v_existing_fingerprint
  FROM public.gym_payments payment
  WHERE payment.site_id = p_site_id
    AND payment.owner_id = v_owner
    AND payment.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN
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
    AND plan.owner_id = v_owner AND plan.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO public.gym_payments(
    site_id, owner_id, member_id, plan_id, amount_inr, payment_method, status,
    note, requested_starts_on, paid_at, idempotency_key, request_fingerprint,
    plan_name_snapshot, duration_months_snapshot
  )
  VALUES (
    p_site_id, v_owner, p_member_id, p_plan_id, v_amount, p_payment_method, 'pending',
    COALESCE(p_note, ''), p_starts_on, NULL, p_idempotency_key, v_fingerprint,
    v_plan_name, v_months
  )
  RETURNING id INTO v_payment_id;

  RETURN v_payment_id;
END;
$function$;

-- A paid record and its membership are committed in one transaction. The
-- browser's preview is only an expectation; the database recalculates all terms.
CREATE OR REPLACE FUNCTION public.gym_record_payment_with_period(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_payment_method text,
  p_starts_on date,
  p_note text,
  p_idempotency_key uuid,
  p_expected_starts_on date,
  p_expected_expires_on date,
  p_expected_amount_inr integer
)
RETURNS TABLE (
  payment_id uuid,
  membership_id uuid,
  starts_on date,
  expires_on date,
  amount_inr integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := public.gym_assert_owner_access(p_site_id);
  v_amount integer;
  v_plan_name text;
  v_months integer;
  v_start date;
  v_end date;
  v_latest_expiry date;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_payment_id uuid;
  v_membership_id uuid;
  v_fingerprint text;
  v_existing_fingerprint text;
BEGIN
  IF p_member_id IS NULL OR p_plan_id IS NULL OR p_idempotency_key IS NULL
     OR p_payment_method NOT IN ('cash', 'upi', 'bank', 'other')
     OR pg_catalog.char_length(COALESCE(p_note, '')) > 300
     OR p_expected_starts_on IS NULL OR p_expected_expires_on IS NULL
     OR p_expected_amount_inr IS NULL THEN
    RAISE EXCEPTION 'Invalid paid payment details' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_site_id::text || ':' || v_owner::text || ':' || p_idempotency_key::text, 0)
  );
  v_fingerprint := pg_catalog.md5(pg_catalog.concat_ws('|', p_site_id::text, p_member_id::text,
    p_plan_id::text, p_payment_method, 'paid', COALESCE(p_starts_on::text, ''),
    COALESCE(p_note, ''), p_expected_starts_on::text, p_expected_expires_on::text,
    p_expected_amount_inr::text));

  SELECT payment.id, payment.request_fingerprint
  INTO v_payment_id, v_existing_fingerprint
  FROM public.gym_payments payment
  WHERE payment.site_id = p_site_id
    AND payment.owner_id = v_owner
    AND payment.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN
      RAISE EXCEPTION 'This payment request key was already used for different details' USING ERRCODE = '22023';
    END IF;
    SELECT membership.id, membership.starts_on, membership.expires_on
    INTO v_membership_id, v_start, v_end
    FROM public.gym_memberships membership
    WHERE membership.payment_id = v_payment_id
      AND membership.site_id = p_site_id
      AND membership.owner_id = v_owner;
    IF NOT FOUND THEN RAISE EXCEPTION 'The original payment has no confirmed membership' USING ERRCODE = '40001'; END IF;
    SELECT payment.amount_inr INTO v_amount FROM public.gym_payments payment WHERE payment.id = v_payment_id;
    RETURN QUERY SELECT v_payment_id, v_membership_id, v_start, v_end, v_amount;
    RETURN;
  END IF;

  PERFORM 1 FROM public.gym_members member
  WHERE member.id = p_member_id AND member.site_id = p_site_id AND member.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  SELECT plan.price_inr, plan.name, plan.duration_months
  INTO v_amount, v_plan_name, v_months
  FROM public.gym_membership_plans plan
  WHERE plan.id = p_plan_id AND plan.site_id = p_site_id
    AND plan.owner_id = v_owner AND plan.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  SELECT pg_catalog.max(membership.expires_on)
  INTO v_latest_expiry
  FROM public.gym_memberships membership
  WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
    AND membership.member_id = p_member_id;

  v_start := COALESCE(p_starts_on,
    CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END);
  v_end := ((v_start + pg_catalog.make_interval(months => v_months))::date - 1);

  IF v_start <> p_expected_starts_on OR v_end <> p_expected_expires_on
     OR v_amount <> p_expected_amount_inr THEN
    RAISE EXCEPTION 'The plan price or membership dates changed. Preview again before recording payment'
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
    p_site_id, v_owner, p_member_id, p_plan_id, v_amount, p_payment_method, 'paid',
    COALESCE(p_note, ''), v_start, pg_catalog.now(), p_idempotency_key, v_fingerprint,
    v_plan_name, v_months
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.gym_memberships(
    site_id, owner_id, member_id, plan_id, payment_id, starts_on, expires_on
  )
  VALUES (p_site_id, v_owner, p_member_id, p_plan_id, v_payment_id, v_start, v_end)
  RETURNING id INTO v_membership_id;

  RETURN QUERY SELECT v_payment_id, v_membership_id, v_start, v_end, v_amount;
END;
$function$;

-- Confirm a pending payment from its original snapshot, not today's plan values.
CREATE OR REPLACE FUNCTION public.gym_confirm_payment_with_period(
  p_site_id uuid,
  p_payment_id uuid,
  p_starts_on date,
  p_expected_starts_on date,
  p_expected_expires_on date,
  p_expected_amount_inr integer
)
RETURNS TABLE (
  membership_id uuid,
  starts_on date,
  expires_on date,
  amount_inr integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := public.gym_assert_owner_access(p_site_id);
  v_payment public.gym_payments%ROWTYPE;
  v_latest_expiry date;
  v_start date;
  v_end date;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_membership_id uuid;
BEGIN
  IF p_payment_id IS NULL OR p_expected_starts_on IS NULL
     OR p_expected_expires_on IS NULL OR p_expected_amount_inr IS NULL THEN
    RAISE EXCEPTION 'Invalid payment confirmation details' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.gym_payments payment
  WHERE payment.id = p_payment_id AND payment.site_id = p_site_id
    AND payment.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;

  IF v_payment.status = 'paid' THEN
    SELECT membership.id, membership.starts_on, membership.expires_on
    INTO v_membership_id, v_start, v_end
    FROM public.gym_memberships membership
    WHERE membership.payment_id = p_payment_id
      AND membership.site_id = p_site_id AND membership.owner_id = v_owner;
    IF NOT FOUND OR v_start <> p_expected_starts_on OR v_end <> p_expected_expires_on
       OR v_payment.amount_inr <> p_expected_amount_inr THEN
      RAISE EXCEPTION 'The existing payment does not match the confirmation details' USING ERRCODE = '40001';
    END IF;
    RETURN QUERY SELECT v_membership_id, v_start, v_end, v_payment.amount_inr;
    RETURN;
  END IF;

  IF v_payment.status <> 'pending' OR v_payment.duration_months_snapshot NOT BETWEEN 1 AND 36
     OR v_payment.amount_inr <> p_expected_amount_inr THEN
    RAISE EXCEPTION 'The pending payment terms cannot be confirmed' USING ERRCODE = '40001';
  END IF;

  PERFORM 1 FROM public.gym_members member
  WHERE member.id = v_payment.member_id AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  SELECT pg_catalog.max(membership.expires_on)
  INTO v_latest_expiry
  FROM public.gym_memberships membership
  WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
    AND membership.member_id = v_payment.member_id;

  v_start := COALESCE(p_starts_on, v_payment.requested_starts_on,
    CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END);
  v_end := ((v_start + pg_catalog.make_interval(months => v_payment.duration_months_snapshot))::date - 1);

  IF v_start <> p_expected_starts_on OR v_end <> p_expected_expires_on THEN
    RAISE EXCEPTION 'Membership dates changed. Preview the pending payment again'
      USING ERRCODE = '40001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gym_memberships membership
    WHERE membership.site_id = p_site_id AND membership.owner_id = v_owner
      AND membership.member_id = v_payment.member_id
      AND pg_catalog.daterange(membership.starts_on, membership.expires_on + 1, '[)')
          && pg_catalog.daterange(v_start, v_end + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'The selected membership dates overlap an existing membership'
      USING ERRCODE = '23P01';
  END IF;

  UPDATE public.gym_payments
  SET status = 'paid', paid_at = pg_catalog.now()
  WHERE id = p_payment_id AND site_id = p_site_id AND owner_id = v_owner
    AND status = 'pending';

  INSERT INTO public.gym_memberships(
    site_id, owner_id, member_id, plan_id, payment_id, starts_on, expires_on
  )
  VALUES (
    p_site_id, v_owner, v_payment.member_id, v_payment.plan_id, p_payment_id, v_start, v_end
  )
  RETURNING id INTO v_membership_id;

  RETURN QUERY SELECT v_membership_id, v_start, v_end, v_payment.amount_inr;
END;
$function$;

-- Site context is part of the cancellation RPC contract, not inferred from a
-- payment ID supplied by the browser.
CREATE OR REPLACE FUNCTION public.gym_cancel_pending_payment(p_site_id uuid, p_payment_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := public.gym_assert_owner_access(p_site_id);
  v_payment public.gym_payments%ROWTYPE;
BEGIN
  IF p_payment_id IS NULL THEN
    RAISE EXCEPTION 'Payment identifier is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.gym_payments payment
  WHERE payment.id = p_payment_id AND payment.site_id = p_site_id
    AND payment.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
  IF v_payment.status = 'cancelled' THEN RETURN true; END IF;
  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending payments can be cancelled' USING ERRCODE = '22023';
  END IF;

  UPDATE public.gym_payments
  SET status = 'cancelled', cancelled_at = pg_catalog.now()
  WHERE id = p_payment_id AND site_id = p_site_id AND owner_id = v_owner
    AND status = 'pending';
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_preview_payment_period(uuid, uuid, uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_preview_payment_period(uuid, uuid, uuid, date, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.gym_record_payment(uuid, uuid, uuid, text, text, date, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment(uuid, uuid, uuid, text, text, date, text, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.gym_record_payment_with_period(uuid, uuid, uuid, text, date, text, uuid, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment_with_period(uuid, uuid, uuid, text, date, text, uuid, date, date, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.gym_confirm_payment_with_period(uuid, uuid, date, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_confirm_payment_with_period(uuid, uuid, date, date, date, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.gym_cancel_pending_payment(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_cancel_pending_payment(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_cancel_pending_payment(uuid, uuid) TO authenticated;

-- Disable legacy overloads that lack the site-scoped request context or amount snapshot.
-- The application uses only the newer signatures defined above.
REVOKE ALL ON FUNCTION public.gym_preview_payment_period(uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_record_payment_with_period(uuid, uuid, uuid, text, date, text, uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_confirm_payment_with_period(uuid, date, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_cancel_pending_payment(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gym_confirm_payment(uuid, date) FROM PUBLIC, anon, authenticated;
