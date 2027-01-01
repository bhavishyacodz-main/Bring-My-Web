SET LOCAL lock_timeout='4s';
ALTER TABLE public.studio_designs
 ADD COLUMN archived boolean NOT NULL DEFAULT false,
 ADD COLUMN gallery_rank integer CHECK (gallery_rank BETWEEN 1 AND 5),
 ADD COLUMN gallery_badge text CHECK (gallery_badge IN ('Popular','Best seller','Editor pick','New')),
 ADD COLUMN custom_durations boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT archived_unlisted CHECK (NOT archived OR NOT listed);
CREATE UNIQUE INDEX studio_top_positions ON public.studio_designs(gallery_rank) WHERE listed AND gallery_rank IS NOT NULL;

CREATE FUNCTION public.manage_studio_listing(p_actor uuid,p_id uuid,p_action text,p_rank int,p_badge text,p_prices jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.studio_designs%ROWTYPE;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(172993101);
 SELECT * INTO v FROM public.studio_designs WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_action='archive' OR p_action='restore' THEN
  UPDATE public.studio_designs SET archived=(p_action='archive'),listed=false,gallery_rank=null WHERE id=p_id;
 ELSIF p_action='curate' AND v.listed THEN
  IF p_rank IS NOT NULL THEN
   UPDATE public.studio_designs SET gallery_rank=null WHERE listed AND gallery_rank=p_rank;
  END IF;
  UPDATE public.studio_designs SET gallery_rank=p_rank,gallery_badge=p_badge WHERE id=p_id;
 ELSIF p_action='plans' AND NOT v.archived THEN
  IF p_prices IS NULL OR jsonb_typeof(p_prices)<>'object' OR (SELECT count(*) FROM jsonb_each(p_prices)) NOT BETWEEN 1 AND 3
   OR EXISTS(SELECT 1 FROM jsonb_each(p_prices) WHERE key NOT IN ('3','7','15','30','90','180','365') OR jsonb_typeof(value)<>'number' OR value::text !~ '^[1-9][0-9]{0,7}$' OR value::text::int>10000000)
  THEN RAISE EXCEPTION 'Invalid plans' USING ERRCODE='22023'; END IF;
  UPDATE public.studio_designs SET price_overrides=p_prices,custom_durations=true WHERE id=p_id;
 ELSE RETURN false; END IF;
 INSERT INTO public.owner_audit_logs(actor_id,action,target_type,target_id,reason,metadata)
 VALUES(p_actor,'studio.'||p_action,'studio_design',p_id::text,'Owner gallery settings',jsonb_build_object('previous_prices',v.price_overrides,'prices',p_prices,'position',p_rank,'badge',p_badge));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.manage_studio_listing(uuid,uuid,text,int,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_studio_listing(uuid,uuid,text,int,text,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_studio_site_prices()
RETURNS TABLE(site_id uuid,price_overrides jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT s.id, CASE WHEN d.custom_durations THEN d.price_overrides||'{"_custom":true}'::jsonb ELSE d.price_overrides END
 FROM public.sites s JOIN public.studio_designs d ON d.id=s.studio_design_id WHERE s.user_id=auth.uid()
$$;

DO $m$
DECLARE def text; updated text;
BEGIN
 SELECT pg_get_functiondef('public.owner_set_studio_listing(uuid,boolean,uuid)'::regprocedure) INTO STRICT def;
 updated:=replace(def,'SET listed=p_listed WHERE id=p_id;', 'SET listed=p_listed,gallery_rank=CASE WHEN p_listed THEN gallery_rank ELSE null END WHERE id=p_id;');
 IF updated=def THEN RAISE EXCEPTION 'Unexpected listing query'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef('public.create_billing_order(uuid,integer,uuid)'::regprocedure) INTO STRICT def;
 updated:=replace(def,$old$WHERE p.template_id=v_template_id AND p.duration_days=p_duration_days AND p.is_active;$old$,$new$WHERE p.template_id=v_template_id AND p.is_active AND
 CASE WHEN EXISTS(SELECT 1 FROM public.sites s JOIN public.studio_designs d ON d.id=s.studio_design_id WHERE s.id=p_site_id AND d.custom_durations)
 THEN EXISTS(SELECT 1 FROM public.sites s JOIN public.studio_designs d ON d.id=s.studio_design_id WHERE s.id=p_site_id AND d.price_overrides ? p_duration_days::text)
 ELSE p.duration_days=p_duration_days END
 ORDER BY (p.duration_days=p_duration_days) DESC,p.duration_days LIMIT 1;$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected billing plan query'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef('public.owner_update_studio_price(uuid,uuid,integer,integer,text)'::regprocedure) INTO STRICT def;
 updated:=replace(def,'AND c.duration_days=p_duration_days AND c.is_active;', 'AND c.is_active AND (CASE WHEN v.custom_durations THEN v.price_overrides ? p_duration_days::text ELSE c.duration_days=p_duration_days END) ORDER BY c.duration_days LIMIT 1;');
 IF updated=def THEN RAISE EXCEPTION 'Unexpected price query'; END IF;
 EXECUTE updated;
END $m$;

-- A freshly authenticated OAuth session may contain AMR instead of auth_time.
CREATE OR REPLACE FUNCTION public.has_recent_authentication()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN auth.jwt()->>'auth_time' IS NOT NULL THEN
   CASE WHEN auth.jwt()->>'auth_time' ~ '^[0-9]{1,12}$' THEN
    (auth.jwt()->>'auth_time')::bigint BETWEEN floor(extract(epoch from now()))-900 AND floor(extract(epoch from now()))
    ELSE false END
 ELSE EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(auth.jwt()->'amr')='array' THEN auth.jwt()->'amr' ELSE '[]'::jsonb END) a
 WHERE a->>'method'='oauth' AND CASE WHEN a->>'timestamp' ~ '^[0-9]{1,12}$' THEN
 (a->>'timestamp')::bigint BETWEEN floor(extract(epoch from now()))-900 AND floor(extract(epoch from now())) ELSE false END) END
$$;
