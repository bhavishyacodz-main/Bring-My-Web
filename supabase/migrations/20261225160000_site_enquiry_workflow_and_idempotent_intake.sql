-- Add a small owner workflow to shared website enquiries.
-- Existing visitor content and ownership remain immutable to authenticated owners.
ALTER TABLE public.site_enquiries
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  ADD COLUMN IF NOT EXISTS submission_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS site_enquiries_site_submission_uidx
  ON public.site_enquiries (site_id, submission_id)
  WHERE submission_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS site_enquiries_owner_workflow_idx
  ON public.site_enquiries (owner_id, archived_at, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS site_enquiries_site_phone_created_idx
  ON public.site_enquiries (site_id, (pg_catalog.regexp_replace(phone, '[^0-9]', '', 'g')), created_at DESC)
  WHERE phone <> '';

CREATE OR REPLACE FUNCTION public.touch_site_enquiry_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS site_enquiries_touch_updated_at ON public.site_enquiries;
CREATE TRIGGER site_enquiries_touch_updated_at
  BEFORE UPDATE OF read_at, replied_at, archived_at
  ON public.site_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.touch_site_enquiry_updated_at();

-- Keep visitor-provided content and owner/site identity immutable. The trigger
-- also protects against accidental future broad UPDATE grants.
CREATE OR REPLACE FUNCTION public.guard_site_enquiry_workflow_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.site_id IS DISTINCT FROM OLD.site_id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.name IS DISTINCT FROM OLD.name
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.phone IS DISTINCT FROM OLD.phone
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.consent_at IS DISTINCT FROM OLD.consent_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.submission_id IS DISTINCT FROM OLD.submission_id THEN
    RAISE EXCEPTION 'Enquiry content and ownership are immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS site_enquiries_guard_workflow_update ON public.site_enquiries;
CREATE TRIGGER site_enquiries_guard_workflow_update
  BEFORE UPDATE ON public.site_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.guard_site_enquiry_workflow_update();

DROP POLICY IF EXISTS site_enquiries_update_own ON public.site_enquiries;
CREATE POLICY site_enquiries_update_own
  ON public.site_enquiries FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

REVOKE UPDATE ON public.site_enquiries FROM PUBLIC, anon, authenticated;
GRANT UPDATE (read_at, replied_at, archived_at) ON public.site_enquiries TO authenticated;

-- Replace the original RPC with an idempotent version and add a per-phone
-- throttle. The site row lock serializes rate checks for the same website.
CREATE OR REPLACE FUNCTION public.submit_public_site_enquiry(
  p_site_id uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_consent boolean,
  p_honeypot text DEFAULT '',
  p_submission_id uuid DEFAULT NULL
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
  v_phone_digits text;
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_message text := pg_catalog.btrim(COALESCE(p_message, ''));
BEGIN
  v_phone_digits := pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g');
  IF p_site_id IS NULL THEN RETURN false; END IF;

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
  ) THEN RETURN false; END IF;

  IF pg_catalog.btrim(COALESCE(p_honeypot, '')) <> '' THEN RETURN true; END IF;

  IF p_submission_id IS NULL
     OR p_consent IS DISTINCT FROM true
     OR pg_catalog.char_length(v_name) NOT BETWEEN 1 AND 100
     OR pg_catalog.char_length(v_email) > 254
     OR pg_catalog.char_length(v_phone) > 30
     OR pg_catalog.char_length(v_message) > 4000
     OR (v_email = '' AND v_phone = '')
     OR (v_email <> '' AND v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
     OR (v_phone <> '' AND (v_phone !~ '^[+]?[0-9(). -]{5,30}
    RAISE EXCEPTION 'Invalid enquiry details' USING ERRCODE = '22023';
  END IF;

  -- Return success for a safe retry before evaluating throttles.
  IF EXISTS (
    SELECT 1 FROM public.site_enquiries e
    WHERE e.site_id = p_site_id AND e.submission_id = p_submission_id
  ) THEN RETURN true; END IF;

  IF (
    SELECT pg_catalog.count(*) FROM public.site_enquiries e
    WHERE e.site_id = p_site_id
      AND e.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 100
  OR (
    v_email <> '' AND (
      SELECT pg_catalog.count(*) FROM public.site_enquiries e
      WHERE e.site_id = p_site_id AND e.email = v_email
        AND e.created_at > pg_catalog.now() - interval '1 hour'
    ) >= 5
  )
  OR (
    v_phone_digits <> '' AND (
      SELECT pg_catalog.count(*) FROM public.site_enquiries e
      WHERE e.site_id = p_site_id
        AND pg_catalog.regexp_replace(e.phone, '[^0-9]', '', 'g') = v_phone_digits
        AND e.created_at > pg_catalog.now() - interval '1 hour'
    ) >= 5
  ) THEN
    RAISE EXCEPTION 'Enquiry rate limit reached' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.site_enquiries (
    site_id, owner_id, name, email, phone, message, consent_at, submission_id
  ) VALUES (
    p_site_id, v_owner_id, v_name, v_email, v_phone, v_message, pg_catalog.now(), p_submission_id
  ) ON CONFLICT (site_id, submission_id) WHERE submission_id IS NOT NULL DO NOTHING;

  RETURN true;
END;
$$;

-- Remove the old callable signature so clients cannot bypass submission IDs.
REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text)
  FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text);

REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text, uuid)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text, uuid)
  TO anon, authenticated;
 OR pg_catalog.length(v_phone_digits) NOT BETWEEN 8 AND 15)) THEN
    RAISE EXCEPTION 'Invalid enquiry details' USING ERRCODE = '22023';
  END IF;

  -- Return success for a safe retry before evaluating throttles.
  IF EXISTS (
    SELECT 1 FROM public.site_enquiries e
    WHERE e.site_id = p_site_id AND e.submission_id = p_submission_id
  ) THEN RETURN true; END IF;

  v_phone_digits := pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g');

  IF (
    SELECT pg_catalog.count(*) FROM public.site_enquiries e
    WHERE e.site_id = p_site_id
      AND e.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 100
  OR (
    v_email <> '' AND (
      SELECT pg_catalog.count(*) FROM public.site_enquiries e
      WHERE e.site_id = p_site_id AND e.email = v_email
        AND e.created_at > pg_catalog.now() - interval '1 hour'
    ) >= 5
  )
  OR (
    v_phone_digits <> '' AND (
      SELECT pg_catalog.count(*) FROM public.site_enquiries e
      WHERE e.site_id = p_site_id
        AND pg_catalog.regexp_replace(e.phone, '[^0-9]', '', 'g') = v_phone_digits
        AND e.created_at > pg_catalog.now() - interval '1 hour'
    ) >= 5
  ) THEN
    RAISE EXCEPTION 'Enquiry rate limit reached' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.site_enquiries (
    site_id, owner_id, name, email, phone, message, consent_at, submission_id
  ) VALUES (
    p_site_id, v_owner_id, v_name, v_email, v_phone, v_message, pg_catalog.now(), p_submission_id
  ) ON CONFLICT (site_id, submission_id) WHERE submission_id IS NOT NULL DO NOTHING;

  RETURN true;
END;
$$;

-- Remove the old callable signature so clients cannot bypass submission IDs.
REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text)
  FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text);

REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text, uuid)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text, uuid)
  TO anon, authenticated;
