CREATE OR REPLACE FUNCTION public.is_public_site_media_object(p_bucket_id text, p_object_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.site_assets a
    WHERE a.bucket_id = p_bucket_id AND a.object_path = p_object_path
      AND public.is_public_site_asset(a.site_id, a.id)
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_site_media_object(text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_site_media_object(text, text) TO anon;
