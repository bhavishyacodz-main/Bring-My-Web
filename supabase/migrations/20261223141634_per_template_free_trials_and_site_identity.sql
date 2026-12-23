-- Per-template, lifetime 24-hour publishing trials and canonical site identity.
-- Trial redemption is recorded separately from the site so it survives site deletion.
-- Existing duplicate websites are preserved and reported; new duplicates are blocked.

CREATE TABLE IF NOT EXISTS public.site_template_trial_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  template_id text NOT NULL CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  site_id uuid NOT NULL,
  activated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_template_trial_redemptions_window_check
    CHECK (expires_at = activated_at + interval '24 hours'),
  CONSTRAINT site_template_trial_redemptions_owner_template_unique
    UNIQUE (owner_id, template_id)
);

CREATE INDEX IF NOT EXISTS site_template_trial_redemptions_site_idx
  ON public.site_template_trial_redemptions (site_id, activated_at DESC);
CREATE INDEX IF NOT EXISTS site_template_trial_redemptions_owner_idx
  ON public.site_template_trial_redemptions (owner_id, activated_at DESC);

ALTER TABLE public.site_template_trial_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_trial_redemptions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.site_template_trial_redemptions TO authenticated;
CREATE POLICY site_template_trial_redemptions_select_own
  ON public.site_template_trial_redemptions FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.reject_site_trial_redemption_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Trial redemption history is immutable' USING ERRCODE = '42501';
END;
$function$;
REVOKE ALL ON FUNCTION public.reject_site_trial_redemption_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_template_trial_redemptions_immutable
  BEFORE UPDATE OR DELETE ON public.site_template_trial_redemptions
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_trial_redemption_mutation();

-- Record the first successful publication independently from trial redemption.
-- A paid-first publication does not create a trial redemption, but it does close
-- the first-publication trial window and survives later website deletion.
CREATE TABLE IF NOT EXISTS public.site_template_first_publications (
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  template_id text NOT NULL CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  site_id uuid NOT NULL,
  first_published_at timestamptz NOT NULL,
  entitlement_source text NOT NULL CHECK (
    entitlement_source IN ('trial', 'payment', 'complimentary', 'complimentary_override')
  ),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (owner_id, template_id)
);
ALTER TABLE public.site_template_first_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_first_publications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.site_template_first_publications TO authenticated;
CREATE POLICY site_template_first_publications_select_own
  ON public.site_template_first_publications FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.reject_site_first_publication_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'First-publication history is immutable' USING ERRCODE = '42501';
END;
$function$;
REVOKE ALL ON FUNCTION public.reject_site_first_publication_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_template_first_publications_immutable
  BEFORE UPDATE OR DELETE ON public.site_template_first_publications
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_first_publication_mutation();

-- Backfill the first-publication marker for every already-published site.
-- This prevents unpublishing or deleting a paid-first website from reopening a trial.
INSERT INTO public.site_template_first_publications (
  owner_id, template_id, site_id, first_published_at, entitlement_source
)
SELECT DISTINCT ON (s.user_id, s.template_id)
  s.user_id,
  s.template_id,
  s.id,
  p.created_at,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM public.site_publish_account_overrides o
      WHERE o.owner_id = s.user_id
        AND o.starts_at <= p.created_at
        AND (o.expires_at IS NULL OR o.expires_at > p.created_at)
    ) THEN 'complimentary_override'
    ELSE COALESCE((
      SELECT e.source
      FROM public.site_publish_entitlements e
      WHERE e.site_id = s.id AND e.owner_id = s.user_id
        AND e.starts_at <= p.created_at AND e.expires_at > p.created_at
      ORDER BY e.expires_at DESC
      LIMIT 1
    ), 'payment')
  END
FROM public.site_publications p
JOIN public.sites s ON s.id = p.site_id
WHERE p.action = 'publish'
ORDER BY s.user_id, s.template_id, p.created_at, p.publication_version
ON CONFLICT (owner_id, template_id) DO NOTHING;

-- Also cover legacy published rows that predate an immutable publication
-- snapshot record. This is only an eligibility marker; it does not create a trial.
INSERT INTO public.site_template_first_publications (
  owner_id, template_id, site_id, first_published_at, entitlement_source
)
SELECT
  s.user_id,
  s.template_id,
  s.id,
  COALESCE((
    SELECT pg_catalog.min(p.created_at)
    FROM public.site_publications p
    WHERE p.site_id = s.id AND p.action = 'publish'
  ), s.updated_at),
  COALESCE((
    SELECT e.source
    FROM public.site_publish_entitlements e
    WHERE e.site_id = s.id AND e.owner_id = s.user_id
    ORDER BY e.expires_at DESC
    LIMIT 1
  ), 'payment')
FROM public.sites s
WHERE s.published_version IS NOT NULL
ON CONFLICT (owner_id, template_id) DO NOTHING;

INSERT INTO public.site_template_trial_redemptions (
  owner_id, template_id, site_id, activated_at, expires_at
)
SELECT e.owner_id, s.template_id, e.site_id, e.starts_at, e.expires_at
FROM public.site_publish_entitlements e
JOIN public.sites s ON s.id = e.site_id AND s.user_id = e.owner_id
WHERE e.source = 'complimentary'
ON CONFLICT (owner_id, template_id) DO NOTHING;

-- New trials are distinct from owner-granted complimentary access.
ALTER TABLE public.site_publish_entitlements
  ADD COLUMN IF NOT EXISTS trial_template_id text;
ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT IF EXISTS site_publish_entitlements_source_check;
ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_source_check
  CHECK (source IN ('complimentary', 'trial', 'payment'));
ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT IF EXISTS site_publish_entitlements_reference_check;
ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_reference_check CHECK (
    (source = 'complimentary' AND payment_reference IS NULL AND trial_template_id IS NULL)
    OR (source = 'trial' AND payment_reference IS NULL
      AND trial_template_id IS NOT NULL
      AND trial_template_id ~ '^[a-z][a-z0-9_-]{0,63}$')
    OR (source = 'payment' AND payment_reference IS NOT NULL
      AND trial_template_id IS NULL
      AND pg_catalog.char_length(payment_reference) BETWEEN 1 AND 200)
  );

ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT IF EXISTS site_publish_entitlements_commercial_snapshot_check;
ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_commercial_snapshot_check CHECK (
    (
      source IN ('complimentary', 'trial')
      AND plan_template_id IS NULL
      AND plan_duration_days IS NULL
      AND price_paid_inr IS NULL
      AND storage_limit_mb IS NULL
      AND traffic_gb_per_30_days IS NULL
      AND products_or_services_limit IS NULL
      AND courses_limit IS NULL
      AND faculty_limit IS NULL
      AND vehicles_limit IS NULL
      AND drivers_limit IS NULL
      AND enquiries_per_30_days IS NULL
      AND enquiries_mode IS NULL
      AND booking_requests_per_30_days IS NULL
      AND support_tier IS NULL
    )
    OR
    (
      source = 'payment'
      AND plan_template_id IS NOT NULL
      AND plan_duration_days = ANY (ARRAY[7, 30, 90, 180, 365])
      AND price_paid_inr > 0
      AND storage_limit_mb > 0
      AND traffic_gb_per_30_days > 0
      AND (products_or_services_limit IS NULL OR products_or_services_limit > 0)
      AND (courses_limit IS NULL OR courses_limit > 0)
      AND (faculty_limit IS NULL OR faculty_limit > 0)
      AND (vehicles_limit IS NULL OR vehicles_limit > 0)
      AND (drivers_limit IS NULL OR drivers_limit > 0)
      AND (enquiries_per_30_days IS NULL OR enquiries_per_30_days > 0)
      AND enquiries_mode = ANY (ARRAY['limited', 'whatsapp-based'])
      AND (booking_requests_per_30_days IS NULL OR booking_requests_per_30_days > 0)
      AND support_tier = ANY (ARRAY['standard', 'priority'])
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS site_publish_entitlements_one_trial_per_site
  ON public.site_publish_entitlements (site_id)
  WHERE source = 'trial';

-- Preserve all existing duplicates and make them visible to operators. The
-- trigger below blocks new duplicates without deleting or invalidating old rows.
CREATE TABLE IF NOT EXISTS public.site_template_identity_conflicts (
  owner_id uuid NOT NULL,
  template_id text NOT NULL,
  site_ids uuid[] NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (owner_id, template_id),
  CHECK (cardinality(site_ids) > 1)
);
ALTER TABLE public.site_template_identity_conflicts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_identity_conflicts FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO public.site_template_identity_conflicts (owner_id, template_id, site_ids)
SELECT user_id, template_id, pg_catalog.array_agg(id ORDER BY created_at, id)
FROM public.sites
GROUP BY user_id, template_id
HAVING pg_catalog.count(*) > 1
ON CONFLICT (owner_id, template_id) DO UPDATE
SET site_ids = EXCLUDED.site_ids, detected_at = pg_catalog.now();

CREATE OR REPLACE FUNCTION public.enforce_one_site_per_template()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.user_id IS NULL OR NEW.template_id IS NULL THEN
    RAISE EXCEPTION 'Website owner and template are required' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.template_id IS DISTINCT FROM OLD.template_id THEN
      RAISE EXCEPTION 'SITE_TEMPLATE_IDENTITY_IMMUTABLE'
        USING ERRCODE = '42501',
              HINT = 'Website owner and canonical template identity cannot be changed after creation.';
    END IF;
    RETURN NEW;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.user_id::text || ':' || NEW.template_id, 0)
  );
  IF EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.user_id = NEW.user_id
      AND s.template_id = NEW.template_id
      AND s.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'SITE_TEMPLATE_ALREADY_EXISTS'
      USING ERRCODE = 'P0001',
            HINT = 'Open the existing website for this template instead of creating another.';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.enforce_one_site_per_template() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS sites_one_per_template ON public.sites;
CREATE TRIGGER sites_one_per_template
  BEFORE INSERT OR UPDATE OF user_id, template_id ON public.sites
  FOR EACH ROW EXECUTE FUNCTION public.enforce_one_site_per_template();

-- The activation function is private and is called only by the authenticated
-- publication RPC. It cannot be called by a browser during template selection,
-- draft creation, or editing.
CREATE OR REPLACE FUNCTION public.activate_site_template_trial(p_site_id uuid)
RETURNS TABLE (trial_id uuid, activated_at timestamptz, expires_at timestamptz, already_used boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_trial public.site_template_trial_redemptions%ROWTYPE;
  v_trial_id uuid;
  v_started_at timestamptz;
  v_expires_at timestamptz;
  v_first_source text;
  v_created boolean := false;
BEGIN
  IF v_owner_id IS NULL OR p_site_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated website owner required' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_owner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_registry r
    WHERE r.template_id = v_site.template_id
      AND r.template_version = v_site.template_version
      AND r.content_schema_version = v_site.content_schema_version
      AND r.publication_status = 'published'
  ) THEN
    RAISE EXCEPTION 'TEMPLATE_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner_id::text || ':' || v_site.template_id, 0)
  );

  SELECT first_publication.entitlement_source INTO v_first_source
  FROM public.site_template_first_publications first_publication
  WHERE first_publication.owner_id = v_owner_id
    AND first_publication.template_id = v_site.template_id;
  IF FOUND THEN
    IF v_first_source = 'trial' THEN
      RAISE EXCEPTION 'TEMPLATE_TRIAL_ALREADY_USED'
        USING ERRCODE = 'P0001',
              HINT = 'This account has already used its free trial for this template.';
    ELSE
      RAISE EXCEPTION 'TEMPLATE_FIRST_PUBLICATION_ALREADY_EXISTS'
        USING ERRCODE = 'P0001',
              HINT = 'This template was previously published under a different entitlement.';
    END IF;
  END IF;

  -- Use the transaction timestamp so the entitlement is immediately visible
  -- to the publication's subsequent now()-based validity check.
  v_started_at := pg_catalog.now();
  v_expires_at := v_started_at + interval '24 hours';
  INSERT INTO public.site_template_trial_redemptions (
    owner_id, template_id, site_id, activated_at, expires_at
  )
  VALUES (
    v_owner_id, v_site.template_id, v_site.id, v_started_at, v_expires_at
  )
  ON CONFLICT (owner_id, template_id) DO NOTHING
  RETURNING id, site_template_trial_redemptions.activated_at,
    site_template_trial_redemptions.expires_at
  INTO v_trial_id, v_started_at, v_expires_at;
  v_created := v_trial_id IS NOT NULL;

  IF v_trial_id IS NULL THEN
    SELECT r.* INTO v_trial
    FROM public.site_template_trial_redemptions r
    WHERE r.owner_id = v_owner_id AND r.template_id = v_site.template_id;
    IF NOT FOUND OR v_trial.site_id IS DISTINCT FROM v_site.id THEN
      RAISE EXCEPTION 'TEMPLATE_TRIAL_ALREADY_USED'
        USING ERRCODE = 'P0001',
              HINT = 'This account has already used its trial for this template.';
    END IF;
    v_trial_id := v_trial.id;
    v_started_at := v_trial.activated_at;
    v_expires_at := v_trial.expires_at;
  END IF;

  INSERT INTO public.site_publish_entitlements (
    site_id, owner_id, source, trial_template_id, starts_at, expires_at
  )
  VALUES (
    v_site.id, v_owner_id, 'trial', v_site.template_id, v_started_at, v_expires_at
  )
  ON CONFLICT (site_id) WHERE source = 'trial' DO NOTHING;

  RETURN QUERY SELECT v_trial_id, v_started_at, v_expires_at, NOT v_created;
END;
$function$;
REVOKE ALL ON FUNCTION public.activate_site_template_trial(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Extend the existing owner-scoped entitlement read with per-template trial
-- state. Existing callers remain compatible with the original first two fields.
DROP FUNCTION IF EXISTS public.get_my_site_publication_entitlement(uuid);
CREATE FUNCTION public.get_my_site_publication_entitlement(p_site_id uuid)
RETURNS TABLE (
  entitled boolean,
  expires_at timestamptz,
  trial_eligible boolean,
  trial_used boolean,
  trial_started_at timestamptz,
  trial_expires_at timestamptz,
  entitlement_source text,
  total_expires_at timestamptz,
  next_starts_at timestamptz,
  next_expires_at timestamptz,
  upcoming_entitlement_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    public.is_site_publication_entitled(s.id),
    CASE WHEN o.owner_id IS NOT NULL THEN o.expires_at ELSE active_entitlement.expires_at END,
    trial.id IS NULL
      AND s.published_version IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.site_template_first_publications first_publication
        WHERE first_publication.owner_id = s.user_id
          AND first_publication.template_id = s.template_id
      )
      AND NOT public.is_site_publication_entitled(s.id),
    trial.id IS NOT NULL,
    trial.activated_at,
    trial.expires_at,
    CASE WHEN o.owner_id IS NOT NULL THEN 'complimentary_override' ELSE active_entitlement.source END,
    CASE
      WHEN o.owner_id IS NOT NULL AND o.expires_at IS NULL THEN NULL
      ELSE GREATEST(o.expires_at, entitlement_totals.total_expires_at)
    END,
    next_entitlement.starts_at,
    next_entitlement.expires_at,
    COALESCE(entitlement_totals.upcoming_count, 0)::integer
  FROM public.sites s
  LEFT JOIN public.site_publish_account_overrides o
    ON o.owner_id = s.user_id
   AND o.starts_at <= pg_catalog.now()
   AND (o.expires_at IS NULL OR o.expires_at > pg_catalog.now())
  LEFT JOIN LATERAL (
    SELECT e.source, pg_catalog.max(e.expires_at) AS expires_at
    FROM public.site_publish_entitlements e
    WHERE e.site_id = s.id AND e.owner_id = s.user_id
      AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
    GROUP BY e.source
    ORDER BY pg_catalog.max(e.expires_at) DESC
    LIMIT 1
  ) active_entitlement ON true
  LEFT JOIN LATERAL (
    SELECT
      pg_catalog.max(e.expires_at) AS total_expires_at,
      pg_catalog.count(*) FILTER (
        WHERE e.starts_at > pg_catalog.now() AND e.expires_at > pg_catalog.now()
      )::integer AS upcoming_count
    FROM public.site_publish_entitlements e
    WHERE e.site_id = s.id AND e.owner_id = s.user_id
  ) entitlement_totals ON true
  LEFT JOIN LATERAL (
    SELECT e.starts_at, e.expires_at
    FROM public.site_publish_entitlements e
    WHERE e.site_id = s.id AND e.owner_id = s.user_id
      AND e.starts_at > pg_catalog.now() AND e.expires_at > pg_catalog.now()
    ORDER BY e.starts_at ASC, e.expires_at DESC
    LIMIT 1
  ) next_entitlement ON true
  LEFT JOIN public.site_template_trial_redemptions trial
    ON trial.owner_id = s.user_id AND trial.template_id = s.template_id
  WHERE s.id = p_site_id AND s.user_id = auth.uid()
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.get_my_site_publication_entitlement(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_site_publication_entitlement(uuid) TO authenticated;

-- First publication starts the trial inside the same transaction as the
-- immutable publication write. Validation failures and rolled-back writes do
-- not consume the lifetime redemption.
CREATE OR REPLACE FUNCTION public.publish_site_snapshot(
  p_site_id uuid,
  p_expected_draft_revision bigint,
  p_expected_publication_version bigint
)
RETURNS TABLE (
  site_id uuid,
  publication_version bigint,
  source_draft_revision bigint,
  snapshot_checksum text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_existing public.site_publications%ROWTYPE;
  v_version bigint;
  v_asset_ids uuid[];
  v_checksum text;
  v_publication_created_at timestamptz;
  v_first_source text;
  v_trial_activated boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_draft_revision IS NULL OR p_expected_draft_revision < 0
     OR p_expected_publication_version < 0 THEN
    RAISE EXCEPTION 'Invalid publication concurrency token' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_site.revision <> p_expected_draft_revision THEN
    RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE = '40001';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.site_template_registry t
    WHERE t.template_id = v_site.template_id
      AND t.template_version = v_site.template_version
      AND t.content_schema_version = v_site.content_schema_version
      AND t.publication_status = 'published'
  ) THEN
    RAISE EXCEPTION 'TEMPLATE_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;
  IF pg_catalog.octet_length(v_site.draft_content::text) > 1000000 THEN
    RAISE EXCEPTION 'Publication snapshot exceeds the size limit' USING ERRCODE = '22023';
  END IF;

  v_asset_ids := public.site_snapshot_asset_ids(v_site.draft_content);
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_asset_ids) AS refs(asset_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.site_assets a
      JOIN storage.objects o
        ON o.bucket_id = a.bucket_id AND o.name = a.object_path
      WHERE a.id = refs.asset_id
        AND a.site_id = p_site_id
        AND a.owner_id = v_user_id
        AND a.bucket_id = 'site-media'
    )
  ) THEN
    RAISE EXCEPTION 'Publication snapshot references unavailable media' USING ERRCODE = '22023';
  END IF;

  -- Resolve an idempotent retry before entitlement evaluation. A concurrent
  -- first-publication request can wait on the site row lock while the winning
  -- transaction commits its trial and snapshot; the retry must return that
  -- immutable snapshot instead of evaluating entitlement against its older
  -- outer statement snapshot and incorrectly rejecting the now-published site.
  v_checksum := pg_catalog.md5(v_site.draft_content::text);
  SELECT p.* INTO v_existing
  FROM public.site_publications p
  WHERE p.site_id = p_site_id
    AND p.publication_version = v_site.published_version
    AND p.source_draft_revision = v_site.revision
    AND p.snapshot_checksum = v_checksum
    AND p.action = 'publish';
  IF FOUND THEN
    RETURN QUERY SELECT p_site_id, v_existing.publication_version,
      v_existing.source_draft_revision, v_existing.snapshot_checksum, v_existing.created_at;
    RETURN;
  END IF;

  IF NOT public.is_site_publication_entitled(v_site.id) THEN
    IF v_site.published_version IS NULL THEN
      -- The activation RPC validates the owner/template eligibility and
      -- inserts the 24-hour entitlement atomically. Its returned row is the
      -- authoritative confirmation; a second entitlement query in this
      -- statement can still use the caller's pre-insert snapshot in PGlite
      -- and PostgreSQL function execution contexts.
      SELECT activation.trial_id IS NOT NULL
      INTO v_trial_activated
      FROM public.activate_site_template_trial(v_site.id) AS activation;
    ELSE
      RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF NOT v_trial_activated
     AND NOT EXISTS (
       SELECT 1 FROM public.site_publish_entitlements e
       WHERE e.site_id = v_site.id
         AND e.owner_id = v_user_id
         AND e.starts_at <= pg_catalog.now()
         AND e.expires_at > pg_catalog.now()
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.site_publish_account_overrides o
       WHERE o.owner_id = v_user_id
         AND o.starts_at <= pg_catalog.now()
         AND (o.expires_at IS NULL OR o.expires_at > pg_catalog.now())
     ) THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  IF v_site.published_version IS DISTINCT FROM p_expected_publication_version THEN
    RAISE EXCEPTION 'Publication version conflict' USING ERRCODE = '40001';
  END IF;

  v_version := COALESCE(v_site.published_version, 0) + 1;
  INSERT INTO public.site_publications AS publication (
    site_id, publication_version, source_draft_revision,
    template_id, template_version, content_schema_version,
    snapshot, snapshot_checksum, asset_ids, action, based_on_publication_version, created_by
  ) VALUES (
    p_site_id, v_version, v_site.revision,
    v_site.template_id, v_site.template_version, v_site.content_schema_version,
    v_site.draft_content, v_checksum, v_asset_ids, 'publish', NULL, v_user_id
  )
  RETURNING publication.created_at INTO v_publication_created_at;

  UPDATE public.sites
  SET published_version = v_version
  WHERE id = p_site_id AND user_id = v_user_id;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.site_publish_account_overrides o
      WHERE o.owner_id = v_user_id
        AND o.starts_at <= v_publication_created_at
        AND (o.expires_at IS NULL OR o.expires_at > v_publication_created_at)
    ) THEN 'complimentary_override'
    ELSE COALESCE((
      SELECT e.source
      FROM public.site_publish_entitlements e
      WHERE e.site_id = p_site_id AND e.owner_id = v_user_id
        AND e.starts_at <= v_publication_created_at
        AND e.expires_at > v_publication_created_at
      ORDER BY e.expires_at DESC
      LIMIT 1
    ), 'payment')
  END INTO v_first_source;

  INSERT INTO public.site_template_first_publications (
    owner_id, template_id, site_id, first_published_at, entitlement_source
  )
  VALUES (
    v_user_id, v_site.template_id, p_site_id, v_publication_created_at, v_first_source
  )
  ON CONFLICT (owner_id, template_id) DO NOTHING;

  RETURN QUERY SELECT p_site_id, v_version, v_site.revision, v_checksum,
    (SELECT p.created_at FROM public.site_publications p
      WHERE p.site_id = p_site_id AND p.publication_version = v_version);
END;
$function$;
REVOKE ALL ON FUNCTION public.publish_site_snapshot(uuid, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_site_snapshot(uuid, bigint, bigint) TO authenticated;

-- Paid-first publication must write the same immutable first-publication marker.
-- This is called by the existing verified-capture trigger, not by the browser.
CREATE OR REPLACE FUNCTION public.publish_paid_site_snapshot(p_site_id uuid)
RETURNS TABLE (
  disposition text,
  site_id uuid,
  publication_version bigint,
  source_draft_revision bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_site public.sites%ROWTYPE;
  v_version bigint;
  v_asset_ids uuid[];
  v_checksum text;
  v_latest_revision bigint;
  v_publication_created_at timestamptz;
  v_first_source text;
BEGIN
  IF p_site_id IS NULL THEN
    RAISE EXCEPTION 'Site is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('site-publishing-renewal:' || p_site_id::text, 0)
  );

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'site_unavailable'::text, p_site_id, NULL::bigint, NULL::bigint;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.billing_orders b
    WHERE b.site_id = v_site.id
      AND b.owner_id = v_site.user_id
      AND b.status = 'paid'
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.site_publish_entitlements e
    WHERE e.site_id = v_site.id
      AND e.owner_id = v_site.user_id
      AND e.starts_at <= pg_catalog.now()
      AND e.expires_at > pg_catalog.now()
  ) THEN
    RETURN QUERY SELECT 'entitlement_unavailable'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  SELECT p.source_draft_revision, p.created_at
  INTO v_latest_revision, v_publication_created_at
  FROM public.site_publications p
  WHERE p.site_id = v_site.id
  ORDER BY p.publication_version DESC
  LIMIT 1;

  IF v_latest_revision IS NOT DISTINCT FROM v_site.revision
     AND v_site.published_version IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.site_template_first_publications first_publication
      WHERE first_publication.owner_id = v_site.user_id
        AND first_publication.template_id = v_site.template_id
    ) THEN
      SELECT CASE
        WHEN EXISTS (
          SELECT 1 FROM public.site_publish_account_overrides o
          WHERE o.owner_id = v_site.user_id
            AND o.starts_at <= v_publication_created_at
            AND (o.expires_at IS NULL OR o.expires_at > v_publication_created_at)
        ) THEN 'complimentary_override'
        ELSE COALESCE((
          SELECT e.source
          FROM public.site_publish_entitlements e
          WHERE e.site_id = v_site.id AND e.owner_id = v_site.user_id
            AND e.starts_at <= v_publication_created_at
            AND e.expires_at > v_publication_created_at
          ORDER BY e.expires_at DESC
          LIMIT 1
        ), 'payment')
      END INTO v_first_source;
      INSERT INTO public.site_template_first_publications (
        owner_id, template_id, site_id, first_published_at, entitlement_source
      )
      VALUES (v_site.user_id, v_site.template_id, v_site.id, v_publication_created_at, v_first_source)
      ON CONFLICT (owner_id, template_id) DO NOTHING;
    END IF;
    RETURN QUERY SELECT 'already_published'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  IF pg_catalog.octet_length(v_site.draft_content::text) > 1000000 THEN
    RETURN QUERY SELECT 'snapshot_too_large'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  v_asset_ids := public.site_snapshot_asset_ids(v_site.draft_content);
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_asset_ids) AS refs(asset_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.site_assets a
      JOIN storage.objects o
        ON o.bucket_id = a.bucket_id AND o.name = a.object_path
      WHERE a.id = refs.asset_id
        AND a.site_id = v_site.id
        AND a.owner_id = v_site.user_id
        AND a.bucket_id = 'site-media'
    )
  ) THEN
    RETURN QUERY SELECT 'media_unavailable'::text, v_site.id, v_site.published_version, v_site.revision;
    RETURN;
  END IF;

  v_version := COALESCE(v_site.published_version, 0) + 1;
  v_checksum := pg_catalog.md5(v_site.draft_content::text);

  INSERT INTO public.site_publications (
    site_id, publication_version, source_draft_revision,
    template_id, template_version, content_schema_version,
    snapshot, snapshot_checksum, asset_ids, action,
    based_on_publication_version, created_by
  ) VALUES (
    v_site.id, v_version, v_site.revision,
    v_site.template_id, v_site.template_version, v_site.content_schema_version,
    v_site.draft_content, v_checksum, v_asset_ids, 'publish',
    NULL, v_site.user_id
  )
  RETURNING created_at INTO v_publication_created_at;

  UPDATE public.sites
  SET published_version = v_version
  WHERE id = v_site.id AND user_id = v_site.user_id;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.site_publish_account_overrides o
      WHERE o.owner_id = v_site.user_id
        AND o.starts_at <= v_publication_created_at
        AND (o.expires_at IS NULL OR o.expires_at > v_publication_created_at)
    ) THEN 'complimentary_override'
    ELSE COALESCE((
      SELECT e.source
      FROM public.site_publish_entitlements e
      WHERE e.site_id = v_site.id AND e.owner_id = v_site.user_id
        AND e.starts_at <= v_publication_created_at
        AND e.expires_at > v_publication_created_at
      ORDER BY e.expires_at DESC
      LIMIT 1
    ), 'payment')
  END INTO v_first_source;

  INSERT INTO public.site_template_first_publications (
    owner_id, template_id, site_id, first_published_at, entitlement_source
  )
  VALUES (v_site.user_id, v_site.template_id, v_site.id, v_publication_created_at, v_first_source)
  ON CONFLICT (owner_id, template_id) DO NOTHING;

  RETURN QUERY SELECT 'published'::text, v_site.id, v_version, v_site.revision;
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_paid_site_snapshot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_paid_site_snapshot(uuid) TO service_role;

-- Add a memorable, globally unique public alias while preserving UUID routes.
-- The short suffix prevents collisions between customers who choose the same slug.
ALTER TABLE public.sites
  ADD COLUMN IF NOT EXISTS public_slug text
  GENERATED ALWAYS AS (
    slug || '-' || lower(pg_catalog.substr(pg_catalog.replace(public_id, 'BMW-WEB-', ''), 1, 8))
  ) STORED;
CREATE UNIQUE INDEX IF NOT EXISTS sites_public_slug_unique
  ON public.sites (public_slug);

CREATE OR REPLACE FUNCTION public.get_public_site_snapshot_by_identifier(p_identifier text)
RETURNS TABLE (
  site_id uuid,
  slug text,
  name text,
  publication_version bigint,
  template_id text,
  template_version text,
  content_schema_version integer,
  snapshot jsonb,
  asset_ids uuid[],
  public_slug text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_site_id uuid;
  v_public_slug text;
BEGIN
  IF p_identifier IS NULL OR pg_catalog.length(p_identifier) > 160 THEN
    RETURN;
  END IF;
  SELECT s.id, s.public_slug
  INTO v_site_id, v_public_slug
  FROM public.sites s
  WHERE pg_catalog.lower(s.id::text) = pg_catalog.lower(p_identifier)
     OR s.public_slug = pg_catalog.lower(p_identifier)
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT snapshot.site_id, snapshot.slug, snapshot.name, snapshot.publication_version,
    snapshot.template_id, snapshot.template_version, snapshot.content_schema_version,
    snapshot.snapshot, snapshot.asset_ids, v_public_slug
  FROM public.get_public_site_snapshot(v_site_id) AS snapshot;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_public_site_snapshot_by_identifier(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_snapshot_by_identifier(text) TO anon, authenticated;

-- Expose only currently entitled, published website identifiers to the sitemap.
-- Customer names, content and account identifiers are never returned here.
CREATE OR REPLACE FUNCTION public.get_public_site_sitemap()
RETURNS TABLE (site_id uuid, public_slug text, last_modified timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT s.id, s.public_slug, COALESCE(p.created_at, s.updated_at)
  FROM public.sites s
  JOIN public.site_publications p
    ON p.site_id = s.id
   AND p.publication_version = s.published_version
   AND p.action = 'publish'
  JOIN public.site_template_registry r
    ON r.template_id = s.template_id
   AND r.template_version = s.template_version
   AND r.content_schema_version = s.content_schema_version
   AND r.publication_status = 'published'
  WHERE s.published_version IS NOT NULL
    AND public.is_site_publication_entitled(s.id)
  ORDER BY COALESCE(p.created_at, s.updated_at) DESC;
$function$;
REVOKE ALL ON FUNCTION public.get_public_site_sitemap() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_sitemap() TO anon, authenticated;

-- Read-only, server-calculated membership period preview. The actual payment
-- RPC recalculates under the member row lock at confirmation time.
CREATE OR REPLACE FUNCTION public.gym_preview_payment_period(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_starts_on date DEFAULT NULL
)
RETURNS TABLE (
  starts_on date,
  expires_on date,
  amount_inr integer,
  duration_months integer,
  current_expires_on date
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
  v_amount integer;
  v_months integer;
  v_latest_expiry date;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_start date;
  v_end date;
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  IF NOT EXISTS (
    SELECT 1 FROM public.gym_members m
    WHERE m.id = p_member_id AND m.site_id = p_site_id AND m.owner_id = v_owner
  ) THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT p.price_inr, p.duration_months
  INTO v_amount, v_months
  FROM public.gym_membership_plans p
  WHERE p.id = p_plan_id
    AND p.site_id = p_site_id
    AND p.owner_id = v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership plan is unavailable' USING ERRCODE = 'P0002';
  END IF;
  SELECT pg_catalog.max(m.expires_on)
  INTO v_latest_expiry
  FROM public.gym_memberships m
  WHERE m.member_id = p_member_id AND m.site_id = p_site_id;
  v_start := COALESCE(
    p_starts_on,
    CASE WHEN v_latest_expiry >= v_today THEN v_latest_expiry + 1 ELSE v_today END
  );
  v_end := (v_start + pg_catalog.make_interval(months => v_months))::date - 1;
  IF EXISTS (
    SELECT 1 FROM public.gym_memberships m
    WHERE m.member_id = p_member_id AND m.site_id = p_site_id
      AND pg_catalog.daterange(m.starts_on, m.expires_on + 1, '[)')
        && pg_catalog.daterange(v_start, v_end + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'The selected membership dates overlap an existing membership. Choose a start date after the current membership.'
      USING ERRCODE = '23P01';
  END IF;
  RETURN QUERY SELECT v_start, v_end, v_amount, v_months, v_latest_expiry;
END;
$function$;
REVOKE ALL ON FUNCTION public.gym_preview_payment_period(uuid,uuid,uuid,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_preview_payment_period(uuid,uuid,uuid,date) TO authenticated;

-- Atomically confirm a manually received membership payment only when the
-- server-calculated period still matches the period the owner reviewed.
CREATE OR REPLACE FUNCTION public.gym_record_payment_with_period(
  p_site_id uuid,
  p_member_id uuid,
  p_plan_id uuid,
  p_payment_method text,
  p_starts_on date,
  p_note text,
  p_idempotency_key uuid,
  p_expected_starts_on date,
  p_expected_expires_on date
)
RETURNS TABLE (
  payment_id uuid,
  membership_id uuid,
  starts_on date,
  expires_on date,
  amount_inr integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
  v_existing_payment_id uuid;
  v_payment_id uuid;
  v_preview record;
  v_membership public.gym_memberships%ROWTYPE;
BEGIN
  v_owner := public.gym_assert_owner_access(p_site_id);
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'A payment request key is required' USING ERRCODE = '22023';
  END IF;
  IF p_expected_starts_on IS NULL OR p_expected_expires_on IS NULL THEN
    RAISE EXCEPTION 'A reviewed membership period is required' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      p_site_id::text || ':' || v_owner::text || ':' || p_idempotency_key::text,
      0
    )
  );

  SELECT p.id INTO v_existing_payment_id
  FROM public.gym_payments p
  WHERE p.site_id = p_site_id
    AND p.owner_id = v_owner
    AND p.idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    v_payment_id := public.gym_record_payment(
      p_site_id, p_member_id, p_plan_id, p_payment_method, 'paid',
      p_starts_on, p_note, p_idempotency_key
    );
    SELECT m.* INTO v_membership
    FROM public.gym_memberships m
    WHERE m.payment_id = v_payment_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The confirmed payment has no membership period' USING ERRCODE = 'P0002';
    END IF;
    RETURN QUERY SELECT v_payment_id, v_membership.id, v_membership.starts_on,
      v_membership.expires_on, (SELECT p.amount_inr FROM public.gym_payments p WHERE p.id = v_payment_id);
    RETURN;
  END IF;

  PERFORM 1
  FROM public.gym_members m
  WHERE m.id = p_member_id AND m.site_id = p_site_id AND m.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT preview.* INTO v_preview
  FROM public.gym_preview_payment_period(p_site_id, p_member_id, p_plan_id, p_starts_on) AS preview;
  IF NOT FOUND OR v_preview.starts_on IS DISTINCT FROM p_expected_starts_on
     OR v_preview.expires_on IS DISTINCT FROM p_expected_expires_on THEN
    RAISE EXCEPTION 'Membership dates changed. Review the updated server-calculated period before confirming payment.'
      USING ERRCODE = '40001';
  END IF;

  v_payment_id := public.gym_record_payment(
    p_site_id, p_member_id, p_plan_id, p_payment_method, 'paid',
    p_starts_on, p_note, p_idempotency_key
  );
  SELECT m.* INTO v_membership
  FROM public.gym_memberships m
  WHERE m.payment_id = v_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The confirmed payment has no membership period' USING ERRCODE = 'P0002';
  END IF;
  RETURN QUERY SELECT v_payment_id, v_membership.id, v_membership.starts_on,
    v_membership.expires_on, v_preview.amount_inr;
END;
$function$;
REVOKE ALL ON FUNCTION public.gym_record_payment_with_period(uuid,uuid,uuid,text,date,text,uuid,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_payment_with_period(uuid,uuid,uuid,text,date,text,uuid,date,date) TO authenticated;

-- Confirm an existing pending payment only if its membership period still
-- matches the dates shown to the owner immediately before confirmation.
CREATE OR REPLACE FUNCTION public.gym_confirm_payment_with_period(
  p_payment_id uuid,
  p_starts_on date,
  p_expected_starts_on date,
  p_expected_expires_on date
)
RETURNS TABLE (membership_id uuid, starts_on date, expires_on date)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.gym_payments%ROWTYPE;
  v_preview record;
  v_membership public.gym_memberships%ROWTYPE;
  v_membership_id uuid;
BEGIN
  SELECT p.* INTO v_payment
  FROM public.gym_payments p
  WHERE p.id = p_payment_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.gym_assert_owner_access(v_payment.site_id);
  IF v_payment.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1
  FROM public.gym_members m
  WHERE m.id = v_payment.member_id
    AND m.site_id = v_payment.site_id
    AND m.owner_id = v_payment.owner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT m.* INTO v_membership
  FROM public.gym_memberships m
  WHERE m.payment_id = p_payment_id;
  IF FOUND THEN
    RETURN QUERY SELECT v_membership.id, v_membership.starts_on, v_membership.expires_on;
    RETURN;
  END IF;

  IF p_expected_starts_on IS NULL OR p_expected_expires_on IS NULL THEN
    RAISE EXCEPTION 'A reviewed membership period is required' USING ERRCODE = '22023';
  END IF;
  SELECT preview.* INTO v_preview
  FROM public.gym_preview_payment_period(
    v_payment.site_id,
    v_payment.member_id,
    v_payment.plan_id,
    COALESCE(p_starts_on, v_payment.requested_starts_on)
  ) AS preview;
  IF NOT FOUND OR v_preview.starts_on IS DISTINCT FROM p_expected_starts_on
     OR v_preview.expires_on IS DISTINCT FROM p_expected_expires_on THEN
    RAISE EXCEPTION 'Membership dates changed. Review the updated server-calculated period before confirming payment.'
      USING ERRCODE = '40001';
  END IF;

  v_membership_id := public.gym_confirm_payment(p_payment_id, v_preview.starts_on);
  SELECT m.* INTO v_membership
  FROM public.gym_memberships m
  WHERE m.id = v_membership_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The confirmed payment has no membership period' USING ERRCODE = 'P0002';
  END IF;
  RETURN QUERY SELECT v_membership.id, v_membership.starts_on, v_membership.expires_on;
END;
$function$;
REVOKE ALL ON FUNCTION public.gym_confirm_payment_with_period(uuid,date,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_confirm_payment_with_period(uuid,date,date,date) TO authenticated;

-- Versioned readiness gate: the legacy billing check alone cannot prove that
-- the per-template trial, identity, media-helper and deletion contracts exist.
CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status_v2()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    public.billing_commercial_schema_status()
    AND pg_catalog.to_regclass('public.site_template_trial_redemptions') IS NOT NULL
    AND pg_catalog.to_regclass('public.site_template_first_publications') IS NOT NULL
    AND pg_catalog.to_regclass('public.site_template_identity_conflicts') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'site_publish_entitlements'
        AND column_name = 'trial_template_id'
    )
    AND pg_catalog.to_regprocedure('public.activate_site_template_trial(uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.get_my_site_publication_entitlement(uuid)') IS NOT NULL
    AND pg_catalog.pg_get_function_result(
      'public.get_my_site_publication_entitlement(uuid)'::regprocedure
    ) LIKE '%trial_eligible boolean%'
    AND pg_catalog.pg_get_function_result(
      'public.get_my_site_publication_entitlement(uuid)'::regprocedure
    ) LIKE '%trial_used boolean%'
    AND pg_catalog.pg_get_function_result(
      'public.get_my_site_publication_entitlement(uuid)'::regprocedure
    ) LIKE '%entitlement_source text%'
    AND pg_catalog.pg_get_function_result(
      'public.get_my_site_publication_entitlement(uuid)'::regprocedure
    ) LIKE '%upcoming_entitlement_count integer%'
    AND pg_catalog.to_regprocedure('public.publish_site_snapshot(uuid,bigint,bigint)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.get_public_site_sitemap()') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.get_public_site_snapshot_by_identifier(text)') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'sites'
        AND column_name = 'public_slug' AND is_generated = 'ALWAYS'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_index i
      JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
      WHERE i.indrelid = 'public.sites'::regclass
        AND i.indisunique AND c.relname = 'sites_public_slug_unique'
    )
    AND pg_catalog.to_regprocedure('public.gym_owner_write_allowed(uuid)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.gym_preview_payment_period(uuid,uuid,uuid,date)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.gym_record_payment_with_period(uuid,uuid,uuid,text,date,text,uuid,date,date)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.gym_confirm_payment_with_period(uuid,date,date,date)') IS NOT NULL
    AND pg_catalog.to_regprocedure('private.is_public_site_media_object(text,text)') IS NOT NULL
    AND pg_catalog.to_regprocedure('public.is_public_site_media_object(text,text)') IS NULL
    AND pg_catalog.has_function_privilege(
      'authenticated',
      'public.get_my_site_publication_entitlement(uuid)',
      'EXECUTE'
    )
    AND NOT pg_catalog.has_function_privilege(
      'authenticated',
      'public.activate_site_template_trial(uuid)',
      'EXECUTE'
    )
    AND pg_catalog.has_table_privilege(
      'authenticated',
      'public.site_template_trial_redemptions',
      'SELECT'
    )
    AND pg_catalog.has_table_privilege(
      'authenticated',
      'public.site_template_first_publications',
      'SELECT'
    )
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.sites'::regclass
        AND tgname = 'sites_one_per_template'
        AND NOT tgisinternal
    )
    AND pg_catalog.pg_get_functiondef(
      'public.gym_owner_write_allowed(uuid)'::regprocedure
    ) LIKE '%is_site_deletion_pending%'
    AND pg_catalog.pg_get_functiondef(
      'public.gym_owner_write_allowed(uuid)'::regprocedure
    ) LIKE '%site_publish_account_overrides%'
    AND pg_catalog.has_function_privilege(
      'anon',
      'private.is_public_site_media_object(text,text)',
      'EXECUTE'
    );
$function$;

REVOKE ALL ON FUNCTION public.billing_commercial_schema_status_v2() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status_v2() TO service_role;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sites
    GROUP BY user_id, template_id
    HAVING pg_catalog.count(*) > 1
  ) AND NOT EXISTS (SELECT 1 FROM public.site_template_identity_conflicts) THEN
    RAISE EXCEPTION 'Existing duplicate template identities were not recorded';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.sites'::regclass
      AND tgname = 'sites_one_per_template' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'One-site-per-template enforcement is missing';
  END IF;
END;
$verify$;