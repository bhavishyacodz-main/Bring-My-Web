-- Bind site creation to the exact application template package contract.
-- The database still owns publication state and starter content; callers can only
-- request the version they are prepared to edit.
DROP FUNCTION public.create_site_draft(text, text, text);

CREATE OR REPLACE FUNCTION public.create_site_draft(
  p_name text,
  p_slug text,
  p_template_id text,
  p_expected_template_version text,
  p_expected_content_schema_version integer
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
     OR p_slug IS NULL OR pg_catalog.char_length(p_slug) NOT BETWEEN 1 AND 64
     OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_template_id IS NULL OR p_template_id !~ '^[a-z][a-z0-9_-]{0,63}$'
     OR p_expected_template_version IS NULL
     OR pg_catalog.char_length(p_expected_template_version) NOT BETWEEN 1 AND 64
     OR p_expected_content_schema_version IS NULL
     OR p_expected_content_schema_version < 1 THEN
    RAISE EXCEPTION 'Invalid site draft parameters' USING ERRCODE = '22023';
  END IF;

  SELECT registry.* INTO v_template
  FROM public.site_template_registry AS registry
  WHERE registry.template_id = p_template_id
    AND registry.publication_status = 'published'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template is not approved for customer creation' USING ERRCODE = '42501';
  END IF;

  IF v_template.template_version IS DISTINCT FROM p_expected_template_version
     OR v_template.content_schema_version IS DISTINCT FROM p_expected_content_schema_version THEN
    RAISE EXCEPTION 'Published template version does not match the application package'
      USING ERRCODE = '22023';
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

REVOKE ALL ON FUNCTION public.create_site_draft(text, text, text, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_site_draft(text, text, text, text, integer)
  TO authenticated;
