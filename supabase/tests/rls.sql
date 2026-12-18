-- Synthetic, transaction-scoped Auth/profile/RLS verification.
-- All rows are rolled back. Never run this against a hosted database.
BEGIN;

-- The database trigger must create profiles even when Auth users have not
-- completed email confirmation. Profile creation is part of the Auth insert.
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
     OR has_table_privilege('authenticated', 'public.sites', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.sites', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.sites', 'TRIGGER') THEN
    RAISE EXCEPTION 'authenticated has excessive table privileges on application tables';
  END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

-- User A receives the profile automatically and can edit only that profile.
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

INSERT INTO public.sites (user_id, name, slug, template_id, draft_content)
VALUES (
  '10000000-0000-4000-8000-000000000001',
  'User A site', 'starter', 'starter',
  '{"businessName":"User A"}'::jsonb
);

DO $$
DECLARE
  v_count integer;
  v_rows integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.sites;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'User A should see exactly one own site; saw %', v_count;
  END IF;

  UPDATE public.sites SET name = 'User A edited site'
  WHERE user_id = '10000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Owner should be able to update their own site';
  END IF;

  BEGIN
    UPDATE public.sites
    SET user_id = '20000000-0000-4000-8000-000000000002'
    WHERE user_id = '10000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'RLS failed to reject site ownership reassignment';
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

-- A second user may use the same slug, because slug uniqueness is per owner.
SELECT pg_catalog.set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);

INSERT INTO public.sites (user_id, name, slug, template_id)
VALUES ('20000000-0000-4000-8000-000000000002', 'User B site', 'starter', 'starter');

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

  UPDATE public.sites SET name = 'Unauthorized edit'
  WHERE user_id = '10000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'User B unexpectedly updated User A site';
  END IF;

  DELETE FROM public.sites
  WHERE user_id = '10000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'User B unexpectedly deleted User A site';
  END IF;
END;
$$;

ROLLBACK;
