// Disposable PGlite integration coverage for durable Gym public registration.
// Applies the source-only registration migration and its optional-contact successor
// against a minimal schema fixture, then exercises the final six-argument RPC.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const durableMigration = readFileSync(
  new URL("../supabase/migrations/20261225180000_gym_registration_durable_limits_and_communication_guards.sql", import.meta.url),
  "utf8",
);
const optionalFieldsMigration = readFileSync(
  new URL("../supabase/migrations/20261225190000_gym_public_optional_registration_fields.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

try {
  await db.exec(\`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA private;
    CREATE TABLE public.sites (id uuid PRIMARY KEY,user_id uuid NOT NULL,template_id text NOT NULL,published_version integer NOT NULL DEFAULT 1);
    CREATE TABLE public.gym_profiles (site_id uuid PRIMARY KEY,owner_id uuid NOT NULL,public_registration_day date,public_registration_count integer NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.site_publications (site_id uuid NOT NULL,publication_version integer NOT NULL,PRIMARY KEY(site_id,publication_version));
    CREATE TABLE public.site_publish_entitlements (site_id uuid NOT NULL,owner_id uuid NOT NULL,starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL);
    CREATE TABLE public.site_publish_account_overrides (owner_id uuid NOT NULL,starts_at timestamptz NOT NULL,expires_at timestamptz);
    CREATE TABLE public.gym_members (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid NOT NULL,owner_id uuid NOT NULL,
      name text NOT NULL,whatsapp_number text NOT NULL,email text NOT NULL DEFAULT '',
      location text NOT NULL DEFAULT '',whatsapp_consent boolean NOT NULL,whatsapp_consent_at timestamptz,
      whatsapp_general_consent boolean NOT NULL DEFAULT false,whatsapp_marketing_consent boolean NOT NULL DEFAULT false,
      UNIQUE(site_id,whatsapp_number)
    );
    CREATE TABLE public.gym_payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid NOT NULL,owner_id uuid NOT NULL,member_id uuid NOT NULL,status text NOT NULL);
    CREATE TABLE public.gym_communication_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid NOT NULL,owner_id uuid NOT NULL,member_id uuid NOT NULL,message_type text NOT NULL,message_text text NOT NULL,idempotency_key uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.gym_public_registration_limits (
      site_id uuid NOT NULL,registration_day date NOT NULL,rate_key_hash text NOT NULL,
      attempt_count integer NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(site_id,registration_day,rate_key_hash)
    );
    CREATE TABLE private.gym_registration_rate_secret (id smallint PRIMARY KEY,secret text NOT NULL);
    CREATE FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean)
      RETURNS boolean LANGUAGE sql AS 'SELECT true';
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid)
      RETURNS boolean LANGUAGE sql STABLE AS 'SELECT false';
    INSERT INTO public.sites(id,user_id,template_id,published_version)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000001','tpl_gym_membership_manager_v1',1);
    INSERT INTO public.gym_profiles(site_id,owner_id)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000001');
    INSERT INTO public.site_publications(site_id,publication_version)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1);
    INSERT INTO public.site_publish_entitlements(site_id,owner_id,starts_at,expires_at)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000001',now()-interval '1 day',now()+interval '1 day');
    INSERT INTO private.gym_registration_rate_secret(id,secret)
      VALUES (1,'test-only-private-secret-for-registration');
  \`);

  await db.exec(durableMigration);
  await db.exec(optionalFieldsMigration);

  const register = (name, phone, email = "", location = "", consent = false) =>
    db.query("SELECT public.gym_public_register_member($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::boolean) AS result",
      [site,name,phone,email,location,consent]);

  const first = await register("Member One","9876543210");
  assert.deepEqual(first.rows[0].result,{ok:true,code:"REGISTERED"},
    "final registration contract must accept optional email and location");
  const saved = await db.query("SELECT whatsapp_number,email,location,whatsapp_consent,whatsapp_consent_at FROM public.gym_members WHERE site_id=$1::uuid",[site]);
  assert.equal(saved.rows[0].whatsapp_number,"+919876543210");
  assert.equal(saved.rows[0].email,"");
  assert.equal(saved.rows[0].location,"");
  assert.equal(saved.rows[0].whatsapp_consent,false);
  assert.equal(saved.rows[0].whatsapp_consent_at,null);

  for(let attempt=2;attempt<=5;attempt+=1){
    const duplicate=await register("Member One","9876543210");
    assert.deepEqual(duplicate.rows[0].result,{ok:false,code:"ALREADY_REGISTERED"});
  }
  const throttled=await register("Member One","9876543210");
  assert.deepEqual(throttled.rows[0].result,{ok:false,code:"REGISTRATION_LIMIT_REACHED"});
  const rateCounter=await db.query("SELECT attempt_count FROM public.gym_public_registration_limits WHERE site_id=$1::uuid",[site]);
  assert.equal(rateCounter.rows[0].attempt_count,6,"throttled attempt counter must commit");

  const optional=await register("Member Two","09876543211"," PERSON@example.com "," Jabalpur ",true);
  assert.deepEqual(optional.rows[0].result,{ok:true,code:"REGISTERED"});
  const second=await db.query("SELECT whatsapp_number,email,location,whatsapp_consent,whatsapp_consent_at FROM public.gym_members WHERE whatsapp_number='+919876543211'");
  assert.equal(second.rows[0].whatsapp_number,"+919876543211");
  assert.equal(second.rows[0].email,"person@example.com");
  assert.equal(second.rows[0].location,"Jabalpur");
  assert.equal(second.rows[0].whatsapp_consent,true);
  assert.ok(second.rows[0].whatsapp_consent_at);

  const day=await db.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS day");
  await db.query("UPDATE public.gym_profiles SET public_registration_day=$2::date,public_registration_count=500 WHERE site_id=$1::uuid",[site,day.rows[0].day]);
  const daily=await register("Member Three","9876543212");
  assert.deepEqual(daily.rows[0].result,{ok:false,code:"DAILY_REGISTRATION_LIMIT_REACHED"});
  const rateTotals=await db.query("SELECT count(*)::integer AS phone_keys,sum(attempt_count)::integer AS attempts FROM public.gym_public_registration_limits WHERE site_id=$1::uuid",[site]);
  assert.equal(rateTotals.rows[0].phone_keys,3);
  assert.equal(rateTotals.rows[0].attempts,8,"successful, duplicate, throttled and daily-cap attempts must all persist");

  let invalidPhone;
  try{await register("Invalid","call-me-9876543213");}catch(error){invalidPhone=error;}
  assert.equal(invalidPhone?.code,"22023");

  const grants=await db.query(\`
    SELECT has_function_privilege('anon','public.gym_public_register_member(uuid,text,text,text,text,boolean)','EXECUTE') AS anon_execute,
      has_function_privilege('authenticated','public.gym_public_register_member(uuid,text,text,text,text,boolean)','EXECUTE') AS authenticated_execute,
      has_function_privilege('public','public.gym_public_register_member(uuid,text,text,text,text,boolean)','EXECUTE') AS public_execute
  \`);
  assert.equal(grants.rows[0].anon_execute,true);
  assert.equal(grants.rows[0].authenticated_execute,true);
  assert.equal(grants.rows[0].public_execute,false);

  console.log("PASS Gym registration: optional contacts, phone normalization, duplicate handling, durable throttling, daily cap, validation and RPC grants");
}finally{await db.close();}
