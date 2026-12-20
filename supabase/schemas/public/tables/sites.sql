CREATE TABLE public.sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  template_id text NOT NULL,
  template_version text NOT NULL DEFAULT 'legacy-unversioned',
  content_schema_version integer NOT NULL DEFAULT 1,
  draft_content jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT sites_name_length_check
    CHECK (char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 80),
  CONSTRAINT sites_slug_length_check
    CHECK (char_length(slug) BETWEEN 1 AND 64),
  CONSTRAINT sites_slug_format_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*
  CONSTRAINT sites_template_id_format_check
    CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT sites_template_version_length_check
    CHECK (char_length(template_version) BETWEEN 1 AND 64),
  CONSTRAINT sites_content_schema_version_positive_check
    CHECK (content_schema_version > 0),
  CONSTRAINT sites_revision_nonnegative_check
    CHECK (revision >= 0),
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
COMMENT ON COLUMN public.sites.template_version IS
  'Immutable source template package version used when the editable draft was created.';
COMMENT ON COLUMN public.sites.content_schema_version IS
  'Version of the validated JSON document contract stored in draft_content.';
COMMENT ON COLUMN public.sites.draft_content IS
  'Editable draft JSON. Application-level validation defines the template-specific contract.';
COMMENT ON COLUMN public.sites.revision IS
  'Monotonically increasing optimistic concurrency token; every successful draft save increments it exactly once.';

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

-- Authenticated clients cannot directly insert or update site rows. Creation and
-- draft writes are restricted to their owner-scoped RPCs.
REVOKE ALL ON public.sites FROM anon, authenticated;
GRANT SELECT, DELETE ON public.sites TO authenticated;
GRANT ALL ON public.sites TO service_role;

CREATE TRIGGER sites_set_updated_at
  BEFORE UPDATE ON public.sites
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
),
  CONSTRAINT sites_template_id_format_check
    CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT sites_template_version_length_check
    CHECK (char_length(template_version) BETWEEN 1 AND 64),
  CONSTRAINT sites_content_schema_version_positive_check
    CHECK (content_schema_version > 0),
  CONSTRAINT sites_revision_nonnegative_check
    CHECK (revision >= 0),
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
COMMENT ON COLUMN public.sites.template_version IS
  'Immutable source template package version used when the editable draft was created.';
COMMENT ON COLUMN public.sites.content_schema_version IS
  'Version of the validated JSON document contract stored in draft_content.';
COMMENT ON COLUMN public.sites.draft_content IS
  'Editable draft JSON. Application-level validation defines the template-specific contract.';
COMMENT ON COLUMN public.sites.revision IS
  'Monotonically increasing optimistic concurrency token; every successful draft save increments it exactly once.';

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

-- Authenticated clients cannot directly insert or update site rows. Creation and
-- draft writes are restricted to their owner-scoped RPCs.
REVOKE ALL ON public.sites FROM anon, authenticated;
GRANT SELECT, DELETE ON public.sites TO authenticated;
GRANT ALL ON public.sites TO service_role;

CREATE TRIGGER sites_set_updated_at
  BEFORE UPDATE ON public.sites
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
