// Disposable PGlite coverage for paid and complimentary Gym owner access.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration=readFileSync(new URL("../supabase/migrations/20261225191000_gym_owner_write_access_source_parity.sql",import.meta.url),"utf8");
const db=await PGlite.create({dataDir:"memory://"});
const owner="10000000-0000-4000-8000-000000000001";
const otherOwner="10000000-0000-4000-8000-000000000002";
const sites=[
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  "ffffffff-ffff-4fff-8fff-ffffffffffff",
];

async function asUser(userId,sql,params=[]){
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)",[userId]);
  await db.exec("SET ROLE authenticated");
  try{return await db.query(sql,params);}
  finally{await db.exec("RESET ROLE");}
}

try{
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE public.sites(
      id uuid PRIMARY KEY,user_id uuid NOT NULL,template_id text NOT NULL,
      deletion_pending boolean NOT NULL DEFAULT false
    );
    CREATE TABLE public.site_publish_entitlements(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid NOT NULL,owner_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL
    );
    CREATE TABLE public.site_publish_account_overrides(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,expires_at timestamptz
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
      AS $f$ SELECT COALESCE((SELECT site.deletion_pending FROM public.sites site WHERE site.id=p_site_id),false) $f$;
    GRANT USAGE ON SCHEMA auth,public TO anon,authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
  `);
  await db.exec(migration);
  await db.query(`
    INSERT INTO public.sites(id,user_id,template_id,deletion_pending) VALUES
      ($1::uuid,$2::uuid,'tpl_gym_membership_manager_v1',false),
      ($3::uuid,$2::uuid,'tpl_gym_membership_manager_v1',false),
      ($4::uuid,$7::uuid,'tpl_gym_membership_manager_v1',false),
      ($5::uuid,$2::uuid,'tpl_gym_membership_manager_v1',true),
      ($6::uuid,$7::uuid,'tpl_gym_membership_manager_v1',false),
      ($8::uuid,$2::uuid,'tpl_bio_studio_v1',false)
  `,[sites[0],owner,sites[1],sites[2],sites[3],sites[4],otherOwner,sites[5]]);
  await db.query(`
    INSERT INTO public.site_publish_entitlements(site_id,owner_id,starts_at,expires_at)
    VALUES ($1::uuid,$2::uuid,now()-interval '1 day',now()+interval '1 day'),
      ($3::uuid,$5::uuid,now()-interval '2 days',now()-interval '1 day'),
      ($4::uuid,$5::uuid,now()-interval '1 day',now()+interval '1 day'),
      ($6::uuid,$2::uuid,now()-interval '1 day',now()+interval '1 day')
  `,[sites[0],owner,sites[2],sites[4],otherOwner,sites[5]]);
  await db.query("INSERT INTO public.site_publish_account_overrides(owner_id,starts_at,expires_at) VALUES ($1::uuid,now()-interval '1 day',now()+interval '1 day')",[owner]);

  const paid=await asUser(owner,"SELECT public.gym_owner_write_allowed($1::uuid) AS allowed",[sites[0]]);
  const complimentary=await asUser(owner,"SELECT public.gym_owner_write_allowed($1::uuid) AS allowed",[sites[1]]);
  const expired=await asUser(otherOwner,"SELECT public.gym_owner_write_allowed($1::uuid) AS allowed",[sites[2]]);
  const deletion=await asUser(owner,"SELECT public.gym_owner_write_allowed($1::uuid) AS allowed",[sites[3]]);
  const crossTenant=await asUser(owner,"SELECT public.gym_owner_write_allowed($1::uuid) AS allowed",[sites[4]]);
  const wrongTemplate=await asUser(owner,"SELECT public.gym_owner_write_allowed($1::uuid) AS allowed",[sites[5]]);
  assert.equal(paid.rows[0].allowed,true);
  assert.equal(complimentary.rows[0].allowed,true);
  assert.equal(expired.rows[0].allowed,false);
  assert.equal(deletion.rows[0].allowed,false);
  assert.equal(crossTenant.rows[0].allowed,false);
  assert.equal(wrongTemplate.rows[0].allowed,false);

  const privileges=await db.query(`
    SELECT has_function_privilege('anon','public.gym_owner_write_allowed(uuid)','EXECUTE') AS anon_execute,
      has_function_privilege('authenticated','public.gym_owner_write_allowed(uuid)','EXECUTE') AS owner_execute
  `);
  assert.equal(privileges.rows[0].anon_execute,false);
  assert.equal(privileges.rows[0].owner_execute,true);
  console.log("PASS Gym paid/complimentary access, expiry, deletion and tenant isolation");
}finally{await db.close();}
