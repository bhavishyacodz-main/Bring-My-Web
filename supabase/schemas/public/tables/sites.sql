CREATE TABLE public.sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  template_id text NOT NULL,
  draft_content jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT sites_name_length_check
    CHECK (char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 80),
  CONSTRAINT sites_slug_format_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT sites_template_id_format_check
    CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT sites_draft_content_object_check
    CHECK (jsonb_typeof(draft_content) = 'object'),
  CONSTRAINT sites_status_draft_only_check
    CHECK (status = 'draft'),
  CONSTRAINT sites_owner_slug_unique
    UNIQUE (user_id, slug)
);

COMMENT ON COLUMN public.sites.slug IS
  'Unique within an owner. Public host and custom-domain routing are separate publishing concerns.';
COMMENT ON COLUMN public.sites.template_id IS
  'Stable identifier for a template defined and validated in application code.';
COMMENT ON COLUMN public.sites.draft_content IS
  'Editable draft JSON. Application-level Zod validation defines the template-specific contract.';

CREATE INDEX sites_user_updated_at_idx
  ON public.sites (user_id, updated_at DESC);

ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;

CREATE POLICY sites_select_own
  ON public.sites
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY sites_insert_own
  ON public.sites
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY sites_update_own
  ON public.sites
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY sites_delete_own
  ON public.sites
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Remove Supabase's broad default table ACLs, then grant only required operations.
REVOKE ALL ON public.sites FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sites TO authenticated;
GRANT ALL ON public.sites TO service_role;

CREATE TRIGGER sites_set_updated_at
  BEFORE UPDATE ON public.sites
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
