CREATE OR REPLACE FUNCTION public.get_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS TABLE (object_path text, mime_type text, alt_text text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT a.object_path, a.mime_type, a.alt_text
  FROM public.site_assets a
  WHERE a.site_id = p_site_id AND a.id = p_asset_id
    AND public.is_public_site_asset(p_site_id, p_asset_id)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_site_asset(uuid, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_asset(uuid, uuid) TO anon, authenticated;
