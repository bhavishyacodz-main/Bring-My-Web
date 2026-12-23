-- Authorize all published media in one bounded request before batch URL signing.
-- Every returned asset must still belong to the current entitled publication.
CREATE OR REPLACE FUNCTION public.get_public_site_assets(
  p_site_id uuid,
  p_asset_ids uuid[]
)
RETURNS TABLE (
  asset_id uuid,
  object_path text,
  mime_type text,
  alt_text text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_site_id IS NULL OR p_asset_ids IS NULL
     OR pg_catalog.cardinality(p_asset_ids) > 500 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT a.id, a.object_path, a.mime_type, a.alt_text
  FROM public.site_assets a
  WHERE a.site_id = p_site_id
    AND a.id = ANY (p_asset_ids)
    AND public.is_public_site_asset(p_site_id, a.id)
  ORDER BY a.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_site_assets(uuid, uuid[]) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_assets(uuid, uuid[]) TO anon, authenticated;
