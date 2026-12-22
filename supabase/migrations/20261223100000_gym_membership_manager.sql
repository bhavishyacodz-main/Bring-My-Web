-- Gym Membership Manager: owner-only, tenant-isolated membership records.
-- This migration is additive. It does not modify website billing or publishing tables.
CREATE TABLE public.gym_profiles (
  site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gym_name text NOT NULL CHECK (char_length(btrim(gym_name)) BETWEEN 2 AND 100),
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^\+?[1-9][0-9]{7,14}$'),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 254),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 160),
  public_registration_day date,
  public_registration_count integer NOT NULL DEFAULT 0 CHECK (public_registration_count BETWEEN 0 AND 50),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gym_profiles_site_owner_unique UNIQUE (site_id, owner_id)
);

CREATE TABLE public.gym_membership_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  duration_months integer NOT NULL CHECK (duration_months BETWEEN 1 AND 36),
  price_inr integer NOT NULL CHECK (price_inr BETWEEN 1 AND 10000000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id, owner_id),
  UNIQUE (site_id, name)
);

CREATE TABLE public.gym_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^\+?[1-9][0-9]{7,14}$'),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 254),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 160),
  whatsapp_consent boolean NOT NULL DEFAULT false,
  whatsapp_consent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id, owner_id),
  CHECK ((whatsapp_consent AND whatsapp_consent_at IS NOT NULL) OR (NOT whatsapp_consent AND whatsapp_consent_at IS NULL))
);

CREATE TABLE public.gym_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  amount_inr integer NOT NULL CHECK (amount_inr BETWEEN 1 AND 10000000),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'upi', 'bank', 'other')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'pending')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  requested_starts_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  FOREIGN KEY (member_id, site_id, owner_id) REFERENCES public.gym_members(id, site_id, owner_id),
  FOREIGN KEY (plan_id, site_id, owner_id) REFERENCES public.gym_membership_plans(id, site_id, owner_id),
  UNIQUE (id, site_id, owner_id),
  CHECK ((status = 'paid' AND paid_at IS NOT NULL) OR (status = 'pending' AND paid_at IS NULL))
);

CREATE TABLE public.gym_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  payment_id uuid NOT NULL UNIQUE,
  starts_on date NOT NULL,
  expires_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id, owner_id),
  FOREIGN KEY (member_id, site_id, owner_id) REFERENCES public.gym_members(id, site_id, owner_id),
  FOREIGN KEY (plan_id, site_id, owner_id) REFERENCES public.gym_membership_plans(id, site_id, owner_id),
  FOREIGN KEY (payment_id, site_id, owner_id) REFERENCES public.gym_payments(id, site_id, owner_id),
  CHECK (expires_on >= starts_on)
);

CREATE TABLE public.gym_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  reminder_type text NOT NULL CHECK (reminder_type IN ('7_day', '3_day', '1_day', 'expired')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id, site_id, owner_id) REFERENCES public.gym_members(id, site_id, owner_id),
  FOREIGN KEY (membership_id, site_id, owner_id) REFERENCES public.gym_memberships(id, site_id, owner_id),
  UNIQUE (membership_id, reminder_type)
);

CREATE UNIQUE INDEX gym_members_site_phone_unique ON public.gym_members(site_id, whatsapp_number);
CREATE INDEX gym_members_site_created_idx ON public.gym_members(site_id, created_at DESC);
CREATE INDEX gym_payments_site_status_created_idx ON public.gym_payments(site_id, status, created_at DESC);
CREATE INDEX gym_memberships_site_expiry_idx ON public.gym_memberships(site_id, expires_on DESC);
CREATE INDEX gym_reminder_logs_site_recorded_idx ON public.gym_reminder_logs(site_id, recorded_at DESC);

ALTER TABLE public.gym_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_reminder_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY gym_profiles_owner_all ON public.gym_profiles
  FOR ALL TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e
      ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = gym_profiles.site_id AND s.user_id = (SELECT auth.uid())
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e
      ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = gym_profiles.site_id AND s.user_id = (SELECT auth.uid())
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ));

CREATE POLICY gym_plans_owner_all ON public.gym_membership_plans
  FOR ALL TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e
      ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = gym_membership_plans.site_id AND s.user_id = (SELECT auth.uid())
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e
      ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = gym_membership_plans.site_id AND s.user_id = (SELECT auth.uid())
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ));

CREATE POLICY gym_members_owner_all ON public.gym_members
  FOR ALL TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e
      ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = gym_members.site_id AND s.user_id = (SELECT auth.uid())
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s JOIN public.site_publish_entitlements e
      ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = gym_members.site_id AND s.user_id = (SELECT auth.uid())
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ));

CREATE POLICY gym_payments_owner_read ON public.gym_payments
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));

CREATE POLICY gym_memberships_owner_read ON public.gym_memberships
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));

CREATE POLICY gym_reminders_owner_read ON public.gym_reminder_logs
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));

REVOKE ALL ON public.gym_profiles, public.gym_membership_plans, public.gym_members,
  public.gym_payments, public.gym_memberships, public.gym_reminder_logs FROM anon, PUBLIC;
GRANT SELECT ON public.gym_profiles, public.gym_membership_plans, public.gym_members TO authenticated;
GRANT INSERT (site_id, owner_id, gym_name, whatsapp_number, email, location) ON public.gym_profiles TO authenticated;
GRANT UPDATE (site_id, owner_id, gym_name, whatsapp_number, email, location, updated_at) ON public.gym_profiles TO authenticated;
GRANT INSERT, DELETE ON public.gym_membership_plans TO authenticated;
GRANT UPDATE (is_active, updated_at) ON public.gym_membership_plans TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.gym_members TO authenticated;
GRANT SELECT ON public.gym_payments, public.gym_memberships, public.gym_reminder_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.gym_assert_owner_access(p_site_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR p_site_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sites s
    JOIN public.site_publish_entitlements e ON e.site_id = s.id AND e.owner_id = s.user_id
    WHERE s.id = p_site_id AND s.user_id = v_owner
      AND s.template_id = 'tpl_gym_membership_manager_v1'
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ) THEN
    RAISE EXCEPTION 'Active Gym Manager access is required' USING ERRCODE = '42501';
  END IF;
  RETURN v_owner;
END;
$$;
REVOKE ALL ON FUNCTION public.gym_assert_owner_access(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.gym_apply_paid_payment(
  p_payment_id uuid,
  p_starts_on date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_payment public.gym_payments%ROWTYPE;
  v_latest_expiry date;
  v_start date;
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
  IF EXISTS (SELECT 1 FROM public.gym_memberships WHERE payment_id = p_payment_id) THEN
    SELECT id INTO v_membership_id FROM public.gym_memberships WHERE payment_id = p_payment_id;
    RETURN v_membership_id;
  END IF;
  SELECT p.duration_months INTO v_months FROM public.gym_membership_plans p
    WHERE p.id = v_payment.plan_id AND p.site_id = v_payment.site_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  SELECT max(m.expires_on) INTO v_latest_expiry
  FROM public.gym_memberships m
  WHERE m.member_id = v_payment.member_id AND m.site_id = v_payment.site_id;
  v_start := COALESCE(p_starts_on, v_payment.requested_starts_on,
    CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END);
  INSERT INTO public.gym_memberships(site_id, owner_id, member_id, plan_id, payment_id, starts_on, expires_on)
  VALUES (
    v_payment.site_id, v_payment.owner_id, v_payment.member_id, v_payment.plan_id, v_payment.id,
    v_start, ((v_start + pg_catalog.make_interval(months => v_months))::date - 1)
  ) RETURNING id INTO v_membership_id;
  RETURN v_membership_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gym_apply_paid_payment(uuid,date) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gym_record_payment(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_payment_method text,
  p_status text,
  p_starts_on date DEFAULT NULL,
  p_note text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_owner uuid; v_amount integer; v_payment_id uuid;
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  IF p_payment_method NOT IN ('cash', 'upi', 'bank', 'other')
    OR p_status NOT IN ('paid', 'pending')
    OR char_length(COALESCE(p_note, '')) > 300 THEN
    RAISE EXCEPTION 'Invalid payment details' USING ERRCODE = '22023';
  END IF;
  SELECT price_inr INTO v_amount FROM public.gym_membership_plans
    WHERE id = p_plan_id AND site_id = p_site_id AND owner_id = v_owner AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.gym_members WHERE id = p_member_id AND site_id = p_site_id AND owner_id = v_owner) THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.gym_payments(site_id, owner_id, member_id, plan_id, amount_inr, payment_method, status, note, requested_starts_on, paid_at)
  VALUES (p_site_id, v_owner, p_member_id, p_plan_id, v_amount, p_payment_method, p_status, COALESCE(p_note, ''), p_starts_on,
    CASE WHEN p_status = 'paid' THEN pg_catalog.now() ELSE NULL END)
  RETURNING id INTO v_payment_id;
  IF p_status = 'paid' THEN PERFORM public.gym_apply_paid_payment(v_payment_id, p_starts_on); END IF;
  RETURN v_payment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.gym_confirm_payment(p_payment_id uuid, p_starts_on date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_payment public.gym_payments%ROWTYPE; v_membership_id uuid;
BEGIN
  SELECT * INTO v_payment FROM public.gym_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.gym_assert_owner_access(v_payment.site_id);
  IF v_payment.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
  IF v_payment.status = 'pending' THEN
    UPDATE public.gym_payments SET status = 'paid', paid_at = pg_catalog.now() WHERE id = p_payment_id;
  END IF;
  v_membership_id := public.gym_apply_paid_payment(p_payment_id, p_starts_on);
  RETURN v_membership_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.gym_log_reminder(p_member_id uuid, p_reminder_type text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_member public.gym_members%ROWTYPE; v_membership public.gym_memberships%ROWTYPE; v_log_id uuid; v_days integer;
BEGIN
  IF p_reminder_type NOT IN ('7_day', '3_day', '1_day', 'expired') THEN
    RAISE EXCEPTION 'Invalid reminder type' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_member FROM public.gym_members WHERE id = p_member_id AND owner_id = auth.uid();
  IF NOT FOUND OR NOT v_member.whatsapp_consent THEN
    RAISE EXCEPTION 'Member has not consented to WhatsApp reminders' USING ERRCODE = '42501';
  END IF;
  PERFORM public.gym_assert_owner_access(v_member.site_id);
  SELECT * INTO v_membership FROM public.gym_memberships
    WHERE member_id = p_member_id AND site_id = v_member.site_id
    ORDER BY expires_on DESC, created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership not found' USING ERRCODE = 'P0002'; END IF;
  v_days := v_membership.expires_on - (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  IF NOT ((p_reminder_type = '7_day' AND v_days BETWEEN 6 AND 7)
    OR (p_reminder_type = '3_day' AND v_days BETWEEN 2 AND 3)
    OR (p_reminder_type = '1_day' AND v_days BETWEEN 0 AND 1)
    OR (p_reminder_type = 'expired' AND v_days < 0)) THEN
    RAISE EXCEPTION 'This reminder is not due today' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.gym_reminder_logs(site_id, owner_id, member_id, membership_id, reminder_type)
  VALUES (v_member.site_id, v_member.owner_id, v_member.id, v_membership.id, p_reminder_type)
  ON CONFLICT (membership_id, reminder_type) DO NOTHING
  RETURNING id INTO v_log_id;
  IF v_log_id IS NULL THEN
    SELECT id INTO v_log_id FROM public.gym_reminder_logs WHERE membership_id = v_membership.id AND reminder_type = p_reminder_type;
  END IF;
  RETURN v_log_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gym_confirm_payment(uuid,date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gym_log_reminder(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gym_confirm_payment(uuid,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gym_log_reminder(uuid,text) TO authenticated;


CREATE OR REPLACE FUNCTION public.gym_dashboard_summary(p_site_id uuid)
RETURNS TABLE(total_members bigint, active_members bigint, expiring_soon bigint, expired bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_owner uuid := auth.uid(); v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  PERFORM public.gym_assert_owner_access(p_site_id);
  RETURN QUERY
  WITH latest_memberships AS (
    SELECT DISTINCT ON (gm.member_id) gm.member_id, gm.starts_on, gm.expires_on
    FROM public.gym_memberships gm
    WHERE gm.site_id = p_site_id AND gm.owner_id = v_owner
    ORDER BY gm.member_id,
      CASE
        WHEN gm.starts_on <= v_today AND gm.expires_on >= v_today THEN 0
        WHEN gm.starts_on > v_today THEN 1
        ELSE 2
      END,
      CASE WHEN gm.starts_on > v_today THEN gm.starts_on END ASC,
      gm.expires_on DESC, gm.created_at DESC
  )
  SELECT
    (SELECT pg_catalog.count(*) FROM public.gym_members m0 WHERE m0.site_id = p_site_id AND m0.owner_id = v_owner),
    pg_catalog.count(*) FILTER (WHERE lm.starts_on <= v_today AND lm.expires_on >= v_today),
    pg_catalog.count(*) FILTER (WHERE lm.starts_on <= v_today AND lm.expires_on BETWEEN v_today AND v_today + 7),
    pg_catalog.count(*) FILTER (WHERE lm.expires_on < v_today)
  FROM public.gym_members m
  LEFT JOIN latest_memberships lm ON lm.member_id = m.id
  WHERE m.site_id = p_site_id AND m.owner_id = v_owner;
END;
$$;

REVOKE ALL ON FUNCTION public.gym_dashboard_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_dashboard_summary(uuid) TO authenticated;

-- Public QR registration exposes only a safe gym name/location projection and
-- inserts a member after explicit WhatsApp consent. A per-gym daily cap limits abuse.
CREATE OR REPLACE FUNCTION public.gym_get_public_profile(p_site_id uuid)
RETURNS TABLE(gym_name text, location text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.gym_name, p.location
  FROM public.gym_profiles p
  JOIN public.sites s ON s.id = p.site_id AND s.user_id = p.owner_id
  JOIN public.site_publish_entitlements e ON e.site_id = s.id AND e.owner_id = s.user_id
  WHERE p.site_id = p_site_id AND s.template_id = 'tpl_gym_membership_manager_v1'
    AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.gym_public_register_member(
  p_site_id uuid, p_name text, p_whatsapp text, p_email text, p_location text, p_whatsapp_consent boolean
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_profile public.gym_profiles%ROWTYPE; v_inserted integer; v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF p_site_id IS NULL OR p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 100
    OR p_whatsapp IS NULL OR p_whatsapp !~ '^\+?[1-9][0-9]{7,14}$'
    OR p_email IS NULL OR char_length(btrim(p_email)) NOT BETWEEN 3 AND 254
    OR p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
    OR p_location IS NULL OR char_length(btrim(p_location)) NOT BETWEEN 2 AND 160
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Complete all required fields and consent to WhatsApp reminders' USING ERRCODE = '22023';
  END IF;
  SELECT p.* INTO v_profile
  FROM public.gym_profiles p
  JOIN public.sites s ON s.id = p.site_id AND s.user_id = p.owner_id
  JOIN public.site_publish_entitlements e ON e.site_id = s.id AND e.owner_id = s.user_id
  WHERE p.site_id = p_site_id AND s.template_id = 'tpl_gym_membership_manager_v1'
    AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002'; END IF;

  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 50 THEN
    RAISE EXCEPTION 'Registration is temporarily full for today. Please contact the gym.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.gym_members(site_id, owner_id, name, whatsapp_number, email, location, whatsapp_consent, whatsapp_consent_at)
  VALUES (p_site_id, v_profile.owner_id, btrim(p_name), p_whatsapp, lower(btrim(p_email)), btrim(p_location), p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END)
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

REVOKE ALL ON FUNCTION public.gym_get_public_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_get_public_profile(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
