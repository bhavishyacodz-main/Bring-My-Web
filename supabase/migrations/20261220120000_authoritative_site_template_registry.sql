-- Keep customer template approval and starter content authoritative in Postgres.
-- An empty registry is intentional: no template is approved for customer creation yet.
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

-- Remove the client-callable overload that accepted caller-supplied template
-- versions and arbitrary starter JSON.
DROP FUNCTION public.create_site_draft(text, text, text, text, integer, jsonb);

CREATE OR REPLACE FUNCTION public.create_site_draft(
  p_name text,
  p_slug text,
  p_template_id text
)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  template_id text,
  template_version text,
  content_schema_version integer,
  revision bigint,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_template public.site_template_registry%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 1 AND 80
     OR p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_template_id IS NULL OR p_template_id !~ '^[a-z][a-z0-9_-]{0,63}$' THEN
    RAISE EXCEPTION 'Invalid site draft parameters' USING ERRCODE = '22023';
  END IF;

  SELECT registry.* INTO v_template
  FROM public.site_template_registry AS registry
  WHERE registry.template_id = p_template_id
    AND registry.publication_status = 'published';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template is not approved for customer creation'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    INSERT INTO public.sites AS created_site (
      user_id, name, slug, template_id, template_version,
      content_schema_version, draft_content, revision, status
    )
    VALUES (
      v_user_id, pg_catalog.btrim(p_name), p_slug, v_template.template_id,
      v_template.template_version, v_template.content_schema_version,
      v_template.default_document, 0, 'draft'
    )
    RETURNING created_site.id, created_site.name, created_site.slug,
      created_site.template_id, created_site.template_version,
      created_site.content_schema_version, created_site.revision, created_site.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_site_draft(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_site_draft(text, text, text) TO authenticated;
