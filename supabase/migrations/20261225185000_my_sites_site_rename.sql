-- Allow an owner to rename a website without granting broad direct table updates.
-- The stable slug/public ID and immutable purchase snapshots are intentionally unchanged.
CREATE OR REPLACE FUNCTION public.rename_site(
  p_site_id uuid,
  p_name text
)
RETURNS TABLE (
  site_id uuid,
  name text,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_site_id uuid;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_site_id IS NULL
    OR pg_catalog.char_length(v_name) < 1
    OR pg_catalog.char_length(v_name) > 80
    OR v_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Website name must contain 1 to 80 printable characters'
      USING ERRCODE = '22023';
  END IF;

  -- Serialize rename against deletion requests and other site writes.
  SELECT s.id
  INTO v_site_id
  FROM public.sites s
  WHERE s.id = p_site_id
    AND s.user_id = v_owner
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website not found' USING ERRCODE = 'P0002';
  END IF;

  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending; restore it before renaming'
      USING ERRCODE = '55000';
  END IF;

  RETURN QUERY
  UPDATE public.sites s
  SET name = v_name
  WHERE s.id = p_site_id
    AND s.user_id = v_owner
  RETURNING s.id, s.name, s.updated_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.rename_site(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rename_site(uuid, text) TO authenticated;

DO $verify$
BEGIN
  IF pg_catalog.to_regprocedure('public.rename_site(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'My Sites rename RPC was not created';
  END IF;
END;
$verify$;
