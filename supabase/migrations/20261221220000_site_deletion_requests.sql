-- Site deletion requests are reversible during a fixed recovery window.
-- This migration does not delete site data or Auth users.
CREATE TABLE public.site_deletion_requests (
  site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending',
  requested_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  grace_until timestamptz NOT NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_deletion_requests_status_check CHECK (status IN ('pending', 'cancelled')),
  CONSTRAINT site_deletion_requests_window_check CHECK (grace_until > requested_at),
  CONSTRAINT site_deletion_requests_cancelled_check CHECK (
    (status = 'pending' AND cancelled_at IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
  )
);

CREATE INDEX site_deletion_requests_owner_status_idx
  ON public.site_deletion_requests (owner_id, status, grace_until);

ALTER TABLE public.site_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.site_deletion_requests TO authenticated;
GRANT ALL ON public.site_deletion_requests TO service_role;

CREATE POLICY site_deletion_requests_select_own
  ON public.site_deletion_requests FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

-- Internal predicate: callable only by SECURITY DEFINER functions owned by the
-- migration role. It is not exposed as a user-callable status oracle.
CREATE OR REPLACE FUNCTION public.is_site_deletion_pending(p_site_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.site_deletion_requests d
    WHERE d.site_id = p_site_id AND d.status = 'pending'
  );
$$;
REVOKE ALL ON FUNCTION public.is_site_deletion_pending(uuid) FROM PUBLIC, anon, authenticated;

-- Enforce recent reauthentication inside SECURITY DEFINER RPCs too, so direct
-- PostgREST calls cannot bypass the HTTP boundary.
CREATE OR REPLACE FUNCTION public.has_recent_authentication()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN COALESCE(auth.jwt() ->> 'auth_time', '') ~ '^[0-9]{1,12}$' THEN
      (auth.jwt() ->> 'auth_time')::bigint <= pg_catalog.date_part('epoch', pg_catalog.now())::bigint
      AND pg_catalog.date_part('epoch', pg_catalog.now())::bigint - (auth.jwt() ->> 'auth_time')::bigint <= 900
    ELSE false
  END;
$$;
REVOKE ALL ON FUNCTION public.has_recent_authentication() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_site_deletion(p_site_id uuid)
RETURNS TABLE (
  site_id uuid,
  status text,
  requested_at timestamptz,
  grace_until timestamptz,
  already_pending boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_site public.sites%ROWTYPE;
  v_request public.site_deletion_requests%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_recent_authentication() THEN
    RAISE EXCEPTION 'Recent authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT d.* INTO v_request
  FROM public.site_deletion_requests d
  WHERE d.site_id = p_site_id AND d.owner_id = v_user_id
  FOR UPDATE;

  IF FOUND AND v_request.status = 'pending' THEN
    RETURN QUERY SELECT v_request.site_id, v_request.status,
      v_request.requested_at, v_request.grace_until, true;
    RETURN;
  END IF;

  IF FOUND THEN
    UPDATE public.site_deletion_requests d
    SET status = 'pending',
        requested_at = pg_catalog.now(),
        grace_until = pg_catalog.now() + interval '30 days',
        cancelled_at = NULL,
        updated_at = pg_catalog.now()
    WHERE d.site_id = p_site_id AND d.owner_id = v_user_id
    RETURNING d.* INTO v_request;
  ELSE
    INSERT INTO public.site_deletion_requests (
      site_id, owner_id, status, requested_at, grace_until
    ) VALUES (
      p_site_id, v_user_id, 'pending', pg_catalog.now(),
      pg_catalog.now() + interval '30 days'
    )
    RETURNING * INTO v_request;
  END IF;

  RETURN QUERY SELECT v_request.site_id, v_request.status,
    v_request.requested_at, v_request.grace_until, false;
END;
$$;

REVOKE ALL ON FUNCTION public.request_site_deletion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_site_deletion(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_site_deletion(p_site_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_request public.site_deletion_requests%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_recent_authentication() THEN
    RAISE EXCEPTION 'Recent authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.sites s
  WHERE s.id = p_site_id AND s.user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT d.* INTO v_request
  FROM public.site_deletion_requests d
  WHERE d.site_id = p_site_id AND d.owner_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'pending' THEN
    RETURN false;
  END IF;
  IF pg_catalog.now() >= v_request.grace_until THEN
    RAISE EXCEPTION 'The deletion recovery window has expired'
      USING ERRCODE = '55000';
  END IF;

  UPDATE public.site_deletion_requests d
  SET status = 'cancelled',
      cancelled_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE d.site_id = p_site_id AND d.owner_id = v_user_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_site_deletion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_site_deletion(uuid) TO authenticated;

-- The trigger is the final write barrier for every existing SECURITY DEFINER
-- site-write RPC (draft save, publish and rollback), including future callers.
CREATE OR REPLACE FUNCTION public.reject_site_update_during_deletion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.is_site_deletion_pending(OLD.id) THEN
    RAISE EXCEPTION 'Website deletion is pending; cancel the request before editing'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_site_update_during_deletion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sites_reject_update_during_deletion
  BEFORE UPDATE ON public.sites
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_update_during_deletion();

CREATE OR REPLACE FUNCTION public.reject_site_asset_insert_during_deletion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_site public.sites%ROWTYPE;
BEGIN
  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.id = NEW.site_id AND s.user_id = NEW.owner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;
  IF public.is_site_deletion_pending(NEW.site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending; cancel the request before uploading media'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_site_asset_insert_during_deletion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER site_assets_reject_insert_during_deletion
  BEFORE INSERT ON public.site_assets
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_asset_insert_during_deletion();

-- No new private media metadata or object reads/writes once deletion is pending.
DROP POLICY IF EXISTS site_assets_insert_own ON public.site_assets;
CREATE POLICY site_assets_insert_own ON public.site_assets FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.site_deletion_requests d
      WHERE d.site_id = site_assets.site_id AND d.owner_id = (SELECT auth.uid()) AND d.status = 'pending'
    )
  );

DROP POLICY IF EXISTS site_media_select_own ON storage.objects;
CREATE POLICY site_media_select_own ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'site-media' AND EXISTS (
    SELECT 1 FROM public.site_assets a
    JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
    WHERE a.owner_id = (SELECT auth.uid()) AND a.bucket_id = storage.objects.bucket_id
      AND a.object_path = storage.objects.name
      AND NOT EXISTS (
        SELECT 1 FROM public.site_deletion_requests d
        WHERE d.site_id = s.id AND d.owner_id = (SELECT auth.uid()) AND d.status = 'pending'
      )
  )
);

DROP POLICY IF EXISTS site_media_insert_own ON storage.objects;
CREATE POLICY site_media_insert_own ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'site-media' AND EXISTS (
    SELECT 1 FROM public.site_assets a
    JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
    WHERE a.owner_id = (SELECT auth.uid()) AND a.bucket_id = storage.objects.bucket_id
      AND a.object_path = storage.objects.name
      AND NOT EXISTS (
        SELECT 1 FROM public.site_deletion_requests d
        WHERE d.site_id = s.id AND d.owner_id = (SELECT auth.uid()) AND d.status = 'pending'
      )
  )
);

DROP POLICY IF EXISTS site_media_delete_own ON storage.objects;
CREATE POLICY site_media_delete_own ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'site-media'
  AND public.can_delete_site_media_object(bucket_id, name)
  AND EXISTS (
    SELECT 1 FROM public.site_assets a
    WHERE a.bucket_id = storage.objects.bucket_id AND a.object_path = storage.objects.name
      AND NOT EXISTS (
        SELECT 1 FROM public.site_deletion_requests d
        WHERE d.site_id = a.site_id AND d.owner_id = (SELECT auth.uid()) AND d.status = 'pending'
      )
  )
);

-- Public snapshot, signed-image lookup, and direct anonymous Storage reads all
-- converge on these predicates. Already-issued signed URLs remain bearer URLs
-- until their existing five-minute expiry; this gate stops new URL issuance.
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
      AND NOT public.is_site_deletion_pending(s.id)
      AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  );
$$;

COMMENT ON TABLE public.site_deletion_requests IS
  'Reversible site deletion requests only. Pending requests immediately disable public serving and site writes; no purge worker is implemented by this migration.';
