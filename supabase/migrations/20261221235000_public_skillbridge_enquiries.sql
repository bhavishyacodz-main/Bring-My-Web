-- Public SkillBridge enquiry intake with owner-only reads and bounded abuse controls.
-- Staged in Git only; this migration has not been applied to any hosted database.

CREATE TABLE public.site_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  consent_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_enquiries_name_length_check CHECK (char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 100),
  CONSTRAINT site_enquiries_email_length_check CHECK (char_length(email) <= 254),
  CONSTRAINT site_enquiries_phone_length_check CHECK (char_length(phone) <= 30),
  CONSTRAINT site_enquiries_message_length_check CHECK (char_length(message) <= 4000),
  CONSTRAINT site_enquiries_contact_check CHECK (email <> '' OR phone <> '')
);

CREATE INDEX site_enquiries_owner_created_idx
  ON public.site_enquiries (owner_id, created_at DESC);
CREATE INDEX site_enquiries_site_created_idx
  ON public.site_enquiries (site_id, created_at DESC);

ALTER TABLE public.site_enquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_enquiries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.site_enquiries TO authenticated;
GRANT SELECT ON public.site_enquiries TO service_role;

CREATE POLICY site_enquiries_select_own
  ON public.site_enquiries FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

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
  FOR UPDATE OF s;

  IF NOT FOUND OR v_template_id <> 'tpl_skillbridge_education_v1' THEN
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
