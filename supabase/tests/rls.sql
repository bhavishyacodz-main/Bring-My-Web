-- Synthetic, transaction-scoped Auth/profile/RLS verification.
-- All rows are rolled back. Never run this against a hosted database.
BEGIN;

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'rls-user-a@example.test', '', NULL, '{}'::jsonb, '{}'::jsonb),
  ('20000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'rls-user-b@example.test', '', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb),
  ('30000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'rls-user-c@example.test', '', NULL, '{}'::jsonb, '{}'::jsonb);

DO $$
DECLARE
  v_count integer;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.profiles'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on public.profiles';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.sites'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on public.sites';
  END IF;
  SELECT count(*) INTO v_count FROM public.profiles;
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Auth insert trigger should create all three profiles; found %', v_count;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id IN (
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000003'
    )
    AND display_name IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'New profiles should not trust or copy user metadata';
  END IF;

  IF has_table_privilege('anon', 'public.profiles', 'SELECT')
     OR has_table_privilege('anon', 'public.profiles', 'INSERT')
     OR has_table_privilege('anon', 'public.profiles', 'UPDATE')
     OR has_table_privilege('anon', 'public.sites', 'SELECT')
     OR has_table_privilege('anon', 'public.sites', 'INSERT')
     OR has_table_privilege('anon', 'public.sites', 'UPDATE')
     OR has_table_privilege('anon', 'public.sites', 'DELETE') THEN
    RAISE EXCEPTION 'anon has unexpected table privileges on application tables';
  END IF;

  IF has_table_privilege('authenticated', 'public.profiles', 'DELETE')
     OR has_table_privilege('authenticated', 'public.profiles', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.profiles', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.profiles', 'TRIGGER')
     OR has_table_privilege('authenticated', 'public.sites', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.sites', 'INSERT')
     OR has_table_privilege('authenticated', 'public.sites', 'DELETE')
     OR has_table_privilege('authenticated', 'public.sites', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.sites', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.sites', 'TRIGGER')
     OR has_table_privilege('authenticated', 'public.site_assets', 'DELETE')
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'storage' AND tablename = 'objects'
         AND policyname = 'site_media_delete_restrict_authenticated'
         AND permissive = 'RESTRICTIVE'
     )
     OR NOT has_function_privilege('authenticated', 'public.prepare_site_asset_deletion(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.finalize_site_asset_deletion(uuid,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.prepare_site_asset_deletion(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.finalize_site_asset_deletion(uuid,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.save_site_draft(uuid,bigint,jsonb,integer)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.save_site_draft(uuid,bigint,jsonb,integer)', 'EXECUTE')
     OR has_table_privilege('authenticated', 'public.site_template_registry', 'SELECT')
     OR has_table_privilege('authenticated', 'public.site_template_registry', 'INSERT')
     OR has_table_privilege('authenticated', 'public.site_template_registry', 'UPDATE')
     OR has_function_privilege('anon', 'public.create_site_draft(text,text,text,text,integer)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.create_site_draft(text,text,text,text,integer)', 'EXECUTE')
     OR pg_catalog.to_regprocedure('public.create_site_draft(text,text,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected application table or RPC privileges';
  END IF;
END;
$$;

INSERT INTO public.sites (
  id, user_id, name, slug, template_id, template_version, draft_content
) VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '10000000-0000-4000-8000-000000000001',
  'User A site', 'starter', 'starter', '1.0.0',
  '{"businessName":"User A"}'::jsonb
);

-- A synthetic approved template lets this transaction test the privileged
-- registry path without publishing any real customer template.
INSERT INTO public.site_template_registry (
  template_id, template_version, content_schema_version, publication_status, default_document
) VALUES (
  'starter', '1.0.0', 1, 'published',
  '{"site":{"title":"Canonical starter","description":""},"sections":[],"registration":{"fields":[]},"metadata":{}}'::jsonb
);

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

DO $$
DECLARE
  v_count integer;
  v_rows integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.profiles;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'User A should see exactly one own profile; saw %', v_count;
  END IF;

  UPDATE public.profiles SET display_name = 'Synthetic User A'
  WHERE id = '10000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Owner should be able to update their own profile';
  END IF;

  UPDATE public.profiles SET display_name = 'Unauthorized edit'
  WHERE id = '20000000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'User A unexpectedly updated User B profile';
  END IF;

  BEGIN
    INSERT INTO public.profiles (id, display_name)
    VALUES ('30000000-0000-4000-8000-000000000003', 'Foreign profile');
    RAISE EXCEPTION 'RLS failed to reject foreign-owner profile insert';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.profiles
    SET id = '20000000-0000-4000-8000-000000000002'
    WHERE id = '10000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'RLS failed to reject profile ownership reassignment';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

DO $$
DECLARE
  v_count integer;
  v_revision bigint;
BEGIN
  SELECT count(*) INTO v_count FROM public.sites;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'User A should see exactly one own site; saw %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.save_site_draft(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    0,
    '{"businessName":"User A saved"}'::jsonb,
    1
  );
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Owner draft RPC should save exactly one matching revision';
  END IF;

  SELECT revision INTO v_revision
  FROM public.sites
  WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF v_revision <> 1 THEN
    RAISE EXCEPTION 'A successful draft save must increment revision exactly once';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.save_site_draft(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    0,
    '{"businessName":"Stale overwrite"}'::jsonb,
    1
  );
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'A stale draft revision must not be saved';
  END IF;


  SELECT count(*) INTO v_count
  FROM public.save_site_draft(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    1,
    '{"businessName":"Wrong schema version"}'::jsonb,
    2
  );
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Draft RPC must reject a changed document schema version';
  END IF;

  BEGIN
    PERFORM * FROM public.save_site_draft(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      1,
      pg_catalog.jsonb_build_object('payload', pg_catalog.repeat('x', 1000001)),
      1
    );
    RAISE EXCEPTION 'Draft RPC unexpectedly accepted a document larger than 1 MB';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.sites (user_id, name, slug, template_id, template_version, draft_content)
    VALUES ('10000000-0000-4000-8000-000000000001', 'Direct insert', 'direct-insert', 'starter', '1.0.0', '{}'::jsonb);
    RAISE EXCEPTION 'Direct authenticated site insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.sites SET revision = 99
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    RAISE EXCEPTION 'Direct authenticated site update unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.sites
    SET user_id = '20000000-0000-4000-8000-000000000002'
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    RAISE EXCEPTION 'Direct site ownership reassignment unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.sites
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    RAISE EXCEPTION 'Direct authenticated site deletion unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.sites (user_id, name, slug, template_id)
    VALUES ('20000000-0000-4000-8000-000000000002', 'Foreign site', 'foreign', 'starter');
    RAISE EXCEPTION 'RLS failed to reject foreign-owner site insert';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

SELECT pg_catalog.set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
FROM public.create_site_draft(
  'User B site', 'user-b-site', 'starter', '1.0.0', 1
);
IF v_count <> 1 THEN
  RAISE EXCEPTION 'Authenticated owner should create a site through the creation RPC';
END IF;

  BEGIN
    PERFORM * FROM public.create_site_draft(
      'Too long slug', pg_catalog.repeat('a', 65), 'starter', '1.0.0', 1
    );
    RAISE EXCEPTION 'Creation RPC unexpectedly accepted a slug longer than 64 characters';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  IF NOT EXISTS (
    SELECT 1 FROM public.sites
    WHERE user_id = '20000000-0000-4000-8000-000000000002'
      AND slug = 'user-b-site'
      AND template_version = '1.0.0'
      AND content_schema_version = 1
      AND draft_content = '{"site":{"title":"Canonical starter","description":""},"sections":[],"registration":{"fields":[]},"metadata":{}}'::jsonb
  ) THEN
    RAISE EXCEPTION 'Creation RPC must use the approved registry version and canonical starter document';
  END IF;
END;
$$;

DO $$
DECLARE
  v_count integer;
  v_rows integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.profiles;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'User B must not see User A profile; visible count was %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.sites;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'User B must not see User A site; visible count was %', v_count;
  END IF;

  SELECT count(*) INTO v_rows
  FROM public.save_site_draft(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    1,
    '{"businessName":"User B unauthorized"}'::jsonb,
    1
  );
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'User B unexpectedly saved User A site';
  END IF;

END;
$$;

ROLLBACK;
