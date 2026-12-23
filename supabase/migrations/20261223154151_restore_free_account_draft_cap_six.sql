-- Restore the documented six-draft limit for free accounts after the
-- previously applied removal migration. Preserve idempotency and serialize
-- per-account creation so concurrent requests cannot exceed the limit.
-- Paid accounts retain their existing plan behavior.

CREATE OR REPLACE FUNCTION public.create_site_draft_idempotent(
  p_name text,
  p_slug text,
  p_template_id text,
  p_expected_template_version text,
  p_expected_content_schema_version integer,
  p_request_key uuid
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
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_created record;
  v_site public.sites%ROWTYPE;
  v_draft_count integer;
  v_is_paid_account boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_request_key IS NULL THEN
    RAISE EXCEPTION 'A creation request key is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('site-draft-cap:' || v_user_id::text, 0)
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':' || p_request_key::text, 0)
  );

  SELECT s.* INTO v_site
  FROM public.sites s
  WHERE s.user_id = v_user_id AND s.creation_request_key = p_request_key;
  IF FOUND THEN
    IF v_site.name IS DISTINCT FROM pg_catalog.btrim(p_name)
       OR v_site.slug IS DISTINCT FROM p_slug
       OR v_site.template_id IS DISTINCT FROM p_template_id
       OR v_site.template_version IS DISTINCT FROM p_expected_template_version
       OR v_site.content_schema_version IS DISTINCT FROM p_expected_content_schema_version THEN
      RAISE EXCEPTION 'Creation request key was reused with different website details' USING ERRCODE = '22023';
    END IF;
    RETURN QUERY SELECT v_site.id, v_site.name, v_site.slug, v_site.template_id,
      v_site.template_version, v_site.content_schema_version, v_site.revision, v_site.updated_at;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.site_publish_entitlements e
    WHERE e.owner_id = v_user_id AND e.source = 'payment'
  ) INTO v_is_paid_account;
  IF NOT v_is_paid_account THEN
    SELECT pg_catalog.count(*)::integer INTO v_draft_count
    FROM public.sites s
    WHERE s.user_id = v_user_id AND s.published_version IS NULL;
    IF v_draft_count >= 6 THEN
      RAISE EXCEPTION 'FREE_DRAFT_LIMIT_REACHED'
        USING ERRCODE = 'P0001',
              HINT = 'A free account can keep up to six draft websites.';
    END IF;
  END IF;

  SELECT * INTO v_created
  FROM public.create_site_draft(
    p_name, p_slug, p_template_id,
    p_expected_template_version, p_expected_content_schema_version
  );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The website draft could not be created' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.sites s
  SET creation_request_key = p_request_key
  WHERE s.id = v_created.id AND s.user_id = v_user_id
  RETURNING s.* INTO v_site;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The website draft could not be confirmed' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY SELECT v_site.id, v_site.name, v_site.slug, v_site.template_id,
    v_site.template_version, v_site.content_schema_version, v_site.revision, v_site.updated_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_site_draft_idempotent(text, text, text, text, integer, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_site_draft_idempotent(text, text, text, text, integer, uuid)
  TO authenticated;

DO $verify$
BEGIN
  IF pg_catalog.pg_get_functiondef(
    'public.create_site_draft_idempotent(text,text,text,text,integer,uuid)'::regprocedure
  ) NOT LIKE '%v_draft_count >= 6%' THEN
    RAISE EXCEPTION 'Six-draft free-account limit was not restored';
  END IF;
END;
$verify$;
