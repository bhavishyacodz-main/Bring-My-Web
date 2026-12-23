-- Operator-only report of pre-existing duplicate owner/template pairs.
-- The migration records conflicts without deleting or rewriting any website.
CREATE TABLE public.site_template_identity_conflicts (
  owner_id uuid NOT NULL,
  template_id text NOT NULL,
  site_ids uuid[] NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (owner_id, template_id),
  CHECK (pg_catalog.cardinality(site_ids) > 1)
);
ALTER TABLE public.site_template_identity_conflicts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_identity_conflicts FROM PUBLIC, anon, authenticated, service_role;
