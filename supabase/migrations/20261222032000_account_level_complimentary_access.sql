-- Account-scoped complimentary publishing exception.
-- This is intentionally separate from paid plans and the one-time 24-hour trial.
-- The allowlist row is private and grants publishing across every site owned by
-- the exact account. It does not change catalogue prices or other accounts.
CREATE TABLE public.site_publish_account_overrides (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  reason text NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_publish_account_overrides_reason_check
    CHECK (pg_catalog.char_length(pg_catalog.btrim(reason)) BETWEEN 10 AND 1000),
  CONSTRAINT site_publish_account_overrides_window_check
    CHECK (expires_at IS NULL OR expires_at > starts_at)
);
ALTER TABLE public.site_publish_account_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.site_publish_account_overrides FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.is_site_publication_entitled(p_site_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.site_publish_entitlements e
    WHERE e.site_id = p_site_id AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
  ) OR EXISTS (
    SELECT 1 FROM public.sites s
    JOIN public.site_publish_account_overrides o ON o.owner_id = s.user_id
    WHERE s.id = p_site_id AND o.starts_at <= pg_catalog.now()
      AND (o.expires_at IS NULL OR o.expires_at > pg_catalog.now())
  );
$$;
REVOKE ALL ON FUNCTION public.is_site_publication_entitled(uuid) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_my_site_publication_entitlement(p_site_id uuid)
RETURNS TABLE (entitled boolean, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_site_publication_entitled(s.id),
    CASE WHEN o.owner_id IS NOT NULL THEN o.expires_at ELSE (
      SELECT pg_catalog.max(e.expires_at) FROM public.site_publish_entitlements e
      WHERE e.site_id = s.id AND e.owner_id = s.user_id
        AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
    ) END
  FROM public.sites s
  LEFT JOIN public.site_publish_account_overrides o ON o.owner_id = s.user_id
    AND o.starts_at <= pg_catalog.now() AND (o.expires_at IS NULL OR o.expires_at > pg_catalog.now())
  WHERE s.id = p_site_id AND s.user_id = auth.uid()
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_my_site_publication_entitlement(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_site_publication_entitlement(uuid) TO authenticated;
-- Apply the approved exception only when that account exists in this project.
-- Fresh projects have no auth.users row yet; do not fail the FK or fabricate an account.
INSERT INTO public.site_publish_account_overrides(owner_id, reason)
SELECT u.id, 'Complimentary publishing access explicitly requested for this account.'
FROM auth.users AS u
WHERE u.id = '0720392b-9889-4b4b-9360-f26018708292'
ON CONFLICT (owner_id) DO NOTHING;
