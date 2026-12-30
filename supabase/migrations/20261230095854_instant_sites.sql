-- Keep existing grants, order logic and entitlement checks. Reject unexpected definitions.
SET LOCAL lock_timeout='4s';
DO $m$
DECLARE r record; def text; updated text;
BEGIN
 FOR r IN SELECT conrelid::regclass AS rel, conname,pg_get_constraintdef(oid) AS body FROM pg_constraint
 WHERE connamespace='public'::regnamespace AND conname IN ('billing_orders_duration_check','commercial_plan_versions_duration_check','commercial_plan_catalog_duration_check','site_publish_entitlements_commercial_snapshot_check') LOOP
 updated:=replace(r.body,'ARRAY[7, 30, 90, 180, 365]','ARRAY[3, 7, 15, 30, 90, 180, 365]');
 IF updated=r.body THEN RAISE EXCEPTION 'Unexpected constraint %',r.conname; END IF;
 EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I, ADD CONSTRAINT %I %s',r.rel,r.conname,r.conname,updated);
 END LOOP;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='create_billing_order';
 updated:=replace(def,$old$7,30,90,180,365$old$,$new$3,7,15,30,90,180,365$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function create_billing_order'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='grant_site_publish_plan_entitlement';
 updated:=replace(def,$old$7,30,90,180,365$old$,$new$3,7,15,30,90,180,365$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function grant_site_publish_plan_entitlement'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='owner_update_commercial_plan_price';
 updated:=replace(def,$old$7,30,90,180,365$old$,$new$3,7,15,30,90,180,365$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function owner_update_commercial_plan_price'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='enforce_one_site_per_template';
 updated:=replace(def,$old$PERFORM pg_catalog.pg_advisory_xact_lock($old$,$new$IF NEW.template_id IN ('tpl_birthday_surprise_v1','tpl_digital_invitation_v1','tpl_smart_registration_v1') THEN RETURN NEW; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock($new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function enforce_one_site_per_template'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='activate_site_template_trial';
 updated:=replace(def,$old$IF NOT EXISTS ($old$,$new$IF v_site.template_id IN ('tpl_birthday_surprise_v1','tpl_digital_invitation_v1','tpl_smart_registration_v1','tpl_marriage_biodata_v1') THEN RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED'; END IF;
  IF NOT EXISTS ($new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function activate_site_template_trial'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='get_my_site_publication_entitlement';
 updated:=replace(def,$old$trial.id IS NULL$old$,$new$trial.id IS NULL AND s.template_id NOT IN ('tpl_birthday_surprise_v1','tpl_digital_invitation_v1','tpl_smart_registration_v1','tpl_marriage_biodata_v1')$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function get_my_site_publication_entitlement'; END IF;
 EXECUTE updated;
 SELECT pg_get_functiondef(oid) INTO STRICT def FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='submit_public_site_enquiry';
 updated:=replace(def,$old$v_template_id NOT IN ($old$,$new$v_template_id NOT IN ('tpl_digital_invitation_v1','tpl_smart_registration_v1',$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected function submit_public_site_enquiry'; END IF;
 EXECUTE updated;
END $m$;
ALTER TABLE public.commercial_plan_catalog DROP CONSTRAINT commercial_plan_catalog_template_check, ADD CONSTRAINT commercial_plan_catalog_template_check CHECK (template_id IN ('tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1','tpl_gym_membership_manager_v1','tpl_birthday_surprise_v1','tpl_digital_invitation_v1','tpl_smart_registration_v1','tpl_marriage_biodata_v1','tpl_interactive_resume_v1','tpl_product_catalogue_v1'));
ALTER TABLE public.billing_orders DROP CONSTRAINT billing_orders_template_check, ADD CONSTRAINT billing_orders_template_check CHECK (template_id IN ('tpl_biostudio_v1','tpl_skillbridge_education_v1','tpl_rentanything_auto_v1','tpl_gym_membership_manager_v1','tpl_birthday_surprise_v1','tpl_digital_invitation_v1','tpl_smart_registration_v1','tpl_marriage_biodata_v1','tpl_interactive_resume_v1','tpl_product_catalogue_v1'));
DO $seed$
DECLARE t record; doc jsonb; rules jsonb:=$json${"registration": {"maxFields": 0}, "sections": [{"type": "hero", "required": true, "singleton": true, "propsSchema": {"type": "object", "additionalProperties": false, "required": ["heading", "subtitle", "body", "details", "extra", "contact", "heroImageAssetId"], "properties": {"heading": {"type": "string", "maxLength": 120}, "subtitle": {"type": "string", "maxLength": 180}, "body": {"type": "string", "maxLength": 1600}, "details": {"type": "string", "maxLength": 1600}, "extra": {"type": "string", "maxLength": 1600}, "contact": {"type": "string", "maxLength": 120}, "heroImageAssetId": {"type": "string", "maxLength": 120}}}}]}$json$;
BEGIN
 FOR t IN SELECT * FROM (VALUES ('tpl_birthday_surprise_v1','Birthday Surprise'),('tpl_digital_invitation_v1','Digital Invitation'),('tpl_smart_registration_v1','Smart Registration'),('tpl_marriage_biodata_v1','Marriage Biodata'),('tpl_interactive_resume_v1','Interactive Résumé'),('tpl_product_catalogue_v1','Product Catalogue')) AS entries(id,title) LOOP
 doc:=jsonb_build_object('site',jsonb_build_object('title',t.title,'description',''),'metadata','{}'::jsonb,'registration','{"fields":[]}'::jsonb,'sections',jsonb_build_array(jsonb_build_object('type','hero','id','hero','enabled',true,'props',jsonb_build_object('heading',t.title,'subtitle','','body','','details','','extra','','contact','','heroImageAssetId',''))));
 IF NOT public.validate_template_document(doc,rules) THEN RAISE EXCEPTION 'Invalid starter'; END IF;
 INSERT INTO public.site_template_registry(template_id,template_version,content_schema_version,publication_status,default_document) VALUES(t.id,'1.0.0',2,'unpublished',doc);
 INSERT INTO public.site_template_schema_registry(template_id,template_version,content_schema_version,validation_schema) VALUES(t.id,'1.0.0',2,rules);
 UPDATE public.site_template_registry SET publication_status='published' WHERE template_id=t.id;
 END LOOP;
END $seed$;
WITH added AS (INSERT INTO public.commercial_plan_catalog(template_id,duration_days,price_inr,storage_mb,traffic_gb_per_30_days,enquiries_mode,enquiries_per_30_days,support_tier,is_active) VALUES
('tpl_birthday_surprise_v1',3,49,25,1,'in-app',NULL,'standard',true),
('tpl_birthday_surprise_v1',7,99,25,1,'in-app',NULL,'standard',true),
('tpl_digital_invitation_v1',3,79,25,1,'limited',100,'standard',true),
('tpl_digital_invitation_v1',15,149,25,1,'limited',100,'standard',true),
('tpl_smart_registration_v1',15,149,25,1,'limited',100,'standard',true),
('tpl_marriage_biodata_v1',30,149,25,1,'in-app',NULL,'standard',true),
('tpl_interactive_resume_v1',30,199,25,1,'in-app',NULL,'standard',true),
('tpl_product_catalogue_v1',30,299,25,1,'in-app',NULL,'standard',true)
RETURNING *)
INSERT INTO public.commercial_plan_versions(template_id,duration_days,version_number,snapshot,change_reason)
 SELECT template_id,duration_days,1,to_jsonb(a)-'template_id'-'duration_days'-'updated_at','Initial instant publishing plan' FROM added a;

-- Keep personal links out of discovery feeds. The shared link is still public.
CREATE OR REPLACE FUNCTION public.get_public_site_sitemap()
 RETURNS TABLE(site_id uuid, public_slug text, last_modified timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT s.id, s.public_slug, COALESCE(p.created_at, s.updated_at)
  FROM public.sites s
  JOIN public.site_publications p
    ON p.site_id = s.id
   AND p.publication_version = s.published_version
   AND p.action = 'publish'
  WHERE s.published_version IS NOT NULL
    AND s.template_id NOT IN ('tpl_birthday_surprise_v1','tpl_digital_invitation_v1','tpl_marriage_biodata_v1','tpl_interactive_resume_v1')
    AND public.is_site_publication_entitled(s.id)
    AND NOT public.is_site_deletion_pending(s.id)
    AND public.is_site_template_publicly_available(s.id)
  ORDER BY COALESCE(p.created_at, s.updated_at) DESC;
$function$
;

DO $verify$
BEGIN
 IF public.billing_commercial_schema_status_v2() IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Commercial readiness check failed';
 END IF;
END $verify$;
