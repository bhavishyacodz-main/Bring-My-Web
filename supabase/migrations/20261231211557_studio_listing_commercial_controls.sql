-- Listing-specific prices are separate from template families and immutable
-- order snapshots. A customer can never change the associated listing or its price.
SET LOCAL lock_timeout='4s';
ALTER TABLE public.studio_designs
 ADD COLUMN author_name text NOT NULL DEFAULT 'BringMyWeb' CHECK (char_length(btrim(author_name)) BETWEEN 1 AND 80),
 ADD COLUMN rights_confirmed boolean NOT NULL DEFAULT false,
 ADD COLUMN price_overrides jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(price_overrides)='object');
ALTER TABLE public.sites ADD COLUMN studio_design_id uuid REFERENCES public.studio_designs(id) ON DELETE RESTRICT;
CREATE INDEX sites_studio_design_idx ON public.sites(studio_design_id) WHERE studio_design_id IS NOT NULL;
REVOKE UPDATE(listed) ON public.studio_designs FROM service_role;

CREATE FUNCTION public.owner_set_studio_listing(p_id uuid,p_listed boolean,p_actor uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.studio_designs%ROWTYPE;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(172993101);
 SELECT * INTO v FROM public.studio_designs WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_listed THEN
   IF NOT v.rights_confirmed THEN RAISE EXCEPTION 'Confirm rights by saving a new version first' USING ERRCODE='22023'; END IF;
   IF EXISTS(SELECT 1 FROM public.studio_designs d WHERE d.listed AND d.id<>p_id AND
    (d.slug=v.slug OR pg_catalog.lower(pg_catalog.btrim(d.package->>'name'))=pg_catalog.lower(pg_catalog.btrim(v.package->>'name'))
    OR (d.package - ARRAY['slug','name','description','topic'])=(v.package - ARRAY['slug','name','description','topic'])))
   THEN RAISE EXCEPTION 'A matching template is already listed. Hide it before publishing a replacement.' USING ERRCODE='23505'; END IF;
 END IF;
 UPDATE public.studio_designs SET listed=p_listed WHERE id=p_id;
 INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
 VALUES(p_actor,CASE WHEN p_listed THEN 'studio.publish' ELSE 'studio.hide' END,'studio_design',p_id::text,'Owner listing decision',jsonb_build_object('listed',p_listed));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.owner_set_studio_listing(uuid,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.owner_set_studio_listing(uuid,boolean,uuid) TO service_role;

CREATE FUNCTION public.owner_update_studio_price(p_actor_id uuid,p_id uuid,p_duration_days int,p_price_inr int,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.studio_designs%ROWTYPE; old_price int;
BEGIN
 IF p_price_inr IS NULL OR p_price_inr NOT BETWEEN 1 AND 10000000 OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
  RAISE EXCEPTION 'Invalid price change' USING ERRCODE='22023';
 END IF;
 SELECT * INTO v FROM public.studio_designs WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT COALESCE((v.price_overrides->>p_duration_days::text)::int,c.price_inr) INTO old_price
 FROM public.commercial_plan_catalog c WHERE c.template_id='tpl_'||replace(v.package->>'base','-','_')||'_v1' AND c.duration_days=p_duration_days AND c.is_active;
 IF NOT FOUND THEN RAISE EXCEPTION 'No such publishing plan' USING ERRCODE='22023'; END IF;
 IF old_price=p_price_inr THEN RETURN true; END IF;
 UPDATE public.studio_designs SET price_overrides=pg_catalog.jsonb_set(price_overrides,ARRAY[p_duration_days::text],pg_catalog.to_jsonb(p_price_inr)) WHERE id=p_id;
 INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
 VALUES(p_actor_id,'studio.price','studio_design',p_id::text,btrim(p_reason),jsonb_build_object('duration_days',p_duration_days,'previous_price_inr',old_price,'price_inr',p_price_inr));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.owner_update_studio_price(uuid,uuid,int,int,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.owner_update_studio_price(uuid,uuid,int,int,text) TO service_role;

-- Keep the existing authenticated creation function, account cap, family
-- uniqueness, registry and idempotency checks. Bind the selected listing in the
-- same transaction; do not allow reassigning an existing native site.
CREATE FUNCTION public.create_studio_site_draft_idempotent(p_listing_id uuid,p_name text,p_slug text,p_template_id text,p_expected_template_version text,p_expected_content_schema_version integer,p_request_key uuid)
RETURNS TABLE(id uuid,name text,slug text,template_id text,template_version text,content_schema_version integer,revision bigint,updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=auth.uid(); v_existing public.sites%ROWTYPE; v_created record; v_base text;
BEGIN
 IF v_user IS NULL OR p_request_key IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('site-draft-cap:'||v_user::text,0));
 SELECT s.* INTO v_existing FROM public.sites s WHERE s.user_id=v_user AND s.creation_request_key=p_request_key;
 IF FOUND AND v_existing.studio_design_id IS DISTINCT FROM p_listing_id THEN
  RAISE EXCEPTION 'Creation request key was reused with different website details' USING ERRCODE='22023';
 END IF;
 SELECT 'tpl_'||replace(d.package->>'base','-','_')||'_v1' INTO v_base FROM public.studio_designs d WHERE d.id=p_listing_id AND d.listed;
 IF NOT FOUND OR v_base IS DISTINCT FROM p_template_id THEN RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT v_created FROM public.create_site_draft_idempotent(p_name,p_slug,p_template_id,p_expected_template_version,p_expected_content_schema_version,p_request_key);
 UPDATE public.sites s SET studio_design_id=p_listing_id WHERE s.id=v_created.id AND s.user_id=v_user AND (s.studio_design_id IS NULL OR s.studio_design_id=p_listing_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing identity conflict' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT v_created.id,v_created.name,v_created.slug,v_created.template_id,v_created.template_version,v_created.content_schema_version,v_created.revision,v_created.updated_at;
END $$;
REVOKE ALL ON FUNCTION public.create_studio_site_draft_idempotent(uuid,text,text,text,text,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_studio_site_draft_idempotent(uuid,text,text,text,text,integer,uuid) TO authenticated;

CREATE FUNCTION public.get_my_studio_site_prices()
RETURNS TABLE(site_id uuid,price_overrides jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT s.id,d.price_overrides FROM public.sites s JOIN public.studio_designs d ON d.id=s.studio_design_id WHERE s.user_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION public.get_my_studio_site_prices() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_my_studio_site_prices() TO authenticated;

-- Existing order amounts, offers, affiliate calculations, and payment snapshots
-- continue through the unchanged billing path with the effective price.
DO $m$
DECLARE def text; updated text;
BEGIN
 SELECT pg_catalog.pg_get_functiondef('public.create_billing_order(uuid,integer,uuid)'::regprocedure) INTO STRICT def;
 updated:=replace(def,$old$IF NOT FOUND THEN RAISE EXCEPTION 'The selected publishing plan is unavailable' USING ERRCODE='22023'; END IF;$old$,$new$IF NOT FOUND THEN RAISE EXCEPTION 'The selected publishing plan is unavailable' USING ERRCODE='22023'; END IF;
  v_plan.price_inr:=COALESCE(
    (SELECT (d.price_overrides->>p_duration_days::text)::int FROM public.sites s JOIN public.studio_designs d ON d.id=s.studio_design_id WHERE s.id=p_site_id AND s.user_id=v_owner_id),
    v_plan.price_inr);$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected create_billing_order plan selection'; END IF;
 EXECUTE updated;
END $m$;
