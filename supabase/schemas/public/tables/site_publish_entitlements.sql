CREATE TABLE public.site_publish_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  source text NOT NULL CHECK (source IN ('complimentary', 'trial', 'payment')),
  payment_reference text,
  trial_template_id text,
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_publish_entitlements_window_check CHECK (expires_at > starts_at),
  CONSTRAINT site_publish_entitlements_reference_check CHECK (
    (source = 'complimentary' AND payment_reference IS NULL AND trial_template_id IS NULL)
    OR (source = 'trial' AND payment_reference IS NULL AND trial_template_id IS NOT NULL)
    OR (source = 'payment' AND trial_template_id IS NULL AND payment_reference IS NOT NULL
      AND pg_catalog.char_length(payment_reference) BETWEEN 1 AND 200)
  )
);

CREATE UNIQUE INDEX site_publish_entitlements_one_complimentary_per_account
  ON public.site_publish_entitlements (owner_id) WHERE source = 'complimentary';
CREATE UNIQUE INDEX site_publish_entitlements_one_trial_per_site
  ON public.site_publish_entitlements (site_id) WHERE source = 'trial';
CREATE UNIQUE INDEX site_publish_entitlements_payment_reference_unique
  ON public.site_publish_entitlements (payment_reference) WHERE payment_reference IS NOT NULL;
CREATE INDEX site_publish_entitlements_active_lookup
  ON public.site_publish_entitlements (site_id, starts_at, expires_at DESC);
CREATE INDEX site_publish_entitlements_owner_expiry_idx
  ON public.site_publish_entitlements (owner_id, expires_at DESC);

ALTER TABLE public.site_publish_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_publish_entitlements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.site_publish_entitlements TO authenticated;
CREATE POLICY site_publish_entitlements_select_own
  ON public.site_publish_entitlements FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = site_publish_entitlements.site_id AND s.user_id = (SELECT auth.uid())
  ));
