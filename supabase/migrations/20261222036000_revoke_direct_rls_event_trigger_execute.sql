-- The RLS auto-enable routine is an event-trigger callback, not an RPC.
-- Keep event-trigger execution intact while removing unnecessary Data API grants.
REVOKE ALL ON FUNCTION public.rls_auto_enable()
  FROM PUBLIC, anon, authenticated;
