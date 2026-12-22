-- This predicate is an internal helper for the published-media RPCs and Storage policy.
-- Public callers use get_public_site_asset / is_public_site_media_object instead.
-- Keeping the predicate private avoids exposing a direct asset-publication oracle.
REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
