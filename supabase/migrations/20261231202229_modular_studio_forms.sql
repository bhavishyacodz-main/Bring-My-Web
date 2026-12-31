-- Preserve the existing entitlement, deletion, consent, rate-limit and
-- idempotency checks. Only allow catalogue intake when the published snapshot
-- declares the named form referenced by the canonical message prefix.
SET LOCAL lock_timeout='4s';
DO $migration$
DECLARE def text; updated text;
BEGIN
 SELECT pg_catalog.pg_get_functiondef('public.submit_public_site_enquiry(uuid,text,text,text,text,boolean,text,uuid)'::regprocedure) INTO STRICT def;
 updated:=replace(def,$old$AND NOT public.is_site_deletion_pending(s.id)
  FOR UPDATE OF s;$old$,$new$AND NOT public.is_site_deletion_pending(s.id)
    AND ((publication.template_id <> 'tpl_product_catalogue_v1' AND pg_catalog.jsonb_typeof(publication.snapshot->'metadata'->'studio'->'forms') IS DISTINCT FROM 'array') OR EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(publication.snapshot->'metadata'->'studio'->'forms')='array'
        THEN publication.snapshot->'metadata'->'studio'->'forms' ELSE '[]'::jsonb END
      ) AS form(value)
      WHERE form.value->>'id' ~ '^[a-z][a-z0-9-]{0,39}$'
        AND pg_catalog.left(v_message,pg_catalog.length('[Form: '||(form.value->>'id')||'] '))='[Form: '||(form.value->>'id')||'] '
    ))
  FOR UPDATE OF s;$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected public enquiry entitlement gate'; END IF;
 def:=updated;
 updated:=replace(def,$old$v_template_id NOT IN ('tpl_digital_invitation_v1','tpl_smart_registration_v1',$old$,$new$v_template_id NOT IN ('tpl_digital_invitation_v1','tpl_smart_registration_v1','tpl_product_catalogue_v1',$new$);
 IF updated=def THEN RAISE EXCEPTION 'Unexpected public enquiry template gate'; END IF;
 EXECUTE updated;
END $migration$;
