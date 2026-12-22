-- Rental vehicle photos must obey the same public-serving gates as other
-- site media. A valid rental.access row alone must not keep photos public
-- after publication access expires or a site enters deletion.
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
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  );
$$;
