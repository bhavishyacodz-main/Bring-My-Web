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
