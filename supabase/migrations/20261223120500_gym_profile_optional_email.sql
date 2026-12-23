-- Allow gym owners to save location and contact details without supplying a public email address.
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
SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid;
  v_phone text;
  v_profile public.gym_profiles%ROWTYPE;
  v_email text := COALESCE(NULLIF(pg_catalog.lower(pg_catalog.btrim(p_email)), ''), '');
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  v_phone := CASE WHEN p_whatsapp_number IS NULL THEN NULL
    WHEN pg_catalog.length(regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')) = 10
    THEN '+91' || regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g')
    ELSE '+' || regexp_replace(p_whatsapp_number, '[^0-9]', '', 'g') END;
  IF p_gym_name IS NULL OR char_length(btrim(p_gym_name)) NOT BETWEEN 2 AND 100
    OR v_phone IS NULL OR v_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR (v_email <> '' AND v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$')
    OR p_location IS NULL OR char_length(btrim(p_location)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'Enter a gym name, valid WhatsApp number and location' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gym_profiles(site_id, owner_id, gym_name, whatsapp_number, email, location)
  VALUES (p_site_id, v_owner, btrim(p_gym_name), v_phone, v_email, btrim(p_location))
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
$function$;