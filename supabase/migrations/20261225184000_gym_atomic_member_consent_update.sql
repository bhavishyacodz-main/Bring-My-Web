-- Serialize member edits and consent transitions in one database transaction.
-- The application must not perform a read-then-write consent update.
CREATE OR REPLACE FUNCTION public.gym_update_member(
  p_site_id uuid,
  p_member_id uuid,
  p_name text,
  p_whatsapp_number text,
  p_email text,
  p_location text,
  p_whatsapp_consent boolean,
  p_whatsapp_general_consent boolean,
  p_whatsapp_marketing_consent boolean
)
RETURNS TABLE (
  id uuid,
  name text,
  whatsapp_number text,
  email text,
  location text,
  whatsapp_consent boolean,
  whatsapp_general_consent boolean,
  whatsapp_marketing_consent boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := public.gym_assert_owner_access(p_site_id);
  v_member public.gym_members%ROWTYPE;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_consent_at timestamptz;
  v_general_consent_at timestamptz;
  v_marketing_consent_at timestamptz;
BEGIN
  IF p_member_id IS NULL
     OR p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 2 AND 100
     OR p_whatsapp_number IS NULL OR p_whatsapp_number !~ '^\+[1-9][0-9]{7,14}$'
     OR (pg_catalog.left(p_whatsapp_number,3) = '+91' AND pg_catalog.substring(p_whatsapp_number FROM 4) !~ '^[6-9][0-9]{9}$')
     OR p_email IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_email)) > 254
     OR (pg_catalog.btrim(p_email) <> '' AND (
       pg_catalog.char_length(pg_catalog.btrim(p_email)) < 3
       OR pg_catalog.btrim(p_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{1,}$'
     ))
     OR p_location IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_location)) > 160
     OR (pg_catalog.btrim(p_location) <> '' AND pg_catalog.char_length(pg_catalog.btrim(p_location)) < 2)
     OR p_whatsapp_consent IS NULL OR p_whatsapp_general_consent IS NULL
     OR p_whatsapp_marketing_consent IS NULL
     OR (p_whatsapp_marketing_consent AND NOT p_whatsapp_general_consent) THEN
    RAISE EXCEPTION 'Invalid member details or consent selections' USING ERRCODE = '22023';
  END IF;

  SELECT member.* INTO v_member
  FROM public.gym_members member
  WHERE member.id = p_member_id
    AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  IF p_whatsapp_number IS DISTINCT FROM v_member.whatsapp_number
     AND (p_whatsapp_consent OR p_whatsapp_general_consent OR p_whatsapp_marketing_consent) THEN
    RAISE EXCEPTION 'A changed WhatsApp number requires fresh consent' USING ERRCODE = '22023';
  END IF;

  v_consent_at := CASE
    WHEN NOT p_whatsapp_consent THEN NULL
    WHEN v_member.whatsapp_consent THEN v_member.whatsapp_consent_at
    ELSE v_now END;
  v_general_consent_at := CASE
    WHEN NOT p_whatsapp_general_consent THEN NULL
    WHEN v_member.whatsapp_general_consent THEN v_member.whatsapp_general_consent_at
    ELSE v_now END;
  v_marketing_consent_at := CASE
    WHEN NOT p_whatsapp_marketing_consent THEN NULL
    WHEN v_member.whatsapp_marketing_consent THEN v_member.whatsapp_marketing_consent_at
    ELSE v_now END;

  RETURN QUERY
  UPDATE public.gym_members member
  SET name = pg_catalog.btrim(p_name),
      whatsapp_number = p_whatsapp_number,
      email = pg_catalog.lower(pg_catalog.btrim(p_email)),
      location = pg_catalog.btrim(p_location),
      whatsapp_consent = p_whatsapp_consent,
      whatsapp_consent_at = v_consent_at,
      whatsapp_general_consent = p_whatsapp_general_consent,
      whatsapp_general_consent_at = v_general_consent_at,
      whatsapp_marketing_consent = p_whatsapp_marketing_consent,
      whatsapp_marketing_consent_at = v_marketing_consent_at,
      updated_at = v_now
  WHERE member.id = p_member_id
    AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  RETURNING member.id, member.name, member.whatsapp_number, member.email,
    member.location, member.whatsapp_consent, member.whatsapp_general_consent,
    member.whatsapp_marketing_consent, member.created_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean) TO authenticated;

-- Member writes now go through the atomic RPC so direct table updates cannot
-- bypass phone-change consent invalidation or race the previous consent state.
REVOKE UPDATE ON public.gym_members FROM authenticated;

     OR (pg_catalog.left(p_whatsapp_number,3) = '+91' AND pg_catalog.substring(p_whatsapp_number FROM 4) !~ '^[6-9][0-9]{9}
     OR p_email IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_email)) > 254
     OR (pg_catalog.btrim(p_email) <> '' AND (
       pg_catalog.char_length(pg_catalog.btrim(p_email)) < 3
       OR pg_catalog.btrim(p_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{1,}$'
     ))
     OR p_location IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_location)) > 160
     OR (pg_catalog.btrim(p_location) <> '' AND pg_catalog.char_length(pg_catalog.btrim(p_location)) < 2)
     OR p_whatsapp_consent IS NULL OR p_whatsapp_general_consent IS NULL
     OR p_whatsapp_marketing_consent IS NULL
     OR (p_whatsapp_marketing_consent AND NOT p_whatsapp_general_consent) THEN
    RAISE EXCEPTION 'Invalid member details or consent selections' USING ERRCODE = '22023';
  END IF;

  SELECT member.* INTO v_member
  FROM public.gym_members member
  WHERE member.id = p_member_id
    AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  IF p_whatsapp_number IS DISTINCT FROM v_member.whatsapp_number
     AND (p_whatsapp_consent OR p_whatsapp_general_consent OR p_whatsapp_marketing_consent) THEN
    RAISE EXCEPTION 'A changed WhatsApp number requires fresh consent' USING ERRCODE = '22023';
  END IF;

  v_consent_at := CASE
    WHEN NOT p_whatsapp_consent THEN NULL
    WHEN v_member.whatsapp_consent THEN v_member.whatsapp_consent_at
    ELSE v_now END;
  v_general_consent_at := CASE
    WHEN NOT p_whatsapp_general_consent THEN NULL
    WHEN v_member.whatsapp_general_consent THEN v_member.whatsapp_general_consent_at
    ELSE v_now END;
  v_marketing_consent_at := CASE
    WHEN NOT p_whatsapp_marketing_consent THEN NULL
    WHEN v_member.whatsapp_marketing_consent THEN v_member.whatsapp_marketing_consent_at
    ELSE v_now END;

  RETURN QUERY
  UPDATE public.gym_members member
  SET name = pg_catalog.btrim(p_name),
      whatsapp_number = p_whatsapp_number,
      email = pg_catalog.lower(pg_catalog.btrim(p_email)),
      location = pg_catalog.btrim(p_location),
      whatsapp_consent = p_whatsapp_consent,
      whatsapp_consent_at = v_consent_at,
      whatsapp_general_consent = p_whatsapp_general_consent,
      whatsapp_general_consent_at = v_general_consent_at,
      whatsapp_marketing_consent = p_whatsapp_marketing_consent,
      whatsapp_marketing_consent_at = v_marketing_consent_at,
      updated_at = v_now
  WHERE member.id = p_member_id
    AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  RETURNING member.id, member.name, member.whatsapp_number, member.email,
    member.location, member.whatsapp_consent, member.whatsapp_general_consent,
    member.whatsapp_marketing_consent, member.created_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean) TO authenticated;

-- Member writes now go through the atomic RPC so direct table updates cannot
-- bypass phone-change consent invalidation or race the previous consent state.
REVOKE UPDATE ON public.gym_members FROM authenticated;
)
     OR p_email IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_email)) > 254
     OR (pg_catalog.btrim(p_email) <> '' AND (
       pg_catalog.char_length(pg_catalog.btrim(p_email)) < 3
       OR pg_catalog.btrim(p_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{1,}$'
     ))
     OR p_location IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_location)) > 160
     OR (pg_catalog.btrim(p_location) <> '' AND pg_catalog.char_length(pg_catalog.btrim(p_location)) < 2)
     OR p_whatsapp_consent IS NULL OR p_whatsapp_general_consent IS NULL
     OR p_whatsapp_marketing_consent IS NULL
     OR (p_whatsapp_marketing_consent AND NOT p_whatsapp_general_consent) THEN
    RAISE EXCEPTION 'Invalid member details or consent selections' USING ERRCODE = '22023';
  END IF;

  SELECT member.* INTO v_member
  FROM public.gym_members member
  WHERE member.id = p_member_id
    AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002'; END IF;

  IF p_whatsapp_number IS DISTINCT FROM v_member.whatsapp_number
     AND (p_whatsapp_consent OR p_whatsapp_general_consent OR p_whatsapp_marketing_consent) THEN
    RAISE EXCEPTION 'A changed WhatsApp number requires fresh consent' USING ERRCODE = '22023';
  END IF;

  v_consent_at := CASE
    WHEN NOT p_whatsapp_consent THEN NULL
    WHEN v_member.whatsapp_consent THEN v_member.whatsapp_consent_at
    ELSE v_now END;
  v_general_consent_at := CASE
    WHEN NOT p_whatsapp_general_consent THEN NULL
    WHEN v_member.whatsapp_general_consent THEN v_member.whatsapp_general_consent_at
    ELSE v_now END;
  v_marketing_consent_at := CASE
    WHEN NOT p_whatsapp_marketing_consent THEN NULL
    WHEN v_member.whatsapp_marketing_consent THEN v_member.whatsapp_marketing_consent_at
    ELSE v_now END;

  RETURN QUERY
  UPDATE public.gym_members member
  SET name = pg_catalog.btrim(p_name),
      whatsapp_number = p_whatsapp_number,
      email = pg_catalog.lower(pg_catalog.btrim(p_email)),
      location = pg_catalog.btrim(p_location),
      whatsapp_consent = p_whatsapp_consent,
      whatsapp_consent_at = v_consent_at,
      whatsapp_general_consent = p_whatsapp_general_consent,
      whatsapp_general_consent_at = v_general_consent_at,
      whatsapp_marketing_consent = p_whatsapp_marketing_consent,
      whatsapp_marketing_consent_at = v_marketing_consent_at,
      updated_at = v_now
  WHERE member.id = p_member_id
    AND member.site_id = p_site_id
    AND member.owner_id = v_owner
  RETURNING member.id, member.name, member.whatsapp_number, member.email,
    member.location, member.whatsapp_consent, member.whatsapp_general_consent,
    member.whatsapp_marketing_consent, member.created_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean) TO authenticated;

-- Member writes now go through the atomic RPC so direct table updates cannot
-- bypass phone-change consent invalidation or race the previous consent state.
REVOKE UPDATE ON public.gym_members FROM authenticated;
