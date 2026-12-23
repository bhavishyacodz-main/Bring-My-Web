-- A paused template must stop serving already-published snapshots and public assets.
-- Keep existing entitlements and immutable publication history intact so a later
-- owner-approved reactivation can restore access without data loss.

CREATE OR REPLACE FUNCTION public.is_site_template_publicly_available(p_site_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.sites s
    JOIN public.site_template_registry registry
      ON registry.template_id = s.template_id
     AND registry.template_version = s.template_version
     AND registry.content_schema_version = s.content_schema_version
     AND registry.publication_status = 'published'
    WHERE s.id = p_site_id
  );
$function$;

REVOKE ALL ON FUNCTION public.is_site_template_publicly_available(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_site_snapshot(p_site_id uuid)
RETURNS TABLE(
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
AS $function$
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
    AND public.is_site_template_publicly_available(s.id)
    AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.is_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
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
      AND public.is_site_template_publicly_available(s.id)
      AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  ) OR EXISTS (
    SELECT 1
    FROM public.sites s
    JOIN public.site_publications p
      ON p.site_id = s.id AND p.publication_version = s.published_version
    JOIN rental.access access
      ON access.site = s.id AND access.valid_until > pg_catalog.now()
    JOIN rental.resources r
      ON r.site = s.id AND r.photo_asset_id = p_asset_id
      AND r.kind = 'Car' AND r.active
    JOIN public.site_assets a
      ON a.site_id = s.id AND a.id = r.photo_asset_id
      AND a.owner_id = s.user_id AND a.bucket_id = 'site-media'
      AND a.deletion_token IS NULL
    WHERE s.id = p_site_id
      AND s.published_version IS NOT NULL
      AND public.is_site_publication_entitled(s.id)
      AND NOT public.is_site_deletion_pending(s.id)
      AND public.is_site_template_publicly_available(s.id)
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  );
$function$;

CREATE OR REPLACE FUNCTION public.gym_get_public_membership_plans(p_site_id uuid)
RETURNS TABLE(id uuid, name text, duration_months integer, price_inr integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT plan.id, plan.name, plan.duration_months, plan.price_inr
  FROM public.gym_membership_plans AS plan
  JOIN public.sites AS site
    ON site.id = plan.site_id
   AND site.template_id = 'tpl_gym_membership_manager_v1'
  JOIN public.site_publications AS publication
    ON publication.site_id = site.id
   AND publication.publication_version = site.published_version
  JOIN public.site_publish_entitlements AS entitlement
    ON entitlement.site_id = site.id
   AND entitlement.owner_id = site.user_id
  WHERE plan.site_id = p_site_id
    AND plan.is_active
    AND entitlement.starts_at <= pg_catalog.now()
    AND entitlement.expires_at > pg_catalog.now()
    AND NOT public.is_site_deletion_pending(site.id)
    AND public.is_site_template_publicly_available(site.id)
  ORDER BY plan.duration_months, plan.price_inr, plan.name;
$function$;

CREATE OR REPLACE FUNCTION public.gym_get_public_profile(p_site_id uuid)
RETURNS TABLE(gym_name text, location text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p.gym_name, p.location
  FROM public.gym_profiles p
  JOIN public.sites s ON s.id = p.site_id AND s.user_id = p.owner_id
  JOIN public.site_publications publication
    ON publication.site_id = s.id AND publication.publication_version = s.published_version
  JOIN public.site_publish_entitlements e ON e.site_id = s.id AND e.owner_id = s.user_id
  WHERE p.site_id = p_site_id
    AND s.template_id = 'tpl_gym_membership_manager_v1'
    AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
    AND NOT public.is_site_deletion_pending(s.id)
    AND public.is_site_template_publicly_available(s.id)
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_site_sitemap()
RETURNS TABLE(site_id uuid, public_slug text, last_modified timestamptz)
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
  WHERE s.published_version IS NOT NULL
    AND public.is_site_publication_entitled(s.id)
    AND NOT public.is_site_deletion_pending(s.id)
    AND public.is_site_template_publicly_available(s.id)
  ORDER BY COALESCE(p.created_at, s.updated_at) DESC;
$function$;

DO $verify$
BEGIN
  IF pg_catalog.to_regprocedure('public.is_site_template_publicly_available(uuid)') IS NULL
     OR pg_catalog.to_regprocedure('public.get_public_site_snapshot(uuid)') IS NULL
     OR pg_catalog.to_regprocedure('public.is_public_site_asset(uuid,uuid)') IS NULL
     OR pg_catalog.to_regprocedure('public.gym_get_public_membership_plans(uuid)') IS NULL
     OR pg_catalog.to_regprocedure('public.gym_get_public_profile(uuid)') IS NULL
     OR pg_catalog.to_regprocedure('public.get_public_site_sitemap()') IS NULL THEN
    RAISE EXCEPTION 'Paused-template public read guards were not installed';
  END IF;
END;
$verify$;
