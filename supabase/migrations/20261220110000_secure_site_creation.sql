-- Move site creation behind a trusted, owner-scoped RPC.
-- The application validates publication status and the registered template package
-- before calling this function; the database enforces ownership and row invariants.
REVOKE INSERT ON TABLE public.sites FROM authenticated;

CREATE OR REPLACE FUNCTION public.create_site_draft(
  p_name text,
  p_slug text,
  p_template_id text,
  p_template_version text,
  p_content_schema_version integer,
  p_draft_content jsonb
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
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 1 AND 80
     OR p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_template_id IS NULL OR p_template_id !~ '^[a-z][a-z0-9_-]{0,63}$'
     OR p_template_version IS NULL OR pg_catalog.char_length(p_template_version) NOT BETWEEN 1 AND 64
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid site draft parameters'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    INSERT INTO public.sites AS created_site (
      user_id, name, slug, template_id, template_version,
      content_schema_version, draft_content, revision, status
    )
    VALUES (
      v_user_id, pg_catalog.btrim(p_name), p_slug, p_template_id, p_template_version,
      p_content_schema_version, p_draft_content, 0, 'draft'
    )
    RETURNING created_site.id, created_site.name, created_site.slug,
      created_site.template_id, created_site.template_version,
      created_site.content_schema_version, created_site.revision, created_site.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_site_draft(text, text, text, text, integer, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_site_draft(text, text, text, text, integer, jsonb)
  TO authenticated;
