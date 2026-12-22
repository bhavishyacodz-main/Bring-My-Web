CREATE TABLE public.site_publications (
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  publication_version bigint NOT NULL,
  source_draft_revision bigint NOT NULL,
  template_id text NOT NULL,
  template_version text NOT NULL,
  content_schema_version integer NOT NULL,
  snapshot jsonb NOT NULL,
  snapshot_checksum text NOT NULL,
  asset_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  action text NOT NULL DEFAULT 'publish',
  based_on_publication_version bigint,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_publications_pk PRIMARY KEY (site_id, publication_version),
  CONSTRAINT site_publications_version_positive_check CHECK (publication_version > 0),
  CONSTRAINT site_publications_source_revision_nonnegative_check CHECK (source_draft_revision >= 0),
  CONSTRAINT site_publications_template_id_format_check CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT site_publications_template_version_length_check CHECK (char_length(template_version) BETWEEN 1 AND 64),
  CONSTRAINT site_publications_schema_version_positive_check CHECK (content_schema_version > 0),
  CONSTRAINT site_publications_snapshot_object_check CHECK (jsonb_typeof(snapshot) = 'object'),
  CONSTRAINT site_publications_snapshot_size_check CHECK (pg_catalog.octet_length(snapshot::text) <= 1000000),
  CONSTRAINT site_publications_checksum_format_check CHECK (snapshot_checksum ~ '^[0-9a-f]{32}$'),
  CONSTRAINT site_publications_action_check CHECK (action IN ('publish', 'rollback')),
  CONSTRAINT site_publications_based_on_check CHECK (
    (action = 'publish' AND based_on_publication_version IS NULL)
    OR (action = 'rollback' AND based_on_publication_version IS NOT NULL
      AND based_on_publication_version > 0 AND based_on_publication_version < publication_version)
  ),
  CONSTRAINT site_publications_asset_ids_count_check CHECK (pg_catalog.cardinality(asset_ids) <= 50000)
);

ALTER TABLE public.sites
  ADD CONSTRAINT sites_current_publication_fk
  FOREIGN KEY (id, published_version)
  REFERENCES public.site_publications (site_id, publication_version)
  DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX site_publications_site_created_idx
  ON public.site_publications (site_id, publication_version DESC);
COMMENT ON TABLE public.site_publications IS
  'Append-only immutable website snapshots. A rollback appends a new version copied from an earlier snapshot; history is never rewritten.';
COMMENT ON COLUMN public.site_publications.snapshot_checksum IS
  'Deterministic MD5 checksum of canonical jsonb text for accidental-corruption detection; not an authentication signature.';
COMMENT ON COLUMN public.site_publications.asset_ids IS
  'Distinct private media metadata IDs referenced by this immutable snapshot; referenced media cannot be deleted.';

ALTER TABLE public.site_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_publications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.site_publications TO authenticated;
REVOKE ALL ON public.site_publications FROM service_role;
CREATE POLICY site_publications_select_own ON public.site_publications FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sites s
    WHERE s.id = site_publications.site_id AND s.user_id = (SELECT auth.uid())
  ));
