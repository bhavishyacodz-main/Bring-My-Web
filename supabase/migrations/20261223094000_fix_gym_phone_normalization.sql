-- Repair Gym phone normalization in the live RPC contracts.
-- Use character classes rather than backslash escapes so SQL string parsing
-- cannot turn the regular expressions into literal backslash matches.

CREATE OR REPLACE FUNCTION public.gym_setup_workspace(
  p_site_id uuid,
  p_gym_name text,
  p_whatsapp_number text,
  p_email text,
  p_location text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
  v_phone text;
  v_profile public.gym_profiles%ROWTYPE;
  v_email text := COALESCE(NULLIF(pg_catalog.lower(pg_catalog.btrim(p_email)), ''), '');
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  v_phone := CASE
    WHEN p_whatsapp_number IS NULL THEN NULL
    WHEN pg_catalog.length(pg_catalog.regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')) = 10
      THEN '+91' || pg_catalog.regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')
    ELSE '+' || pg_catalog.regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')
  END;

  IF p_gym_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_gym_name)) NOT BETWEEN 2 AND 100
    OR v_phone IS NULL OR v_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR p_location IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_location)) NOT BETWEEN 2 AND 160
  THEN
    RAISE EXCEPTION 'Enter a gym name, valid WhatsApp number and location' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gym_profiles(site_id, owner_id, gym_name, whatsapp_number, email, location)
  VALUES (p_site_id, v_owner, pg_catalog.btrim(p_gym_name), v_phone, v_email, pg_catalog.btrim(p_location))
  ON CONFLICT (site_id) DO UPDATE SET
    gym_name = EXCLUDED.gym_name,
    whatsapp_number = EXCLUDED.whatsapp_number,
    email = EXCLUDED.email,
    location = EXCLUDED.location,
    updated_at = pg_catalog.now()
  RETURNING * INTO v_profile;

  INSERT INTO public.gym_membership_plans(site_id, owner_id, name, duration_months, price_inr, is_active)
  VALUES
    (p_site_id, v_owner, 'Monthly', 1, 1500, true),
    (p_site_id, v_owner, 'Quarterly', 3, 4000, true),
    (p_site_id, v_owner, 'Yearly', 12, 14000, true)
  ON CONFLICT DO NOTHING;

  RETURN pg_catalog.to_jsonb(v_profile);
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_setup_workspace(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_setup_workspace(uuid,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gym_public_register_member(
  p_site_id uuid,
  p_name text,
  p_whatsapp text,
  p_email text,
  p_location text,
  p_whatsapp_consent boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_profile public.gym_profiles%ROWTYPE;
  v_inserted integer;
  v_attempts integer;
  v_rate_key_hash text;
  v_rate_secret text;
  v_phone text;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  v_phone := CASE
    WHEN p_whatsapp IS NULL THEN NULL
    WHEN pg_catalog.length(pg_catalog.regexp_replace(p_whatsapp, '[^0-9]', '', 'g')) = 10
      THEN '+91' || pg_catalog.regexp_replace(p_whatsapp, '[^0-9]', '', 'g')
    ELSE '+' || pg_catalog.regexp_replace(p_whatsapp, '[^0-9]', '', 'g')
  END;

  IF p_site_id IS NULL OR p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 2 AND 100
    OR v_phone IS NULL OR v_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR p_email IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_email)) NOT BETWEEN 3 AND 254
    OR p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$'
    OR p_location IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_location)) NOT BETWEEN 2 AND 160
    OR p_whatsapp_consent IS NULL
  THEN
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

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration is temporarily unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = public.gym_public_registration_limits.attempt_count + 1,
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RAISE EXCEPTION 'Too many registration attempts. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RAISE EXCEPTION 'Registration is temporarily full for today. Please contact the gym.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location, whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone,
    pg_catalog.lower(pg_catalog.btrim(p_email)), pg_catalog.btrim(p_location),
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RAISE EXCEPTION 'This WhatsApp number is already registered with this gym' USING ERRCODE = '23505';
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1
      ELSE 1
    END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
