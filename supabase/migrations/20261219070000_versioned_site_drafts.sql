-- Versioned draft snapshots with atomic optimistic concurrency.
-- Existing rows are explicitly marked as legacy-unversioned; new template
-- creation must write the trusted package version and schema version.
ALTER TABLE public.sites
  ADD COLUMN template_version text NOT NULL DEFAULT 'legacy-unversioned',
  ADD COLUMN content_schema_version integer NOT NULL DEFAULT 1,
  ADD COLUMN revision bigint NOT NULL DEFAULT 0;

ALTER TABLE public.sites
  ADD CONSTRAINT sites_template_version_length_check
    CHECK (char_length(template_version) BETWEEN 1 AND 64),
  ADD CONSTRAINT sites_content_schema_version_positive_check
    CHECK (content_schema_version > 0),
  ADD CONSTRAINT sites_revision_nonnegative_check
    CHECK (revision >= 0);

COMMENT ON COLUMN public.sites.template_version IS
  'Immutable source template package version used when the editable draft was created.';
COMMENT ON COLUMN public.sites.content_schema_version IS
  'Version of the validated JSON document contract stored in draft_content.';
COMMENT ON COLUMN public.sites.revision IS
  'Monotonically increasing optimistic concurrency token; every successful draft save increments it exactly once.';
