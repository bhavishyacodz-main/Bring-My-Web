// Disposable PGlite coverage for owner-scoped payment search and event-date totals.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261225185000_gym_payment_search_ids.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "10000000-0000-4000-8000-000000000002";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const member = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const plan = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const paidId = "11111111-1111-4111-8111-111111111111";
const pendingId = "22222222-2222-4222-8222-222222222222";
const cancelledId = "33333333-3333-4333-8333-333333333333";

async function asOwner(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}

async function search(term, offset = 0, limit = 50, filters = {}) {
  return asOwner(owner,
    "SELECT payment_id FROM public.gym_payment_search_ids($1::uuid,$2::text,$3::integer,$4::integer,$5::text,$6::text,$7::date,$8::date,$9::uuid,$10::uuid,$11::text,$12::text)",
    [site,term,offset,limit,filters.status ?? null,filters.paymentMethod ?? null,
      filters.from ?? null,filters.to ?? null,filters.memberId ?? null,filters.reference ?? null,
      filters.memberName ?? null,filters.planName ?? null]);
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE public.sites (
      id uuid PRIMARY KEY, user_id uuid NOT NULL, template_id text NOT NULL
    );
    CREATE TABLE public.gym_members (
      id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL,
      name text NOT NULL, whatsapp_number text NOT NULL, email text NOT NULL DEFAULT ''
    );
    CREATE TABLE public.gym_membership_plans (
      id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL, name text NOT NULL
    );
    CREATE TABLE public.gym_payments (
      id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL,
      member_id uuid NOT NULL, plan_id uuid NOT NULL, amount_inr integer NOT NULL,
      payment_method text NOT NULL, status text NOT NULL, note text NOT NULL DEFAULT '',
      plan_name_snapshot text NOT NULL, paid_at timestamptz, cancelled_at timestamptz,
      created_at timestamptz NOT NULL
    );
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
  `);
  await db.exec(migration);
  await db.query("INSERT INTO public.sites(id,user_id,template_id) VALUES ($1::uuid,$2::uuid,'tpl_gym_membership_manager_v1'),($3::uuid,$4::uuid,'tpl_gym_membership_manager_v1')",
    [site,owner,otherSite,otherOwner]);
  await db.query("INSERT INTO public.gym_members(id,site_id,owner_id,name,whatsapp_number,email) VALUES ($1::uuid,$2::uuid,$3::uuid,'Rahul Sharma','+919876543210','rahul@example.test')",
    [member,site,owner]);
  await db.query("INSERT INTO public.gym_membership_plans(id,site_id,owner_id,name) VALUES ($1::uuid,$2::uuid,$3::uuid,'Monthly Plan')",
    [plan,site,owner]);
  await db.query(`
    INSERT INTO public.gym_payments(
      id,site_id,owner_id,member_id,plan_id,amount_inr,payment_method,status,note,
      plan_name_snapshot,paid_at,cancelled_at,created_at
    ) VALUES
      ($1::uuid,$4::uuid,$5::uuid,$7::uuid,$8::uuid,1000,'upi','paid','first paid record','Monthly Snapshot','2026-12-01 10:00:00+05:30',NULL,'2026-11-30 20:00:00+05:30'),
      ($2::uuid,$4::uuid,$5::uuid,$7::uuid,$8::uuid,2500,'cash','pending','monthly due','Monthly Snapshot',NULL,NULL,'2026-12-01 12:00:00+05:30'),
      ($3::uuid,$4::uuid,$5::uuid,$7::uuid,$8::uuid,500,'bank','cancelled','cancelled record','Monthly Snapshot',NULL,'2026-12-01 13:00:00+05:30','2026-11-30 21:00:00+05:30')
  `, [paidId,pendingId,cancelledId,site,owner,member,plan]);

  for (const [term,expected] of [
    ["rahul",3],["9876543210",3],["rahul@example.test",3],["Monthly Snapshot",3],
    ["cancelled record",1],["upi",1],["pending",1],["2500",1],["11111111",1],
  ]) {
    const result=await search(term);
    assert.equal(result.rows.length,expected,`payment search term ${term} should match the expected records`);
  }

  const paidOnly=await search("rahul",0,10,{status:"paid"});
  assert.equal(paidOnly.rows.length,1,"status filters must be applied before pagination");
  const pendingOnly=await search("rahul",0,10,{status:"pending"});
  assert.equal(pendingOnly.rows.length,1,"pending search results must remain independently filterable");
  const eventDate=await search("rahul",0,10,{from:"2026-12-01",to:"2026-12-01"});
  assert.equal(eventDate.rows.length,3,"date filters must use paid_at, cancelled_at or created_at by status");

  const firstPage=await search("rahul",0,1);
  const secondPage=await search("rahul",1,1);
  assert.equal(firstPage.rows.length,1);
  assert.equal(secondPage.rows.length,1);
  assert.notEqual(firstPage.rows[0].payment_id,secondPage.rows[0].payment_id,
    "payment search pagination must return distinct stable pages");

  const dailySummary=await asOwner(owner,`
    SELECT * FROM public.gym_payment_filtered_summary_readonly(
      $1::uuid,NULL,NULL,'2026-12-01'::date,'2026-12-01'::date,NULL,NULL,NULL,NULL,NULL
    )
  `,[site]);
  assert.equal(Number(dailySummary.rows[0].total_count),3,
    "paid_at, cancelled_at and created_at should each be used for their matching payment status");
  assert.equal(Number(dailySummary.rows[0].paid_total_inr),1000);
  assert.equal(Number(dailySummary.rows[0].pending_total_inr),2500);
  assert.equal(Number(dailySummary.rows[0].cancelled_total_inr),500);

  const searchedSummary=await asOwner(owner,`
    SELECT * FROM public.gym_payment_filtered_summary_readonly(
      $1::uuid,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'rahul'
    )
  `,[site]);
  assert.equal(Number(searchedSummary.rows[0].total_count),3,
    "filtered financial totals must use the same search semantics as the payment list");

  let crossTenantSearchError;
  try { await asOwner(owner,"SELECT * FROM public.gym_payment_search_ids($1::uuid,'rahul')",[otherSite]); }
  catch (error) { crossTenantSearchError=error; }
  assert.equal(crossTenantSearchError?.code,"P0002",
    "payment search must not expose another owner's records");
  let crossTenantSummaryError;
  try {
    await asOwner(owner,"SELECT * FROM public.gym_payment_filtered_summary_readonly($1::uuid)",[otherSite]);
  } catch (error) { crossTenantSummaryError=error; }
  assert.equal(crossTenantSummaryError?.code,"P0002",
    "filtered financial summaries must not expose another owner's records");

  const privileges=await db.query(`
    SELECT has_function_privilege('anon','public.gym_payment_search_ids(uuid,text,integer,integer,text,text,date,date,uuid,uuid,text,text)','EXECUTE') AS anon_search,
      has_function_privilege('authenticated','public.gym_payment_search_ids(uuid,text,integer,integer)','EXECUTE') AS owner_search,
      has_function_privilege('anon','public.gym_payment_filtered_summary_readonly(uuid,text,text,date,date,uuid,uuid,text,text,text)','EXECUTE') AS anon_summary,
      has_function_privilege('authenticated','public.gym_payment_filtered_summary_readonly(uuid,text,text,date,date,uuid,uuid,text,text,text)','EXECUTE') AS owner_summary
  `);
  assert.equal(privileges.rows[0].anon_search,false);
  assert.equal(privileges.rows[0].owner_search,true);
  assert.equal(privileges.rows[0].anon_summary,false);
  assert.equal(privileges.rows[0].owner_summary,true);
  console.log("PASS Gym payment search fields, filtered totals, event-date boundaries and tenant isolation");
} finally {
  await db.close();
}
