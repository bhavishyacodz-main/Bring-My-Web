-- Database-enforced publishing access.
-- First publication grants one non-renewing 24-hour complimentary period per site.
-- Paid renewals are appended only by a trusted payment-verification service.
-- This migration is staged in Git only; it is not applied to hosted Supabase.

CREATE TABLE public.site_publish_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  source text NOT NULL,
  payment_reference text,
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_publish_entitlements_source_check
    CHECK (source IN ('complimentary', 'payment')),
  CONSTRAINT site_publish_entitlements_window_check
    CHECK (expires_at > starts_at),
  CONSTRAINT site_publish_entitlements_reference_check
    CHECK (
      (source = 'complimentary' AND payment_reference IS NULL)
      OR (source = 'payment' AND payment_reference IS NOT NULL
        AND pg_catalog.char_length(payment_reference) BETWEEN 1 AND 200)
    )
);

CREATE UNIQUE INDEX site_publish_entitlements_one_complimentary_per_site
  ON public.site_publish_entitlements (site_id)
  WHERE source = 'complimentary';
CREATE UNIQUE INDEX site_publish_entitlements_payment_reference_unique
  ON public.site_publish_entitlements (payment_reference)
  WHERE payment_reference IS NOT NULL;
CREATE INDEX site_publish_entitlements_active_lookup
  ON public.site_publish_entitlements (site_id, starts_at, expires_at DESC);
CREATE INDEX site_publish_entitlements_owner_expiry_idx
  ON public.site_publish_entitlements (owner_id, expires_at DESC);

-- Existing published sites receive one transition-period complimentary window
-- from migration activation; this does not extend on subsequent republishing.
INSERT INTO public.site_publish_entitlements (
  site_id, owner_id, source, starts_at, expires_at
)
SELECT s.id, s.user_id, 'complimentary', pg_catalog.now(), pg_catalog.now() + interval '24 hours'
FROM public.sites s
WHERE s.published_version IS NOT NULL
ON CONFLICT (site_id) WHERE source = 'complimentary' DO NOTHING;

ALTER TABLE public.site_publish_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_publish_entitlements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.site_publish_entitlements TO authenticated;
CREATE POLICY site_publish_entitlements_select_own
  ON public.site_publish_entitlements FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_publish_entitlements.site_id
        AND s.user_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.is_site_publication_entitled(p_site_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.site_publish_entitlements e
    WHERE e.site_id = p_site_id
      AND e.starts_at <= pg_catalog.now()
      AND e.expires_at > pg_catalog.now()
  );
$$;
REVOKE ALL ON FUNCTION public.is_site_publication_entitled(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- The first actual publication starts the complimentary clock. Merely creating
-- or editing a draft does not consume the pass. Re-publishing never extends it.
CREATE OR REPLACE FUNCTION public.enforce_site_publication_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  SELECT s.user_id INTO v_owner_id
  FROM public.sites s
  WHERE s.id = NEW.site_id
  FOR UPDATE;
  IF NOT FOUND OR v_owner_id IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.site_publish_entitlements e
    WHERE e.site_id = NEW.site_id
  ) THEN
    INSERT INTO public.site_publish_entitlements (
      site_id, owner_id, source, starts_at, expires_at
    ) VALUES (
      NEW.site_id, v_owner_id, 'complimentary',
      pg_catalog.now(), pg_catalog.now() + interval '24 hours'
    )
    ON CONFLICT (site_id) WHERE source = 'complimentary' DO NOTHING;
  END IF;

  -- Query the entitlement table directly here. The helper is STABLE and
  -- therefore uses the calling statement's snapshot; it cannot reliably see
  -- the complimentary row inserted earlier in this same BEFORE INSERT trigger.
  IF NOT EXISTS (
    SELECT 1
    FROM public.site_publish_entitlements e
    WHERE e.site_id = NEW.site_id
      AND e.starts_at <= pg_catalog.now()
      AND e.expires_at > pg_catalog.now()
  ) THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED'
      USING ERRCODE = 'P0001',
            HINT = 'Renew publishing access to make this website public again.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_site_publication_entitlement()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER site_publications_require_active_entitlement
  BEFORE INSERT ON public.site_publications
  FOR EACH ROW EXECUTE FUNCTION public.enforce_site_publication_entitlement();

-- This is a trusted backend entry point for a future verified payment webhook.
-- No payment route or production provider is activated by this migration.
CREATE OR REPLACE FUNCTION public.grant_site_publish_entitlement(
  p_site_id uuid,
  p_owner_id uuid,
  p_payment_reference text,
  p_duration_seconds integer
)
RETURNS TABLE (entitlement_id uuid, starts_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_site_owner uuid;
  v_existing public.site_publish_entitlements%ROWTYPE;
  v_starts_at timestamptz;
  v_expires_at timestamptz;
  v_id uuid;
BEGIN
  IF p_site_id IS NULL OR p_owner_id IS NULL
     OR p_payment_reference IS NULL
     OR pg_catalog.char_length(p_payment_reference) NOT BETWEEN 1 AND 200
     OR p_duration_seconds IS NULL OR p_duration_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid entitlement grant parameters' USING ERRCODE = '22023';
  END IF;

  SELECT s.user_id INTO v_site_owner
  FROM public.sites s
  WHERE s.id = p_site_id
  FOR UPDATE;
  IF NOT FOUND OR v_site_owner IS DISTINCT FROM p_owner_id THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  SELECT e.* INTO v_existing
  FROM public.site_publish_entitlements e
  WHERE e.payment_reference = p_payment_reference;
  IF FOUND THEN
    IF v_existing.site_id IS DISTINCT FROM p_site_id
       OR v_existing.owner_id IS DISTINCT FROM p_owner_id THEN
      RAISE EXCEPTION 'Payment reference is already associated with another website'
        USING ERRCODE = '22023';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.starts_at, v_existing.expires_at;
    RETURN;
  END IF;

  SELECT GREATEST(
    pg_catalog.now(),
    COALESCE(pg_catalog.max(e.expires_at) FILTER (WHERE e.expires_at > pg_catalog.now()), pg_catalog.now())
  ) INTO v_starts_at
  FROM public.site_publish_entitlements e
  WHERE e.site_id = p_site_id AND e.owner_id = p_owner_id;
  v_expires_at := v_starts_at + (p_duration_seconds * interval '1 second');

  INSERT INTO public.site_publish_entitlements (
    site_id, owner_id, source, payment_reference, starts_at, expires_at
  ) VALUES (
    p_site_id, p_owner_id, 'payment', p_payment_reference, v_starts_at, v_expires_at
  )
  ON CONFLICT (payment_reference) WHERE payment_reference IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT e.* INTO v_existing
    FROM public.site_publish_entitlements e
    WHERE e.payment_reference = p_payment_reference;
    IF NOT FOUND OR v_existing.site_id IS DISTINCT FROM p_site_id
       OR v_existing.owner_id IS DISTINCT FROM p_owner_id THEN
      RAISE EXCEPTION 'Payment reference is already associated with another website'
        USING ERRCODE = '22023';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.starts_at, v_existing.expires_at;
    RETURN;
  END IF;

  RETURN QUERY SELECT v_id, v_starts_at, v_expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_site_publish_entitlement(uuid, uuid, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_site_publish_entitlement(uuid, uuid, text, integer)
  TO service_role;

-- Expiry is enforced on every public read, not only when the customer next
-- attempts to publish. The current publication pointer remains intact for
-- renewal and rollback, but public visitors cannot access it while expired.
CREATE OR REPLACE FUNCTION public.get_public_site_snapshot(p_site_id uuid)
RETURNS TABLE (
  site_id uuid,
  slug text,
  name text,
  publication_version bigint,
  template_id text,
  template_version text,
  content_schema_version integer,
  snapshot jsonb,
  asset_ids uuid[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id, s.slug, s.name, p.publication_version,
    p.template_id, p.template_version, p.content_schema_version,
    p.snapshot, p.asset_ids
  FROM public.sites s
  JOIN public.site_publications p
    ON p.site_id = s.id AND p.publication_version = s.published_version
  WHERE s.id = p_site_id
    AND s.published_version IS NOT NULL
    AND public.is_site_publication_entitled(s.id)
    AND NOT public.is_site_deletion_pending(s.id)
    AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sites s
    JOIN public.site_publications p
      ON p.site_id = s.id AND p.publication_version = s.published_version
    JOIN public.site_assets a
      ON a.site_id = s.id AND a.id = p_asset_id
      AND a.owner_id = s.user_id AND a.bucket_id = 'site-media'
    WHERE s.id = p_site_id
      AND s.published_version IS NOT NULL
      AND public.is_site_publication_entitled(s.id)
      AND NOT public.is_site_deletion_pending(s.id)
      AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_site_snapshot(uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_snapshot(uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_site_asset(uuid, uuid) TO anon, authenticated;

-- Keep direct form RPCs behind the same public-access and deletion gates as
-- the public page. Otherwise an expired or deletion-pending URL could still
-- accept submissions by calling this endpoint directly.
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

  IF NOT FOUND OR v_template_id <> 'tpl_skillbridge_education_v1' THEN
    RETURN false;
  END IF;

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
