-- Additive birthday studio contract with immutable old schema/publications.
-- Existing drafts retain content and advance only the version pointer.
-- Keep prior orders, entitlement durations and price history.
SET LOCAL lock_timeout = '4s';
DO $upgrade$
DECLARE old_schema jsonb; new_schema jsonb; props jsonb; n integer;
BEGIN
  SELECT validation_schema INTO STRICT old_schema FROM public.site_template_schema_registry
    WHERE template_id='tpl_birthday_surprise_v1' AND template_version='1.0.0' AND content_schema_version=2;
  IF old_schema #>> '{sections,0,type}' <> 'hero' THEN RAISE EXCEPTION 'Unexpected birthday schema'; END IF;
  props := (old_schema #> '{sections,0,propsSchema,properties}') || $json$
  {
    "birthdayTheme":{"type":"string","enum":["romantic-rose","midnight-gold","pastel-dream","neon-party"]},
    "birthdayRecipient":{"type":"string","maxLength":100},
    "birthdayMilestone":{"type":"string","maxLength":100},
    "birthdaySubtitle":{"type":"string","maxLength":180},
    "birthdayIntro":{"type":"boolean"},
    "birthdayCake":{"type":"boolean"},
    "birthdayMusic":{"type":"boolean"},
    "birthdayMemories":{"type":"array","maxItems":6,"items":{"type":"object","additionalProperties":false,"required":["id","assetId","caption"],"properties":{"id":{"type":"string","maxLength":40},"assetId":{"type":"string","maxLength":120},"caption":{"type":"string","maxLength":180}}}},
    "birthdayNotes":{"type":"array","maxItems":6,"items":{"type":"object","additionalProperties":false,"required":["id","front","back"],"properties":{"id":{"type":"string","maxLength":40},"front":{"type":"string","maxLength":100},"back":{"type":"string","maxLength":500}}}}
  }$json$::jsonb;
  new_schema := jsonb_set(old_schema, '{sections,0,propsSchema,properties}',props);
  IF EXISTS (SELECT 1 FROM public.sites WHERE template_id='tpl_birthday_surprise_v1' AND
    (template_version <> '1.0.0' OR content_schema_version <> 2 OR NOT public.validate_template_document(draft_content,new_schema))) THEN
    RAISE EXCEPTION 'Existing birthday drafts require review before upgrade';
  END IF;
  INSERT INTO public.site_template_schema_registry(template_id,template_version,content_schema_version,validation_schema)
    VALUES('tpl_birthday_surprise_v1','1.1.0',2,new_schema);
  UPDATE public.site_template_registry SET template_version='1.1.0'
    WHERE template_id='tpl_birthday_surprise_v1' AND template_version='1.0.0' AND content_schema_version=2 AND publication_status='published'
      AND public.validate_template_document(default_document,new_schema);
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Birthday registry not upgraded'; END IF;
  UPDATE public.sites SET template_version='1.1.0'
    WHERE template_id='tpl_birthday_surprise_v1' AND template_version='1.0.0' AND content_schema_version=2;
END $upgrade$;

DO $pricing$
DECLARE p record; v integer; old_price integer;
BEGIN
  FOR p IN SELECT * FROM (VALUES (3,49,29),(7,99,59)) AS plans(days,previous_price,new_price) LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('commercial-price:tpl_birthday_surprise_v1:'||p.days,0));
    SELECT price_inr INTO STRICT old_price FROM public.commercial_plan_catalog
      WHERE template_id='tpl_birthday_surprise_v1' AND duration_days=p.days FOR UPDATE;
    IF old_price <> p.previous_price THEN RAISE EXCEPTION 'Birthday plan price changed independently; review migration'; END IF;
    SELECT coalesce(max(version_number),1)+1 INTO v FROM public.commercial_plan_versions
      WHERE template_id='tpl_birthday_surprise_v1' AND duration_days=p.days;
    UPDATE public.commercial_plan_catalog SET price_inr=p.new_price,updated_at=pg_catalog.now()
      WHERE template_id='tpl_birthday_surprise_v1' AND duration_days=p.days;
    INSERT INTO public.commercial_plan_versions(template_id,duration_days,version_number,snapshot,change_reason)
      SELECT template_id,duration_days,v,to_jsonb(c)-'template_id'-'duration_days'-'updated_at','Birthday Studio introductory publishing prices'
      FROM public.commercial_plan_catalog c WHERE template_id='tpl_birthday_surprise_v1' AND duration_days=p.days;
  END LOOP;
  IF public.billing_commercial_schema_status_v2() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Billing readiness check failed'; END IF;
END $pricing$;
