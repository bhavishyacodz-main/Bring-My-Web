-- Add a small owner workflow to shared website enquiries.
-- Existing visitor content and ownership remain immutable to authenticated owners.
ALTER TABLE public.site_enquiries
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  ADD COLUMN IF NOT EXISTS submission_id uuid,
  ADD COLUMN IF NOT EXISTS message_preview text GENERATED ALWAYS AS (
    CASE WHEN pg_catalog.char_length(message) > 240
      THEN pg_catalog.left(message, 239) || '…'
      ELSE message
    END
  ) STORED;

CREATE UNIQUE INDEX IF NOT EXISTS site_enquiries_site_submission_uidx
  ON public.site_enquiries (site_id, submission_id)
  WHERE submission_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS site_enquiries_owner_workflow_idx
  ON public.site_enquiries (owner_id, archived_at, read_at, created_at DESC);

CREATE OR REPLACE FUNCTION public.normalize_site_enquiry_phone(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN pg_catalog.length(digits) = 10 THEN '91' || digits
    WHEN pg_catalog.length(digits) = 11 AND pg_catalog.left(digits, 1) = '0' THEN '91' || pg_catalog.substr(digits, 2)
    ELSE digits
  END
  FROM (SELECT pg_catalog.regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g') AS digits) normalized
$$;

CREATE INDEX IF NOT EXISTS site_enquiries_site_phone_created_idx
  ON public.site_enquiries (site_id, (public.normalize_site_enquiry_phone(phone)), created_at DESC)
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

CREATE OR REPLACE FUNCTION public.update_site_enquiry_workflow(
  p_enquiry_id uuid,
  p_action text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_changed integer;
BEGIN
  IF v_owner_id IS NULL OR p_enquiry_id IS NULL
     OR p_action IS NULL
     OR p_action NOT IN ('read', 'unread', 'replied', 'unreplied', 'archive', 'restore') THEN
    RAISE EXCEPTION 'Invalid enquiry workflow action' USING ERRCODE = '22023';
  END IF;

  UPDATE public.site_enquiries AS enquiry
  SET
    read_at = CASE
      WHEN p_action = 'read' THEN v_now
      WHEN p_action = 'unread' THEN NULL
      ELSE enquiry.read_at
    END,
    replied_at = CASE
      WHEN p_action = 'replied' THEN v_now
      WHEN p_action = 'unreplied' THEN NULL
      ELSE enquiry.replied_at
    END,
    archived_at = CASE
      WHEN p_action = 'archive' THEN v_now
      WHEN p_action = 'restore' THEN NULL
      ELSE enquiry.archived_at
    END
  WHERE enquiry.id = p_enquiry_id
    AND enquiry.owner_id = v_owner_id;

  GET DIAGNOSTICS v_changed = ROW_COUNT;
  RETURN v_changed = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.update_site_enquiry_workflow(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_site_enquiry_workflow(uuid, text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text)
  FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text);

CREATE OR REPLACE FUNCTION public.submit_public_site_enquiry(
  p_site_id uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_consent boolean,
  p_honeypot text,
  p_submission_id uuid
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
  v_phone_raw_digits text;
  v_phone_digits text;
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_message text := pg_catalog.btrim(COALESCE(p_message, ''));
BEGIN
  v_phone_raw_digits := pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g');
  v_phone_digits := public.normalize_site_enquiry_phone(v_phone);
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
     OR (v_phone <> '' AND (
       v_phone !~ '^[+]?[0-9(). -]{5,30}$'
       OR pg_catalog.length(v_phone_raw_digits) NOT BETWEEN 8 AND 15
     )) THEN
    RAISE EXCEPTION 'Invalid enquiry details' USING ERRCODE = '22023';
  END IF;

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
        AND public.normalize_site_enquiry_phone(e.phone) = v_phone_digits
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

REVOKE ALL ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text, uuid)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_site_enquiry(uuid, text, text, text, text, boolean, text, uuid)
  TO anon, authenticated;


-- One owner-scoped aggregate replaces four independent exact-count requests and
-- returns complete distinct historical website IDs in the same database round trip.
CREATE OR REPLACE FUNCTION public.get_site_enquiry_summary(p_site_id uuid DEFAULT NULL)
RETURNS TABLE (
  active_count bigint,
  unread_count bigint,
  replied_count bigint,
  archived_count bigint,
  historical_site_ids uuid[]
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  WITH owner_enquiries AS MATERIALIZED (
    SELECT enquiry.site_id, enquiry.read_at, enquiry.replied_at, enquiry.archived_at
    FROM public.site_enquiries AS enquiry
    WHERE enquiry.owner_id = auth.uid()
  ),
  scoped_enquiries AS (
    SELECT owner_enquiries.*
    FROM owner_enquiries
    WHERE p_site_id IS NULL OR owner_enquiries.site_id = p_site_id
  )
  SELECT
    pg_catalog.count(*) FILTER (WHERE archived_at IS NULL),
    pg_catalog.count(*) FILTER (WHERE read_at IS NULL AND archived_at IS NULL),
    pg_catalog.count(*) FILTER (WHERE replied_at IS NOT NULL AND archived_at IS NULL),
    pg_catalog.count(*) FILTER (WHERE archived_at IS NOT NULL),
    COALESCE(
      (SELECT pg_catalog.array_agg(DISTINCT owner_enquiries.site_id) FROM owner_enquiries),
      ARRAY[]::uuid[]
    )
  FROM scoped_enquiries;
$function$;

REVOKE ALL ON FUNCTION public.get_site_enquiry_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_site_enquiry_summary(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_site_enquiry_summary(uuid) IS
  'Owner-scoped aggregate counts and complete historical website IDs for the enquiry inbox.';
