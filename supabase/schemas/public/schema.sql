-- Shared, non-privileged timestamp trigger used by application tables.
-- Keep this function SECURITY INVOKER; it performs no privileged data access.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

-- Trigger functions are invoked by their owning triggers; API roles must not call this directly.
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
