-- Customer deletion is intentionally unavailable until an explicit,
-- owner-checked deletion workflow and confirmation UX are implemented.
REVOKE DELETE ON public.sites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sites TO authenticated;
