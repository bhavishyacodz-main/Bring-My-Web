-- Customer-chosen links are separate from immutable site identity.
-- Old aliases remain reserved even after deletion, preventing link takeover.
ALTER TABLE public.sites ADD COLUMN custom_public_slug text;

CREATE TABLE private.site_public_link_aliases (
  slug text PRIMARY KEY CHECK (
    char_length(slug) BETWEEN 3 AND 48
    AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND slug !~ '-[a-f0-9]{8}$'
    AND slug !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
  ),
  site_id uuid REFERENCES public.sites(id) ON DELETE SET NULL
);
CREATE INDEX site_public_link_aliases_site_idx ON private.site_public_link_aliases(site_id);
ALTER TABLE private.site_public_link_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.site_public_link_aliases FROM PUBLIC, anon, authenticated, service_role;

-- Authenticated owner-only operation. Site row lock serializes rename, deletion
-- and alias quota; the primary key serializes claims across different sites.
CREATE FUNCTION public.change_site_public_link(p_site_id uuid, p_slug text)
RETURNS TABLE(site_id uuid, public_slug text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_slug text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug,'')));
  v_site public.sites%ROWTYPE;
  v_claimed uuid;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  IF pg_catalog.char_length(v_slug) NOT BETWEEN 3 AND 48
    OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR v_slug ~ '-[a-f0-9]{8}$'
    OR v_slug ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
    RAISE EXCEPTION 'Invalid website address' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_site FROM public.sites s
    WHERE s.id=p_site_id AND s.user_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Website unavailable' USING ERRCODE='P0002'; END IF;
  IF v_site.published_version IS NULL OR public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Publish or restore your website before changing its address' USING ERRCODE='55000';
  END IF;
  IF v_site.custom_public_slug = v_slug THEN
    RETURN QUERY SELECT v_site.id, v_slug; RETURN;
  END IF;
  -- A generated address always ends in an eight-digit hex suffix. UUIDs are
  -- also reserved, so neither existing nor future native links can collide.
  IF EXISTS (SELECT 1 FROM public.sites s WHERE s.public_slug=v_slug OR s.id::text=v_slug) THEN
    RAISE EXCEPTION 'Address unavailable' USING ERRCODE='23505';
  END IF;
  SELECT a.site_id INTO v_claimed FROM private.site_public_link_aliases a WHERE a.slug=v_slug;
  IF FOUND THEN
    IF v_claimed IS DISTINCT FROM p_site_id THEN RAISE EXCEPTION 'Address unavailable' USING ERRCODE='23505'; END IF;
  ELSE
    IF (SELECT count(*) FROM private.site_public_link_aliases a WHERE a.site_id=p_site_id) >= 5 THEN
      RAISE EXCEPTION 'Website address limit reached' USING ERRCODE='54000';
    END IF;
    INSERT INTO private.site_public_link_aliases(slug,site_id) VALUES(v_slug,p_site_id)
      ON CONFLICT (slug) DO NOTHING;
    SELECT a.site_id INTO v_claimed FROM private.site_public_link_aliases a WHERE a.slug=v_slug;
    IF v_claimed IS DISTINCT FROM p_site_id THEN RAISE EXCEPTION 'Address unavailable' USING ERRCODE='23505'; END IF;
  END IF;
  UPDATE public.sites s SET custom_public_slug=v_slug WHERE s.id=p_site_id AND s.user_id=v_owner;
  RETURN QUERY SELECT p_site_id, v_slug;
END;
$$;
REVOKE ALL ON FUNCTION public.change_site_public_link(uuid,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.change_site_public_link(uuid,text) TO authenticated;

-- Preserve the existing snapshot access gates and UUID/generated-link fallback.
CREATE OR REPLACE FUNCTION public.get_public_site_snapshot_by_identifier(p_identifier text)
RETURNS TABLE(site_id uuid, slug text, name text, publication_version bigint,
  template_id text, template_version text, content_schema_version integer,
  snapshot jsonb, asset_ids uuid[], public_slug text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_site_id uuid;
  v_public_slug text;
BEGIN
  IF p_identifier IS NULL OR pg_catalog.length(p_identifier)>160 THEN RETURN; END IF;
  IF p_identifier ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
    SELECT s.id, COALESCE(s.custom_public_slug,s.public_slug) INTO v_site_id,v_public_slug
      FROM public.sites s WHERE s.id=p_identifier::uuid;
  ELSE
    SELECT s.id, COALESCE(s.custom_public_slug,s.public_slug) INTO v_site_id,v_public_slug
      FROM public.sites s WHERE s.public_slug=pg_catalog.lower(p_identifier)
        OR s.id=(SELECT a.site_id FROM private.site_public_link_aliases a WHERE a.slug=pg_catalog.lower(p_identifier))
      LIMIT 1;
  END IF;
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT p.site_id,p.slug,p.name,p.publication_version,p.template_id,p.template_version,
    p.content_schema_version,p.snapshot,p.asset_ids,v_public_slug
    FROM public.get_public_site_snapshot(v_site_id) p;
END;
$$;
REVOKE ALL ON FUNCTION public.get_public_site_snapshot_by_identifier(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_snapshot_by_identifier(text) TO anon,authenticated;

-- Extend the existing invoker-scoped dashboard projection and gated sitemap.
-- Fail if the expected previous definitions differ, rather than silently
-- replacing unrelated logic or weakening the personal-site discovery rules.
DO $migration$
DECLARE def text; updated text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.get_my_sites_overview()'::regprocedure) INTO STRICT def;
  updated:=replace(def,'SELECT id, public_id, name, slug, template_id, status, updated_at, published_version',
    'SELECT id, public_id, name, slug, template_id, status, updated_at, published_version, COALESCE(custom_public_slug,public_slug) AS public_slug');
  IF updated=def THEN RAISE EXCEPTION 'Unexpected My Sites projection'; END IF;
  EXECUTE updated;
  SELECT pg_catalog.pg_get_functiondef('public.get_public_site_sitemap()'::regprocedure) INTO STRICT def;
  updated:=replace(def,'SELECT s.id, s.public_slug, COALESCE(p.created_at, s.updated_at)',
    'SELECT s.id, COALESCE(s.custom_public_slug,s.public_slug), COALESCE(p.created_at, s.updated_at)');
  IF updated=def THEN RAISE EXCEPTION 'Unexpected sitemap projection'; END IF;
  EXECUTE updated;
END;
$migration$;
