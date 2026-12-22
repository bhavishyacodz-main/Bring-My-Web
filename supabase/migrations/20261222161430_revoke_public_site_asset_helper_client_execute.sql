-- Reassert the private boundary for the internal publication-asset predicate.
-- Public media access is provided by the scoped public-site RPCs and Storage policy;
-- callers must not invoke the underlying asset-publication predicate directly.
REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
