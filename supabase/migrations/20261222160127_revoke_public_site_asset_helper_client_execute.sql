-- This predicate is an internal helper called by the approved public-site RPCs.
-- Direct client execution exposes an unnecessary asset-publication oracle.
REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
