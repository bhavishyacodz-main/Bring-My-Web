// Disposable PGlite coverage for public registration eligibility, optional contacts and durable throttling.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261225186000_gym_public_optional_registration_fields.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const unavailableSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function register(phone, email = "", location = "") {
  return db.query(`
    SELECT public.gym_public_register_member(
      $1::uuid,'Public member',$2::text,$3::text,$4::text,false
    ) AS outcome
  `, [site,phone,email,location]);
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA private;
    CREATE TABLE public.sites (
      id uuid PRIMARY KEY, user_id uuid NOT NULL, template_id text NOT NULL,
      published_version integer NOT NULL
    );
    CREATE TABLE public.site_publications (site_id uuid NOT NULL, publication_version integer NOT NULL);
    CREATE TABLE public.gym_profiles (
      site_id uuid PRIMARY KEY, owner_id uuid NOT NULL,
      public_registration_day date, public_registration_count integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.gym_members (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL, owner_id uuid NOT NULL, name text NOT NULL,
      whatsapp_number text NOT NULL, email text NOT NULL DEFAULT '',
      location text NOT NULL DEFAULT '', whatsapp_consent boolean NOT NULL DEFAULT false,
      whatsapp_consent_at timestamptz,
      UNIQUE(site_id,whatsapp_number)
    );
    CREATE TABLE public.gym_public_registration_limits (
      site_id uuid NOT NULL, registration_day date NOT NULL, rate_key_hash text NOT NULL,
      attempt_count integer NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(site_id,registration_day,rate_key_hash)
    );
    CREATE TABLE private.gym_registration_rate_secret (id integer PRIMARY KEY, secret text NOT NULL);
    CREATE FUNCTION public.is_site_publication_entitled(p_site_id uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $f$ SELECT EXISTS(SELECT 1 FROM public.sites WHERE id=p_site_id) $f$;
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $f$ SELECT false $f$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
  `);
  await db.exec(migration);
  await db.query(`
    INSERT INTO public.sites(id,user_id,template_id,published_version)
    VALUES ($1::uuid,$2::uuid,'tpl_gym_membership_manager_v1',1)
  `, [site,owner]);
  await db.query("INSERT INTO public.site_publications(site_id,publication_version) VALUES ($1::uuid,1)", [site]);
  await db.query("INSERT INTO public.gym_profiles(site_id,owner_id) VALUES ($1::uuid,$2::uuid)", [site,owner]);
  await db.query("INSERT INTO private.gym_registration_rate_secret(id,secret) VALUES (1,'test-only-secret')");

  await db.exec("SET ROLE anon");
  const first = await register("9876543210");
  assert.equal(first.rows[0].outcome.code, "REGISTERED",
    "public registration must accept missing optional email and location");
  const saved = await db.query("SELECT whatsapp_number,email,location,whatsapp_consent FROM public.gym_members WHERE site_id=$1::uuid", [site]);
  assert.equal(saved.rows.length, 1);
  assert.equal(saved.rows[0].whatsapp_number, "+919876543210");
  assert.equal(saved.rows[0].email, "");
  assert.equal(saved.rows[0].location, "");
  assert.equal(saved.rows[0].whatsapp_consent, false);

  const duplicate = await register("9876543210");
  assert.equal(duplicate.rows[0].outcome.code, "ALREADY_REGISTERED",
    "duplicate registrations must not create another member");
  for (let attempt = 0; attempt < 3; attempt++) {
    const repeated = await register("9876543210");
    assert.equal(repeated.rows[0].outcome.code, "ALREADY_REGISTERED");
  }
  const throttled = await register("9876543210");
  assert.equal(throttled.rows[0].outcome.code, "REGISTRATION_LIMIT_REACHED",
    "the sixth attempt for the same phone must be durably throttled");
  await db.exec("RESET ROLE");

  let invalidEmailError;
  try {
    await db.query(`
      SELECT public.gym_public_register_member(
        $1::uuid,'Invalid email','9876543211','x@y.z','',false
      )
    `, [site]);
  } catch (error) { invalidEmailError = error; }
  assert.equal(invalidEmailError?.code, "22023", "a supplied invalid email must still be rejected");

  await db.query(`
    UPDATE public.gym_profiles SET public_registration_day=(now() AT TIME ZONE 'Asia/Kolkata')::date,
      public_registration_count=500 WHERE site_id=$1::uuid
  `, [site]);
  const dailyLimit = await db.query(`
    SELECT public.gym_public_register_member($1::uuid,'Daily limit','9876543212','','',false) AS outcome
  `, [site]);
  assert.equal(dailyLimit.rows[0].outcome.code, "DAILY_REGISTRATION_LIMIT_REACHED",
    "the per-gym daily cap must remain enforced");

  let unavailableError;
  try {
    await db.query(`
      SELECT public.gym_public_register_member($1::uuid,'Unavailable','9876543213','','',false)
    `, [unavailableSite]);
  } catch (error) { unavailableError = error; }
  assert.equal(unavailableError?.code, "P0002",
    "unpublished, unentitled or unknown gyms must not accept public registration");

  const privileges = await db.query(`
    SELECT has_function_privilege('anon','public.gym_public_register_member(uuid,text,text,text,text,boolean)','EXECUTE') AS anon_can_register,
      has_function_privilege('authenticated','public.gym_public_register_member(uuid,text,text,text,text,boolean)','EXECUTE') AS owner_can_register
  `);
  assert.equal(privileges.rows[0].anon_can_register, true);
  assert.equal(privileges.rows[0].owner_can_register, true);
  console.log("PASS Gym public registration optional contacts, duplicates, durable rate limits and publication eligibility");
} finally {
  try { await db.exec("RESET ROLE"); } catch {}
  await db.close();
}
