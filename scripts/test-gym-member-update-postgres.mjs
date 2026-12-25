// Disposable PGlite coverage for atomic Gym member edits and optional contact fields.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const previousMigration = readFileSync(
  new URL("../supabase/migrations/20261225184000_gym_atomic_member_consent_update.sql", import.meta.url),
  "utf8",
);
const migration = readFileSync(
  new URL("../supabase/migrations/20261225185500_gym_optional_member_contact_fields.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "10000000-0000-4000-8000-000000000002";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const member = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

async function asOwner(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("RESET ROLE");
  }
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE public.sites (id uuid PRIMARY KEY, user_id uuid NOT NULL);
    CREATE TABLE public.gym_members (
      id uuid PRIMARY KEY,
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      name text NOT NULL,
      whatsapp_number text NOT NULL,
      email text NOT NULL DEFAULT '',
      location text NOT NULL DEFAULT '',
      whatsapp_consent boolean NOT NULL DEFAULT false,
      whatsapp_consent_at timestamptz,
      whatsapp_general_consent boolean NOT NULL DEFAULT false,
      whatsapp_general_consent_at timestamptz,
      whatsapp_marketing_consent boolean NOT NULL DEFAULT false,
      whatsapp_marketing_consent_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    CREATE FUNCTION public.gym_assert_owner_access(p_site_id uuid) RETURNS uuid
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
      AS $f$
      DECLARE v_owner uuid;
      BEGIN
        SELECT site.user_id INTO v_owner FROM public.sites site
        WHERE site.id=p_site_id AND site.user_id=auth.uid();
        IF NOT FOUND THEN RAISE EXCEPTION 'Gym workspace unavailable' USING ERRCODE='P0002'; END IF;
        RETURN v_owner;
      END;
      $f$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.gym_assert_owner_access(uuid) TO authenticated;
    GRANT UPDATE ON public.gym_members TO authenticated;
  `);
  await db.exec(previousMigration);
  await db.exec(migration);
  await db.query("INSERT INTO public.sites(id,user_id) VALUES ($1::uuid,$2::uuid),($3::uuid,$4::uuid)", [site,owner,otherSite,otherOwner]);
  await db.query(`
    INSERT INTO public.gym_members(
      id,site_id,owner_id,name,whatsapp_number,email,location,
      whatsapp_consent,whatsapp_consent_at,
      whatsapp_general_consent,whatsapp_general_consent_at,
      whatsapp_marketing_consent,whatsapp_marketing_consent_at
    ) VALUES ($1::uuid,$2::uuid,$3::uuid,'Member One','+919876543210','member@example.test','Jabalpur',
      true,now()-interval '3 days',true,now()-interval '2 days',true,now()-interval '1 day')
  `, [member,site,owner]);

  const original = await db.query(`
    SELECT whatsapp_consent_at,whatsapp_general_consent_at,whatsapp_marketing_consent_at
    FROM public.gym_members WHERE id=$1::uuid
  `, [member]);
  const saved = await asOwner(owner, `
    SELECT * FROM public.gym_update_member(
      $1::uuid,$2::uuid,'Member One','+919876543210','  ','  ',true,true,true
    )
  `, [site,member]);
  assert.equal(saved.rows.length, 1, "the owner must receive the updated member");
  assert.equal(saved.rows[0].email, "", "email may be omitted");
  assert.equal(saved.rows[0].location, "", "location may be omitted");
  const preserved = await db.query(`
    SELECT email,location,whatsapp_consent_at,whatsapp_general_consent_at,whatsapp_marketing_consent_at
    FROM public.gym_members WHERE id=$1::uuid
  `, [member]);
  assert.equal(preserved.rows[0].email, "");
  assert.equal(preserved.rows[0].location, "");
  assert.equal(new Date(preserved.rows[0].whatsapp_consent_at).toISOString(), new Date(original.rows[0].whatsapp_consent_at).toISOString(),
    "unchanged renewal consent timestamp must be preserved");
  assert.equal(new Date(preserved.rows[0].whatsapp_general_consent_at).toISOString(), new Date(original.rows[0].whatsapp_general_consent_at).toISOString(),
    "unchanged general consent timestamp must be preserved");
  assert.equal(new Date(preserved.rows[0].whatsapp_marketing_consent_at).toISOString(), new Date(original.rows[0].whatsapp_marketing_consent_at).toISOString(),
    "unchanged promotional consent timestamp must be preserved");

  let invalidIndianPhoneError;
  try {
    await asOwner(owner, `
      SELECT * FROM public.gym_update_member(
        $1::uuid,$2::uuid,'Member One','+915876543210','', '',false,false,false
      )
    `, [site,member]);
  } catch (error) { invalidIndianPhoneError = error; }
  assert.equal(invalidIndianPhoneError?.code, "22023",
    "Indian mobile numbers must use the valid 6–9 starting range");

  let changedPhoneWithConsent;
  try {
    await asOwner(owner, `
      SELECT * FROM public.gym_update_member(
        $1::uuid,$2::uuid,'Member One','+919876543211','', '',true,true,false
      )
    `, [site,member]);
  } catch (error) { changedPhoneWithConsent = error; }
  assert.equal(changedPhoneWithConsent?.code, "22023",
    "a changed WhatsApp number must require consent to be re-obtained");

  const changedPhone = await asOwner(owner, `
    SELECT * FROM public.gym_update_member(
      $1::uuid,$2::uuid,'Member One','+919876543211','', '',false,false,false
    )
  `, [site,member]);
  assert.equal(changedPhone.rows[0].whatsapp_number, "+919876543211");
  const cleared = await db.query(`
    SELECT whatsapp_consent,whatsapp_consent_at,whatsapp_general_consent,
      whatsapp_general_consent_at,whatsapp_marketing_consent,whatsapp_marketing_consent_at
    FROM public.gym_members WHERE id=$1::uuid
  `, [member]);
  assert.equal(cleared.rows[0].whatsapp_consent, false);
  assert.equal(cleared.rows[0].whatsapp_consent_at, null);
  assert.equal(cleared.rows[0].whatsapp_general_consent, false);
  assert.equal(cleared.rows[0].whatsapp_general_consent_at, null);
  assert.equal(cleared.rows[0].whatsapp_marketing_consent, false);
  assert.equal(cleared.rows[0].whatsapp_marketing_consent_at, null);

  let marketingWithoutGeneral;
  try {
    await asOwner(owner, `
      SELECT * FROM public.gym_update_member(
        $1::uuid,$2::uuid,'Member One','+919876543211','', '',false,false,true
      )
    `, [site,member]);
  } catch (error) { marketingWithoutGeneral = error; }
  assert.equal(marketingWithoutGeneral?.code, "22023",
    "promotional consent cannot be enabled without general WhatsApp consent");

  let otherOwnerRead;
  try {
    await asOwner(owner, `
      SELECT * FROM public.gym_update_member(
        $1::uuid,$2::uuid,'Member One','+919876543211','', '',false,false,false
      )
    `, [otherSite,member]);
  } catch (error) { otherOwnerRead = error; }
  assert.equal(otherOwnerRead?.code, "P0002", "another owner's gym must remain inaccessible");

  const privileges = await db.query(`
    SELECT has_function_privilege('anon','public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean)','EXECUTE') AS anon_can_execute,
      has_function_privilege('authenticated','public.gym_update_member(uuid,uuid,text,text,text,text,boolean,boolean,boolean)','EXECUTE') AS owner_can_execute
  `);
  assert.equal(privileges.rows[0].anon_can_execute, false);
  assert.equal(privileges.rows[0].owner_can_execute, true);
  const tablePrivileges = await db.query("SELECT has_table_privilege('authenticated','public.gym_members','UPDATE') AS owner_can_update_directly");
  assert.equal(tablePrivileges.rows[0].owner_can_update_directly, false,
    "member edits must use the atomic consent RPC rather than direct table updates");
  console.log("PASS Gym atomic member updates, optional contact fields, consent preservation and tenant isolation");
} finally {
  await db.close();
}
