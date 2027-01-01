-- Allow an owner to reserve a website address before first publication.
-- Public snapshot/entitlement gates are unchanged.
CREATE OR REPLACE FUNCTION public.change_site_public_link(p_site_id uuid, p_slug text)
RETURNS TABLE(site_id uuid, public_slug text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_slug text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug,'')));
  v_site public.sites%ROWTYPE;
  v_claimed uuid;
  v_never_published boolean;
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
  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Restore your website before changing its address' USING ERRCODE='55000';
  END IF;
  v_never_published := v_site.published_version IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.site_publications p WHERE p.site_id=p_site_id
  );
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
    IF NOT v_never_published AND (SELECT count(*) FROM private.site_public_link_aliases a WHERE a.site_id=p_site_id) >= 5 THEN
      RAISE EXCEPTION 'Website address limit reached' USING ERRCODE='54000';
    END IF;
    INSERT INTO private.site_public_link_aliases(slug,site_id) VALUES(v_slug,p_site_id)
      ON CONFLICT (slug) DO NOTHING;
    SELECT a.site_id INTO v_claimed FROM private.site_public_link_aliases a WHERE a.slug=v_slug;
    IF v_claimed IS DISTINCT FROM p_site_id THEN RAISE EXCEPTION 'Address unavailable' USING ERRCODE='23505'; END IF;
  END IF;
  -- A draft can reserve one address at a time. Only never-published claims
  -- can be released; published or previously published addresses stay reserved.
  -- The site row lock is shared by the publication/payment paths.
  IF v_never_published THEN
    DELETE FROM private.site_public_link_aliases a WHERE a.site_id=p_site_id AND a.slug<>v_slug;
  END IF;
  UPDATE public.sites s SET custom_public_slug=v_slug WHERE s.id=p_site_id AND s.user_id=v_owner;
  RETURN QUERY SELECT p_site_id, v_slug;
END;
$$;
REVOKE ALL ON FUNCTION public.change_site_public_link(uuid,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.change_site_public_link(uuid,text) TO authenticated;
