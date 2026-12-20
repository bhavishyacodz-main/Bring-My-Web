-- Shared, non-privileged timestamp trigger used by application tables.
-- Keep this function SECURITY INVOKER; it performs no privileged data access.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

-- Trigger functions cannot be invoked as ordinary RPC functions. Grant execution
-- only to roles that can update the protected application tables.
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO authenticated, service_role;

-- Auth user creation is part of the declarative public schema as well as the
-- ordered migration history. Keep it here so declarative sync never proposes
-- dropping the managed auth.users trigger or its SECURITY DEFINER function.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user()
  TO supabase_auth_admin;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Draft content and its revision token are writable only through this
-- owner-checked, optimistic-concurrency RPC.
CREATE OR REPLACE FUNCTION public.save_site_draft(
  p_site_id uuid,
  p_expected_revision bigint,
  p_draft_content jsonb,
  p_content_schema_version integer
)
RETURNS TABLE (
  id uuid,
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

  IF p_expected_revision IS NULL OR p_expected_revision < 0
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid draft save parameters'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    UPDATE public.sites AS s
    SET draft_content = p_draft_content,
        content_schema_version = p_content_schema_version,
        revision = s.revision + 1
    WHERE s.id = p_site_id
      AND s.user_id = v_user_id
      AND s.revision = p_expected_revision
    RETURNING s.id, s.revision, s.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_site_draft(uuid, bigint, jsonb, integer)
  TO authenticated;


-- Site creation is restricted to an owner-scoped RPC. The server validates
-- that the selected template is published and supplies its trusted default document.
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
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 1 AND 80
     OR p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR p_template_id IS NULL OR p_template_id !~ '^[a-z][a-z0-9_-]{0,63}$'
     OR p_template_version IS NULL OR pg_catalog.char_length(p_template_version) NOT BETWEEN 1 AND 64
     OR p_content_schema_version IS NULL OR p_content_schema_version < 1
     OR pg_catalog.jsonb_typeof(p_draft_content) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid site draft parameters' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    INSERT INTO public.sites AS created_site (user_id, name, slug, template_id, template_version, content_schema_version, draft_content, revision, status)
    VALUES (v_user_id, pg_catalog.btrim(p_name), p_slug, p_template_id, p_template_version, p_content_schema_version, p_draft_content, 0, 'draft')
    RETURNING created_site.id, created_site.name, created_site.slug, created_site.template_id,
      created_site.template_version, created_site.content_schema_version, created_site.revision, created_site.updated_at;
END;
$$;
REVOKE ALL ON FUNCTION public.create_site_draft(text, text, text, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_site_draft(text, text, text, text, integer, jsonb) TO authenticated;
