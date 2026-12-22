CREATE TABLE public.site_template_registry (
  template_id text PRIMARY KEY,
  template_version text NOT NULL,
  content_schema_version integer NOT NULL,
  publication_status text NOT NULL DEFAULT 'unpublished',
  default_document jsonb NOT NULL,
  CONSTRAINT site_template_registry_id_format CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  CONSTRAINT site_template_registry_version_length CHECK (char_length(template_version) BETWEEN 1 AND 64),
  CONSTRAINT site_template_registry_schema_version_positive CHECK (content_schema_version > 0),
  CONSTRAINT site_template_registry_publication_status CHECK (publication_status IN ('unpublished', 'published')),
  CONSTRAINT site_template_registry_default_document_object CHECK (jsonb_typeof(default_document) = 'object')
);

COMMENT ON TABLE public.site_template_registry IS
  'Privileged publication registry. Customer roles cannot read or modify it; approved starter documents are authoritative here.';

ALTER TABLE public.site_template_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_registry FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.site_template_registry TO service_role;
