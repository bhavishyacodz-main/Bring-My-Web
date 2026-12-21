-- Give each rental website owner a safe, tenant-scoped way to configure
-- which services they offer and the optional UPI address shown after acceptance.
-- Publishing entitlement remains controlled by the existing entitlement gate.
CREATE OR REPLACE FUNCTION rental.configure_access(
  p_site_id uuid,
  p_self_drive boolean,
  p_chauffeur boolean,
  p_payee text
)
RETURNS TABLE(self_drive boolean, chauffeur boolean, payee text, accepting boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_payee text := NULLIF(pg_catalog.btrim(p_payee), '');
  v_access rental.access%ROWTYPE;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_site_id IS NULL OR p_self_drive IS NULL OR p_chauffeur IS NULL
     OR (v_payee IS NOT NULL AND v_payee !~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$') THEN
    RAISE EXCEPTION 'Invalid rental service settings' USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM public.sites s
  WHERE s.id = p_site_id
    AND s.user_id = v_owner_id
    AND s.template_id = 'tpl_rentanything_auto_v1'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rental website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO rental.access(site, self_drive, chauffeur, payee)
  VALUES (p_site_id, p_self_drive, p_chauffeur, v_payee)
  ON CONFLICT (site) DO UPDATE
    SET self_drive = EXCLUDED.self_drive,
        chauffeur = EXCLUDED.chauffeur,
        payee = EXCLUDED.payee
  RETURNING * INTO v_access;

  RETURN QUERY SELECT v_access.self_drive, v_access.chauffeur, v_access.payee, v_access.accepting;
END;
$$;
REVOKE ALL ON FUNCTION rental.configure_access(uuid, boolean, boolean, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION rental.configure_access(uuid, boolean, boolean, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.rental_configure_access(
  p_site_id uuid,
  p_self_drive boolean,
  p_chauffeur boolean,
  p_payee text
)
RETURNS TABLE(self_drive boolean, chauffeur boolean, payee text, accepting boolean)
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM rental.configure_access(p_site_id, p_self_drive, p_chauffeur, p_payee);
$$;
REVOKE ALL ON FUNCTION public.rental_configure_access(uuid, boolean, boolean, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.rental_configure_access(uuid, boolean, boolean, text)
  TO authenticated;
