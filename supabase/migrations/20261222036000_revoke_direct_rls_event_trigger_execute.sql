-- The RLS auto-enable routine is an event-trigger callback, not an RPC.
-- Some Supabase environments install it before project migrations; clean local
-- PostgreSQL/PGlite databases may not have that platform helper. Revoke only
-- when the exact callback exists, without creating or replacing platform code.
DO $migration$
BEGIN
  IF pg_catalog.to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$migration$;
