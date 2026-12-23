-- Immutable first-publication history, separate from trial redemption history.
-- No site foreign key: website deletion cannot reopen a template's first-publication trial window.
CREATE TABLE public.site_template_first_publications (
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  template_id text NOT NULL CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  site_id uuid NOT NULL,
  first_published_at timestamptz NOT NULL,
  entitlement_source text NOT NULL CHECK (
    entitlement_source IN ('trial', 'payment', 'complimentary', 'complimentary_override')
  ),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (owner_id, template_id)
);
ALTER TABLE public.site_template_first_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_first_publications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.site_template_first_publications TO authenticated;
CREATE POLICY site_template_first_publications_select_own
  ON public.site_template_first_publications FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.reject_site_first_publication_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'First-publication history is immutable' USING ERRCODE = '42501';
END;
$function$;
REVOKE ALL ON FUNCTION public.reject_site_first_publication_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_template_first_publications_immutable
  BEFORE UPDATE OR DELETE ON public.site_template_first_publications
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_first_publication_mutation();
