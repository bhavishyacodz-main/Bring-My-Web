-- Run only on a newly-created disposable database; fixtures are rolled back.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'A public application table has RLS disabled';
  END IF;
  IF (SELECT count(*) FROM public.site_template_registry WHERE publication_status='published') <> 3 THEN
    RAISE EXCEPTION 'Expected exactly three published registry entries';
  END IF;
  IF public.billing_commercial_schema_status() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Commercial runtime contract is not ready';
  END IF;
  IF has_column_privilege('anon','public.site_template_registry','template_version','SELECT')
     OR has_column_privilege('authenticated','public.site_template_registry','default_document','SELECT')
     OR has_table_privilege('authenticated','public.site_template_registry','UPDATE') THEN
    RAISE EXCEPTION 'Catalogue metadata grant is broader than intended';
  END IF;
  IF has_function_privilege('anon','public.create_site_draft_idempotent(text,text,text,text,integer,uuid)','execute')
     OR has_function_privilege('authenticated','public.create_site_draft(text,text,text,text,integer)','execute') THEN
    RAISE EXCEPTION 'Unexpected direct site creation privilege';
  END IF;
  IF has_function_privilege('authenticated','public.gym_preview_payment_period(uuid,uuid,uuid,date)','execute')
     OR NOT has_function_privilege('authenticated','public.gym_preview_payment_period(uuid,uuid,uuid,date,uuid)','execute') THEN
    RAISE EXCEPTION 'Unexpected Gym preview RPC privilege';
  END IF;
END $$;

INSERT INTO auth.users (id,aud,role,email,raw_app_meta_data,raw_user_meta_data)
VALUES ('10000000-0000-4000-8000-000000000011','authenticated','authenticated','launch-a@example.test','{}','{}'),
       ('10000000-0000-4000-8000-000000000012','authenticated','authenticated','launch-b@example.test','{}','{}');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',true);
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000011","role":"authenticated"}',true);
DO $$ BEGIN
  IF (SELECT count(template_id) FROM public.site_template_registry WHERE publication_status='published') <> 3
    OR EXISTS (SELECT template_id FROM public.site_template_registry WHERE publication_status='unpublished') THEN
    RAISE EXCEPTION 'Published catalogue metadata visibility incorrect';
  END IF;
END $$;
SELECT id FROM public.create_site_draft_idempotent('Launch A','classlink-launch-a','tpl_skillbridge_education_v1','1.1.1',2,'10000000-0000-4000-8000-000000000021');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.sites) <> 1 THEN RAISE EXCEPTION 'Owner cannot see own site'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000012',true);
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000012","role":"authenticated"}',true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.sites) THEN RAISE EXCEPTION 'Tenant isolation failed'; END IF;
  IF EXISTS (SELECT 1 FROM public.gym_members) THEN RAISE EXCEPTION 'Gym tenant isolation failed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
