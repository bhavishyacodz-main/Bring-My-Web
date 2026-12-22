CREATE TABLE public.site_deletion_requests (
  site_id uuid PRIMARY KEY REFERENCES public.sites(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending',
  requested_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  grace_until timestamptz NOT NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_deletion_requests_status_check CHECK (status IN ('pending', 'cancelled')),
  CONSTRAINT site_deletion_requests_window_check CHECK (grace_until > requested_at),
  CONSTRAINT site_deletion_requests_cancelled_check CHECK (
    (status = 'pending' AND cancelled_at IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
  )
);

CREATE INDEX site_deletion_requests_owner_status_idx
  ON public.site_deletion_requests (owner_id, status, grace_until);

ALTER TABLE public.site_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.site_deletion_requests TO authenticated;
GRANT ALL ON public.site_deletion_requests TO service_role;

CREATE POLICY site_deletion_requests_select_own
  ON public.site_deletion_requests FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));
