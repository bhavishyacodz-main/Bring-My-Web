-- Allow anonymous visitors to retrieve only media referenced by the
-- currently published, entitled, non-deletion-pending site snapshot.
-- The bucket remains private; Storage signed-URL creation is authorised by
-- this narrowly scoped SELECT policy.
CREATE POLICY site_media_select_published
ON storage.objects
FOR SELECT
TO anon
USING (
  bucket_id = 'site-media'
  AND CASE
    WHEN pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND pg_catalog.split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND pg_catalog.split_part(name, '/', 3) ~ '^image\.(jpg|png|webp|avif)$'
      AND pg_catalog.split_part(name, '/', 4) = ''
    THEN public.is_public_site_asset(
      pg_catalog.split_part(name, '/', 1)::uuid,
      pg_catalog.split_part(name, '/', 2)::uuid
    )
    ELSE false
  END
);
