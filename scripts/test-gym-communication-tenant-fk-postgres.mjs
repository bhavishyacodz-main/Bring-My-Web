// Disposable PGlite contract for Gym communication tenant integrity and history retention.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const indexMigration = readFileSync(new URL("../supabase/migrations/20261225150000_gym_communication_log_member_fk_index.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261225193000_gym_communication_history_tenant_fk.sql", import.meta.url), "utf8");
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "10000000-0000-4000-8000-000000000002";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const member = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

try {
  await db.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE TABLE public.sites(id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE); CREATE TABLE public.gym_members(id uuid PRIMARY KEY, site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE, owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, UNIQUE(id,site_id,owner_id)); CREATE TABLE public.gym_communication_logs(id uuid PRIMARY KEY, site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE, owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, member_id uuid NOT NULL REFERENCES public.gym_members(id) ON DELETE CASCADE, message_type text NOT NULL, message_text text NOT NULL, idempotency_key uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,idempotency_key));");
  await db.query("INSERT INTO auth.users(id) VALUES ($1::uuid),($2::uuid)", [owner, otherOwner]);
  await db.query("INSERT INTO public.sites(id,user_id) VALUES ($1::uuid,$2::uuid),($3::uuid,$4::uuid)", [site, owner, otherSite, otherOwner]);
  await db.query("INSERT INTO public.gym_members(id,site_id,owner_id) VALUES ($1::uuid,$2::uuid,$3::uuid)", [member, site, owner]);
  await db.query("INSERT INTO public.gym_communication_logs(id,site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7::uuid)", ["dddddddd-dddd-4ddd-8ddd-dddddddddddd", site, owner, member, "welcome", "Welcome", "11111111-1111-4111-8111-111111111111"]);
  await db.exec(indexMigration);
  const memberIndex = await db.query("SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname='public' AND tablename='gym_communication_logs' AND indexname='gym_communication_logs_member_id_fk_idx'");
  assert.equal(memberIndex.rows.length, 1, "communication member FK must have a leading-column index");
  assert.match(memberIndex.rows[0].indexdef, /\(member_id\)/);
  await db.exec(migration);
  const cleanup = readFileSync(new URL("../supabase/migrations/20261229235543_remove_redundant_gym_member_index.sql", import.meta.url), "utf8");
  await assert.rejects(db.exec(cleanup), /Missing usable member-leading tenant index/);
  await db.exec(readFileSync(new URL("../supabase/migrations/20261226000100_gym_communication_history_tenant_fk_covering_index.sql", import.meta.url), "utf8"));
  await db.exec(cleanup);
  const indexes = await db.query("SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='gym_communication_logs' AND indexdef LIKE '%(member_id%'");
  assert.equal(indexes.rows.length, 1);
  assert.match(indexes.rows[0].indexdef, /\(member_id, site_id, owner_id\)/);

  const constraint = await db.query("SELECT pg_get_constraintdef(oid) AS definition, condeferrable, condeferred FROM pg_catalog.pg_constraint WHERE conrelid='public.gym_communication_logs'::regclass AND conname='gym_communication_logs_member_tenant_fkey'");
  assert.equal(constraint.rows.length, 1, "the tenant composite FK must exist");
  assert.equal(constraint.rows[0].condeferrable, true);
  assert.equal(constraint.rows[0].condeferred, true);
  assert.match(constraint.rows[0].definition, /FOREIGN KEY \(member_id, site_id, owner_id\)/);

  await db.exec("BEGIN");
  await db.exec("SET CONSTRAINTS gym_communication_logs_member_tenant_fkey IMMEDIATE");
  let crossTenantError;
  try {
    await db.query("INSERT INTO public.gym_communication_logs(id,site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7::uuid)", ["eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", otherSite, otherOwner, member, "welcome", "Wrong tenant", "22222222-2222-4222-8222-222222222222"]);
  } catch (error) { crossTenantError = error; }
  assert.equal(crossTenantError?.code, "23503", "a member from another site/owner cannot be attached to a communication log");
  await db.exec("ROLLBACK");

  await db.exec("BEGIN");
  await db.query("DELETE FROM public.gym_members WHERE id=$1::uuid", [member]);
  let memberDeleteError;
  try { await db.exec("COMMIT"); } catch (error) { memberDeleteError = error; }
  assert.equal(memberDeleteError?.code, "23503", "member deletion cannot erase retained communication history");
  await db.exec("ROLLBACK");
  const retained = await db.query("SELECT count(*)::integer AS count FROM public.gym_communication_logs WHERE member_id=$1::uuid", [member]);
  assert.equal(retained.rows[0].count, 1, "communication history remains after a rejected member deletion");

  await db.exec("BEGIN");
  await db.query("DELETE FROM public.sites WHERE id=$1::uuid", [site]);
  await db.exec("COMMIT");
  const siteCascade = await db.query("SELECT (SELECT count(*)::integer FROM public.gym_members WHERE site_id=$1::uuid) members, (SELECT count(*)::integer FROM public.gym_communication_logs WHERE site_id=$1::uuid) logs", [site]);
  assert.equal(siteCascade.rows[0].members, 0, "site deletion still removes its members");
  assert.equal(siteCascade.rows[0].logs, 0, "site deletion still removes its communication history in the same transaction");
  console.log("PASS Gym communication tenant FK, cross-tenant rejection and retained history");
} finally {
  await db.close();
}
