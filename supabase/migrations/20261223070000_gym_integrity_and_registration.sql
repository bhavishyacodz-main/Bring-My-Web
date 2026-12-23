-- Gym Manager integrity hardening: idempotent payments, serialized renewals,
-- published-only registration, optional consent, and atomic workspace setup.

ALTER TABLE public.gym_payments
  ADD COLUMN IF NOT EXISTS idempotency_key uuid,
  ADD COLUMN IF NOT EXISTS request_fingerprint text;

CREATE UNIQUE INDEX IF NOT EXISTS gym_payments_idempotency_unique
  ON public.gym_payments(site_id, owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.gym_membership_plans
  DROP CONSTRAINT IF EXISTS gym_membership_plans_site_id_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS gym_membership_plans_active_name_unique
  ON public.gym_membership_plans(site_id, lower(btrim(name)))
  WHERE is_active;

CREATE OR REPLACE FUNCTION public.gym_apply_paid_payment(
  p_payment_id uuid,
  p_starts_on date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_payment public.gym_payments%ROWTYPE;
  v_member_owner uuid;
  v_latest_expiry date;
  v_start date;
  v_end date;
  v_months integer;
  v_membership_id uuid;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  SELECT * INTO v_payment FROM public.gym_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
  IF v_payment.status <> 'paid' THEN RAISE EXCEPTION 'Payment must be confirmed before activation' USING ERRCODE = '42501'; END IF;
  PERFORM public.gym_assert_owner_access(v_payment.site_id);
  IF v_payment.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
  END IF;

  -- Serialize all renewal calculations for this member, even when two distinct
  -- payment rows are confirmed concurrently.
  SELECT owner_id INTO v_member_owner
  FROM public.gym_members
  WHERE id = v_payment.member_id AND site_id = v_payment.site_id
  FOR UPDATE;
  IF NOT FOUND OR v_member_owner IS DISTINCT FROM v_payment.owner_id THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.gym_memberships WHERE payment_id = p_payment_id) THEN
    SELECT id INTO v_membership_id FROM public.gym_memberships WHERE payment_id = p_payment_id;
    RETURN v_membership_id;
  END IF;

  SELECT p.duration_months INTO v_months
  FROM public.gym_membership_plans p
  WHERE p.id = v_payment.plan_id AND p.site_id = v_payment.site_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  SELECT max(m.expires_on) INTO v_latest_expiry
  FROM public.gym_memberships m
  WHERE m.member_id = v_payment.member_id AND m.site_id = v_payment.site_id;

  v_start := COALESCE(p_starts_on, v_payment.requested_starts_on,
    CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END);
  v_end := ((v_start + pg_catalog.make_interval(months => v_months))::date - 1);

  IF EXISTS (
    SELECT 1 FROM public.gym_memberships m
    WHERE m.member_id = v_payment.member_id AND m.site_id = v_payment.site_id
      AND daterange(m.starts_on, m.expires_on + 1, '[)') && daterange(v_start, v_end + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'The selected membership dates overlap an existing membership. Choose a start date after the current membership.' USING ERRCODE = '23P01';
  END IF;

  INSERT INTO public.gym_memberships(site_id, owner_id, member_id, plan_id, payment_id, starts_on, expires_on)
  VALUES (v_payment.site_id, v_payment.owner_id, v_payment.member_id, v_payment.plan_id, v_payment.id, v_start, v_end)
  RETURNING id INTO v_membership_id;
  RETURN v_membership_id;
END;
$$;

DROP FUNCTION IF EXISTS public.gym_record_payment(uuid,uuid,uuid,text,text,date,text);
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_owner uuid;
  v_amount integer;
  v_payment_id uuid;
  v_fingerprint text;
  v_existing_fingerprint text;
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'A payment request key is required' USING ERRCODE = '22023';
  END IF;
  IF p_payment_method NOT IN ('cash', 'upi', 'bank', 'other')
    OR p_status NOT IN ('paid', 'pending')
    OR char_length(COALESCE(p_note, '')) > 300 THEN
    RAISE EXCEPTION 'Invalid payment details' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_site_id::text || ':' || v_owner::text || ':' || p_idempotency_key::text, 0));
  v_fingerprint := pg_catalog.md5(pg_catalog.concat_ws('|', p_site_id::text, p_member_id::text, p_plan_id::text,
    p_payment_method, p_status, COALESCE(p_starts_on::text, ''), COALESCE(p_note, '')));

  SELECT id, request_fingerprint INTO v_payment_id, v_existing_fingerprint
  FROM public.gym_payments
  WHERE site_id = p_site_id AND owner_id = v_owner AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN
      RAISE EXCEPTION 'This payment request key was already used for different details' USING ERRCODE = '22023';
    END IF;
    RETURN v_payment_id;
  END IF;

  -- Lock member before reading membership expiry so simultaneous distinct
  -- payments for one member cannot create overlapping renewal periods.
  PERFORM 1 FROM public.gym_members
  WHERE id = p_member_id AND site_id = p_site_id AND owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  SELECT price_inr INTO v_amount FROM public.gym_membership_plans
  WHERE id = p_plan_id AND site_id = p_site_id AND owner_id = v_owner AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO public.gym_payments(site_id, owner_id, member_id, plan_id, amount_inr, payment_method,
    status, note, requested_starts_on, paid_at, idempotency_key, request_fingerprint)
  VALUES (p_site_id, v_owner, p_member_id, p_plan_id, v_amount, p_payment_method,
    p_status, COALESCE(p_note, ''), p_starts_on,
    CASE WHEN p_status = 'paid' THEN pg_catalog.now() ELSE NULL END,
    p_idempotency_key, v_fingerprint)
  RETURNING id INTO v_payment_id;

  IF p_status = 'paid' THEN
    PERFORM public.gym_apply_paid_payment(v_payment_id, p_starts_on);
  END IF;
  RETURN v_payment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.gym_get_public_profile(p_site_id uuid)
RETURNS TABLE(gym_name text, location text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.gym_name, p.location
  FROM public.gym_profiles p
  JOIN public.sites s ON s.id = p.site_id AND s.user_id = p.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = s.id AND publication.publication_version = s.published_version
  JOIN public.site_publish_entitlements e ON e.site_id = s.id AND e.owner_id = s.user_id
  WHERE p.site_id = p_site_id
    AND s.template_id = 'tpl_gym_membership_manager_v1'
    AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
    AND NOT public.is_site_deletion_pending(s.id)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.gym_public_register_member(
  p_site_id uuid, p_name text, p_whatsapp text, p_email text, p_location text, p_whatsapp_consent boolean
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_profile public.gym_profiles%ROWTYPE;
  v_inserted integer;
  v_phone text;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  v_phone := CASE WHEN p_whatsapp IS NULL THEN NULL
    WHEN pg_catalog.length(regexp_replace(p_whatsapp, '\D', '', 'g')) = 10
      THEN '+91' || regexp_replace(p_whatsapp, '\D', '', 'g')
    ELSE '+' || regexp_replace(p_whatsapp, '\D', '', 'g') END;
  IF p_site_id IS NULL OR p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 100
    OR v_phone IS NULL OR v_phone !~ '^\+[1-9][0-9]{7,14}$'
    OR p_email IS NULL OR char_length(btrim(p_email)) NOT BETWEEN 3 AND 254
    OR p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
    OR p_location IS NULL OR char_length(btrim(p_location)) NOT BETWEEN 2 AND 160
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Complete all required fields. WhatsApp reminders are optional.' USING ERRCODE = '22023';
  END IF;

  SELECT p.* INTO v_profile
  FROM public.gym_profiles p
  JOIN public.sites s ON s.id = p.site_id AND s.user_id = p.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = s.id AND publication.publication_version = s.published_version
  JOIN public.site_publish_entitlements e ON e.site_id = s.id AND e.owner_id = s.user_id
  WHERE p.site_id = p_site_id
    AND s.template_id = 'tpl_gym_membership_manager_v1'
    AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
    AND NOT public.is_site_deletion_pending(s.id)
  FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002'; END IF;

  -- A high ceiling protects the platform while avoiding one small gym-wide
  -- allowance that unrelated visitors can exhaust.
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RAISE EXCEPTION 'Registration is temporarily full for today. Please contact the gym.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.gym_members(site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at)
  VALUES (p_site_id, v_profile.owner_id, btrim(p_name), v_phone, lower(btrim(p_email)), btrim(p_location),
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END)
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RAISE EXCEPTION 'This WhatsApp number is already registered with this gym' USING ERRCODE = '23505';
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.gym_setup_workspace(
  p_site_id uuid, p_gym_name text, p_whatsapp_number text, p_email text, p_location text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_owner uuid;
  v_phone text;
  v_profile public.gym_profiles%ROWTYPE;
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  v_phone := CASE WHEN pg_catalog.length(regexp_replace(p_whatsapp_number, '\D', '', 'g')) = 10
    THEN '+91' || regexp_replace(p_whatsapp_number, '\D', '', 'g')
    ELSE '+' || regexp_replace(p_whatsapp_number, '\D', '', 'g') END;
  IF p_gym_name IS NULL OR char_length(btrim(p_gym_name)) NOT BETWEEN 2 AND 100
    OR v_phone !~ '^\+[1-9][0-9]{7,14}$'
    OR p_email IS NULL OR p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
    OR p_location IS NULL OR char_length(btrim(p_location)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'Enter valid gym details' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gym_profiles(site_id, owner_id, gym_name, whatsapp_number, email, location)
  VALUES (p_site_id, v_owner, btrim(p_gym_name), v_phone, lower(btrim(p_email)), btrim(p_location))
  ON CONFLICT (site_id) DO UPDATE SET
    gym_name = EXCLUDED.gym_name, whatsapp_number = EXCLUDED.whatsapp_number,
    email = EXCLUDED.email, location = EXCLUDED.location, updated_at = pg_catalog.now()
  RETURNING * INTO v_profile;

  INSERT INTO public.gym_membership_plans(site_id, owner_id, name, duration_months, price_inr, is_active)
  VALUES
    (p_site_id, v_owner, 'Monthly', 1, 1500, true),
    (p_site_id, v_owner, 'Quarterly', 3, 4000, true),
    (p_site_id, v_owner, 'Yearly', 12, 14000, true)
  ON CONFLICT DO NOTHING;

  RETURN pg_catalog.to_jsonb(v_profile);
END;
$$;

REVOKE ALL ON FUNCTION public.gym_setup_workspace(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_setup_workspace(uuid,text,text,text,text) TO authenticated;
