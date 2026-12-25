-- Optional public-registration email and location while preserving durable
-- throttling, publication eligibility, duplicate handling and tenant ownership.
CREATE OR REPLACE FUNCTION public.gym_public_register_member(
  p_site_id uuid, p_name text, p_whatsapp text, p_email text, p_location text,
  p_whatsapp_consent boolean
)
RETURNS jsonb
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
  v_digits text;
  v_email text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
  v_location text := pg_catalog.btrim(COALESCE(p_location, ''));
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF p_whatsapp IS NULL OR p_whatsapp !~ '^[+0-9() .-]+
    RAISE EXCEPTION 'Invalid WhatsApp number' USING ERRCODE = '22023';
  END IF;
  v_digits := pg_catalog.regexp_replace(p_whatsapp, '\D', '', 'g');
  IF pg_catalog.length(v_digits) = 10 THEN
    v_phone := '+91' || v_digits;
  ELSIF pg_catalog.length(v_digits) = 11 AND pg_catalog.left(v_digits, 1) = '0' THEN
    v_phone := '+91' || pg_catalog.right(v_digits, 10);
  ELSIF pg_catalog.length(v_digits) = 13 AND pg_catalog.left(v_digits, 3) = '910' THEN
    v_phone := '+91' || pg_catalog.right(v_digits, 10);
  ELSIF pg_catalog.length(v_digits) = 12 AND pg_catalog.left(v_digits, 2) = '91' THEN
    v_phone := '+' || v_digits;
  ELSIF p_whatsapp LIKE '+%' AND pg_catalog.length(v_digits) BETWEEN 8 AND 15 THEN
    v_phone := '+' || v_digits;
  ELSE
    v_phone := NULL;
  END IF;

  IF p_site_id IS NULL
    OR p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 2 AND 100
    OR v_phone IS NULL OR v_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR (pg_catalog.left(v_phone,3) = '+91' AND pg_catalog.substring(v_phone FROM 4) !~ '^[6-9][0-9]{9}$')
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR pg_catalog.char_length(v_location) > 160
    OR (v_location <> '' AND pg_catalog.char_length(v_location) < 2)
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Invalid registration details' USING ERRCODE = '22023';
  END IF;

  SELECT profile.* INTO v_profile
  FROM public.gym_profiles profile
  JOIN public.sites site ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  FOR UPDATE OF profile;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret
  FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration protection is unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = LEAST(public.gym_public_registration_limits.attempt_count + 1, 6),
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'REGISTRATION_LIMIT_REACHED');
  END IF;
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'DAILY_REGISTRATION_LIMIT_REACHED');
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone, v_email, v_location,
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_REGISTERED');
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'code', 'REGISTERED');
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;

    OR (pg_catalog.left(v_phone, 3) = '+91' AND v_phone !~ '^[+]91[6-9][0-9]{9}
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR pg_catalog.char_length(v_location) > 160
    OR (v_location <> '' AND pg_catalog.char_length(v_location) < 2)
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Invalid registration details' USING ERRCODE = '22023';
  END IF;

  SELECT profile.* INTO v_profile
  FROM public.gym_profiles profile
  JOIN public.sites site ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  FOR UPDATE OF profile;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret
  FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration protection is unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = LEAST(public.gym_public_registration_limits.attempt_count + 1, 6),
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'REGISTRATION_LIMIT_REACHED');
  END IF;
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'DAILY_REGISTRATION_LIMIT_REACHED');
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone, v_email, v_location,
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_REGISTERED');
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'code', 'REGISTERED');
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
)
    OR pg_catalog.char_length(v_email) > 254
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR pg_catalog.char_length(v_location) > 160
    OR (v_location <> '' AND pg_catalog.char_length(v_location) < 2)
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Invalid registration details' USING ERRCODE = '22023';
  END IF;

  SELECT profile.* INTO v_profile
  FROM public.gym_profiles profile
  JOIN public.sites site ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  FOR UPDATE OF profile;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret
  FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration protection is unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = LEAST(public.gym_public_registration_limits.attempt_count + 1, 6),
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'REGISTRATION_LIMIT_REACHED');
  END IF;
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'DAILY_REGISTRATION_LIMIT_REACHED');
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone, v_email, v_location,
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_REGISTERED');
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'code', 'REGISTERED');
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;

     OR (pg_catalog.strpos(p_whatsapp, '+') > 0 AND pg_catalog.left(pg_catalog.btrim(p_whatsapp), 1) <> '+')
     OR (pg_catalog.length(p_whatsapp) - pg_catalog.length(pg_catalog.replace(p_whatsapp, '+', ''))) > 1 THEN
    RAISE EXCEPTION 'Invalid WhatsApp number' USING ERRCODE = '22023';
  END IF;
  v_digits := pg_catalog.regexp_replace(p_whatsapp, '\D', '', 'g');
  IF pg_catalog.length(v_digits) = 10 THEN
    v_phone := '+91' || v_digits;
  ELSIF pg_catalog.length(v_digits) = 11 AND pg_catalog.left(v_digits, 1) = '0' THEN
    v_phone := '+91' || pg_catalog.right(v_digits, 10);
  ELSIF pg_catalog.length(v_digits) = 13 AND pg_catalog.left(v_digits, 3) = '910' THEN
    v_phone := '+91' || pg_catalog.right(v_digits, 10);
  ELSIF pg_catalog.length(v_digits) = 12 AND pg_catalog.left(v_digits, 2) = '91' THEN
    v_phone := '+' || v_digits;
  ELSIF p_whatsapp LIKE '+%' AND pg_catalog.length(v_digits) BETWEEN 8 AND 15 THEN
    v_phone := '+' || v_digits;
  ELSE
    v_phone := NULL;
  END IF;

  IF p_site_id IS NULL
    OR p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 2 AND 100
    OR v_phone IS NULL OR v_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR (pg_catalog.left(v_phone,3) = '+91' AND pg_catalog.substring(v_phone FROM 4) !~ '^[6-9][0-9]{9}$')
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR pg_catalog.char_length(v_location) > 160
    OR (v_location <> '' AND pg_catalog.char_length(v_location) < 2)
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Invalid registration details' USING ERRCODE = '22023';
  END IF;

  SELECT profile.* INTO v_profile
  FROM public.gym_profiles profile
  JOIN public.sites site ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  FOR UPDATE OF profile;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret
  FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration protection is unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = LEAST(public.gym_public_registration_limits.attempt_count + 1, 6),
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'REGISTRATION_LIMIT_REACHED');
  END IF;
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'DAILY_REGISTRATION_LIMIT_REACHED');
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone, v_email, v_location,
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_REGISTERED');
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'code', 'REGISTERED');
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;

    OR (pg_catalog.left(v_phone, 3) = '+91' AND v_phone !~ '^[+]91[6-9][0-9]{9}
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR pg_catalog.char_length(v_location) > 160
    OR (v_location <> '' AND pg_catalog.char_length(v_location) < 2)
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Invalid registration details' USING ERRCODE = '22023';
  END IF;

  SELECT profile.* INTO v_profile
  FROM public.gym_profiles profile
  JOIN public.sites site ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  FOR UPDATE OF profile;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret
  FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration protection is unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = LEAST(public.gym_public_registration_limits.attempt_count + 1, 6),
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'REGISTRATION_LIMIT_REACHED');
  END IF;
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'DAILY_REGISTRATION_LIMIT_REACHED');
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone, v_email, v_location,
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_REGISTERED');
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'code', 'REGISTERED');
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
)
    OR pg_catalog.char_length(v_email) > 254
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR pg_catalog.char_length(v_location) > 160
    OR (v_location <> '' AND pg_catalog.char_length(v_location) < 2)
    OR p_whatsapp_consent IS NULL THEN
    RAISE EXCEPTION 'Invalid registration details' USING ERRCODE = '22023';
  END IF;

  SELECT profile.* INTO v_profile
  FROM public.gym_profiles profile
  JOIN public.sites site ON site.id = profile.site_id AND site.user_id = profile.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = site.id AND publication.publication_version = site.published_version
  WHERE profile.site_id = p_site_id
    AND site.template_id = 'tpl_gym_membership_manager_v1'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_publish_entitlements entitlement
        WHERE entitlement.site_id = site.id AND entitlement.owner_id = site.user_id
          AND entitlement.starts_at <= pg_catalog.now() AND entitlement.expires_at > pg_catalog.now()
      )
      OR EXISTS (
        SELECT 1 FROM public.site_publish_account_overrides account_override
        WHERE account_override.owner_id = site.user_id
          AND account_override.starts_at <= pg_catalog.now()
          AND (account_override.expires_at IS NULL OR account_override.expires_at > pg_catalog.now())
      )
    )
    AND NOT public.is_site_deletion_pending(site.id)
  FOR UPDATE OF profile;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym registration is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT secret INTO v_rate_secret
  FROM private.gym_registration_rate_secret WHERE id = 1;
  IF v_rate_secret IS NULL THEN
    RAISE EXCEPTION 'Registration protection is unavailable' USING ERRCODE = '55000';
  END IF;
  v_rate_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_rate_secret || ':' || p_site_id::text || ':' || v_phone, 'UTF8')),
    'hex'
  );

  INSERT INTO public.gym_public_registration_limits(site_id, registration_day, rate_key_hash, attempt_count)
  VALUES (p_site_id, v_today, v_rate_key_hash, 1)
  ON CONFLICT (site_id, registration_day, rate_key_hash)
  DO UPDATE SET
    attempt_count = LEAST(public.gym_public_registration_limits.attempt_count + 1, 6),
    updated_at = pg_catalog.now()
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 5 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'REGISTRATION_LIMIT_REACHED');
  END IF;
  IF v_profile.public_registration_day = v_today AND v_profile.public_registration_count >= 500 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'DAILY_REGISTRATION_LIMIT_REACHED');
  END IF;

  INSERT INTO public.gym_members(
    site_id, owner_id, name, whatsapp_number, email, location,
    whatsapp_consent, whatsapp_consent_at
  )
  VALUES (
    p_site_id, v_profile.owner_id, pg_catalog.btrim(p_name), v_phone, v_email, v_location,
    p_whatsapp_consent, CASE WHEN p_whatsapp_consent THEN pg_catalog.now() ELSE NULL END
  )
  ON CONFLICT (site_id, whatsapp_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_REGISTERED');
  END IF;

  UPDATE public.gym_profiles SET
    public_registration_day = v_today,
    public_registration_count = CASE
      WHEN public_registration_day = v_today THEN public_registration_count + 1 ELSE 1 END,
    updated_at = pg_catalog.now()
  WHERE site_id = p_site_id;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'code', 'REGISTERED');
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
