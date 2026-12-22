-- Extend the existing owner-isolated public enquiry pipeline to Gym Membership Manager.
-- Keep the same publication entitlement, deletion, consent, validation and rate-limit gates.

CREATE OR REPLACE FUNCTION public.submit_public_site_enquiry(
  p_site_id uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_consent boolean,
  p_honeypot text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
  v_template_id text;
  v_email text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
  v_phone text := pg_catalog.btrim(COALESCE(p_phone, ''));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_message text := pg_catalog.btrim(COALESCE(p_message, ''));
BEGIN
  IF p_site_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT s.user_id, publication.template_id
    INTO v_owner_id, v_template_id
  FROM public.sites s
  JOIN public.site_publications publication
    ON publication.site_id = s.id
   AND publication.publication_version = s.published_version
  WHERE s.id = p_site_id
    AND public.is_site_publication_entitled(s.id)
    AND NOT public.is_site_deletion_pending(s.id)
  FOR UPDATE OF s;

  IF NOT FOUND OR v_template_id NOT IN (
    'tpl_skillbridge_education_v1',
    'tpl_biostudio_v1',
    'tpl_gym_membership_manager_v1'
  ) THEN
    RETURN false;
  END IF;

  -- Quietly accept honeypot submissions without storing them.
  IF pg_catalog.btrim(COALESCE(p_honeypot, '')) <> '' THEN
    RETURN true;
  END IF;

  IF p_consent IS DISTINCT FROM true
     OR pg_catalog.char_length(v_name) NOT BETWEEN 1 AND 100
     OR pg_catalog.char_length(v_email) > 254
     OR pg_catalog.char_length(v_phone) > 30
     OR pg_catalog.char_length(v_message) > 4000
     OR (v_email = '' AND v_phone = '')
     OR (v_email <> '' AND v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
     OR (v_phone <> '' AND v_phone !~ '^[+]?[0-9(). -]{5,30}$') THEN
    RAISE EXCEPTION 'Invalid enquiry details' USING ERRCODE = '22023';
  END IF;

  IF (
    SELECT pg_catalog.count(*)
    FROM public.site_enquiries e
    WHERE e.site_id = p_site_id
      AND e.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 100 OR (
    v_email <> '' AND (
      SELECT pg_catalog.count(*)
      FROM public.site_enquiries e
      WHERE e.site_id = p_site_id
        AND e.email = v_email
        AND e.created_at > pg_catalog.now() - interval '1 hour'
    ) >= 5
  ) THEN
    RAISE EXCEPTION 'Enquiry rate limit reached' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.site_enquiries (site_id, owner_id, name, email, phone, message, consent_at)
  VALUES (p_site_id, v_owner_id, v_name, v_email, v_phone, v_message, pg_catalog.now());

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text)
  TO anon, authenticated;
