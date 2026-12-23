-- Keep the Storage RLS predicate out of the exposed public API schema.
-- The policy still calls this helper, but browser clients cannot invoke it as
-- a standalone RPC to probe whether arbitrary object paths are published.
CREATE OR REPLACE FUNCTION private.is_public_site_media_object(
  p_bucket_id text,
  p_object_path text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.site_assets a
    WHERE a.bucket_id = p_bucket_id
      AND a.object_path = p_object_path
      AND public.is_public_site_asset(a.site_id, a.id)
  );
$function$;

REVOKE ALL ON FUNCTION private.is_public_site_media_object(text, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_public_site_media_object(text, text) TO anon, authenticated;

DROP POLICY IF EXISTS site_media_select_published ON storage.objects;
CREATE POLICY site_media_select_published
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'site-media'
    AND private.is_public_site_media_object(bucket_id, name)
  );

REVOKE ALL ON FUNCTION public.is_public_site_media_object(text, text)
  FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.is_public_site_media_object(text, text);
