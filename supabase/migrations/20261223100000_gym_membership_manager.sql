-- Gym Membership Manager: owner-only, tenant-isolated membership records.
-- This migration is additive. It does not modify website billing or publishing tables.
CREATE TABLE public.gym_profiles (
  site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gym_name text NOT NULL CHECK (char_length(btrim(gym_name)) BETWEEN 2 AND 100),
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^\\+?[1-9][0-9]{7,14}$'),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 254),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gym_profiles_site_owner_unique UNIQUE (site_id, owner_id)
);

CREATE TABLE public.gym_membership_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  duration_months integer NOT NULL CHECK (duration_months IN (1, 3, 12)),
  price_inr integer NOT NULL CHECK (price_inr BETWEEN 1 AND 10000000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, site_id, owner_id)
);

CREATE TABLE public.gym_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^\\+?[1-9][0-9]{7,14}$'),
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
  FOREIGN KEY (membership_id) REFERENCES public.gym_memberships(id)
);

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
    SELECT 1 FROM public.sites s WHERE s.id = site_id AND s.user_id = (SELECT auth.uid())
  ))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_id AND s.user_id = (SELECT auth.uid())
  ));

CREATE POLICY gym_plans_owner_all ON public.gym_membership_plans
  FOR ALL TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_id AND s.user_id = (SELECT auth.uid())
  ))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_id AND s.user_id = (SELECT auth.uid())
  ));

CREATE POLICY gym_members_owner_all ON public.gym_members
  FOR ALL TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_id AND s.user_id = (SELECT auth.uid())
  ))
  WITH CHECK (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site_id AND s.user_id = (SELECT auth.uid())
  ));

CREATE POLICY gym_payments_owner_read ON public.gym_payments
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));

CREATE POLICY gym_memberships_owner_read ON public.gym_memberships
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));

CREATE POLICY gym_reminders_owner_read ON public.gym_reminder_logs
  FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));

REVOKE ALL ON public.gym_profiles, public.gym_membership_plans, public.gym_members,
  public.gym_payments, public.gym_memberships, public.gym_reminder_logs FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gym_profiles, public.gym_membership_plans, public.gym_members TO authenticated;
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
    WHERE p.id = v_payment.plan_id AND p.site_id = v_payment.site_id AND p.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002'; END IF;

  SELECT max(m.expires_on) INTO v_latest_expiry
  FROM public.gym_memberships m
  WHERE m.member_id = v_payment.member_id AND m.site_id = v_payment.site_id;
  v_start := COALESCE(p_starts_on,
    CASE WHEN v_latest_expiry >= CURRENT_DATE THEN v_latest_expiry + 1 ELSE CURRENT_DATE END);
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
  INSERT INTO public.gym_payments(site_id, owner_id, member_id, plan_id, amount_inr, payment_method, status, note, paid_at)
  VALUES (p_site_id, v_owner, p_member_id, p_plan_id, v_amount, p_payment_method, p_status, COALESCE(p_note, ''),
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
  v_days := v_membership.expires_on - CURRENT_DATE;
  IF NOT ((p_reminder_type = '7_day' AND v_days BETWEEN 6 AND 7)
    OR (p_reminder_type = '3_day' AND v_days BETWEEN 2 AND 3)
    OR (p_reminder_type = '1_day' AND v_days BETWEEN 0 AND 1)
    OR (p_reminder_type = 'expired' AND v_days < 0)) THEN
    RAISE EXCEPTION 'This reminder is not due today' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.gym_reminder_logs(site_id, owner_id, member_id, membership_id, reminder_type)
  VALUES (v_member.site_id, v_member.owner_id, v_member.id, v_membership.id, p_reminder_type)
  RETURNING id INTO v_log_id;
  RETURN v_log_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gym_confirm_payment(uuid,date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gym_log_reminder(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment(uuid,uuid,uuid,text,text,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gym_confirm_payment(uuid,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gym_log_reminder(uuid,text) TO authenticated;
