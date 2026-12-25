// Disposable PGlite contract for immutable profile identity and server timestamps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261225182000_gym_tenant_identity_and_history_protection.sql", import.meta.url), "utf8");
const functionSql = migration.match(/CREATE OR REPLACE FUNCTION public\.profiles_enforce_identity\(\)[\s\S]*?\$function\$;/)?.[0];
assert.ok(functionSql, "the migration must define the profile identity guard");
const db = await PGlite.create({ dataDir: "memory://" });
const user = "10000000-0000-4000-8000-000000000001";
const otherUser = "10000000-0000-4000-8000-000000000002";

try {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE TABLE public.profiles (id uuid PRIMARY KEY, display_name text, created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT, INSERT ON public.profiles TO authenticated; GRANT UPDATE (id, display_name) ON public.profiles TO authenticated;");
  await db.exec(functionSql);
  await db.exec("CREATE TRIGGER profiles_created_at_server_owned BEFORE INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_enforce_identity(); CREATE TRIGGER profiles_identity_immutable BEFORE UPDATE OF id, created_at ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_enforce_identity(); REVOKE ALL ON FUNCTION public.profiles_enforce_identity() FROM PUBLIC, anon, authenticated; REVOKE UPDATE (created_at) ON public.profiles FROM authenticated;");
  await db.query("INSERT INTO public.profiles(id,display_name,created_at) VALUES ($1::uuid,$2,$3::timestamptz)", [user, "Owner", "2000-01-01T00:00:00Z"]);
  const inserted = await db.query("SELECT created_at FROM public.profiles WHERE id=$1::uuid", [user]);
  assert.notEqual(new Date(inserted.rows[0].created_at).toISOString(), "2000-01-01T00:00:00.000Z", "profile creation time must be server-generated");

  await db.exec("SET ROLE authenticated");
  await db.query("UPDATE public.profiles SET display_name=$1 WHERE id=$2::uuid", ["Updated", user]);
  let identityError;
  try { await db.query("UPDATE public.profiles SET id=$1::uuid WHERE id=$2::uuid", [otherUser, user]); } catch (error) { identityError = error; }
  assert.equal(identityError?.code, "42501", "authenticated users cannot move profile identity");
  let createdAtError;
  try { await db.query("UPDATE public.profiles SET created_at=$1::timestamptz WHERE id=$2::uuid", ["2001-01-01T00:00:00Z", user]); } catch (error) { createdAtError = error; }
  assert.equal(createdAtError?.code, "42501", "authenticated users cannot rewrite profile creation time");
  await db.exec("RESET ROLE");

  const grants = await db.query("SELECT has_column_privilege('authenticated','public.profiles','id','UPDATE') AS id_update, has_column_privilege('authenticated','public.profiles','created_at','UPDATE') AS created_at_update");
  assert.equal(grants.rows[0].id_update, true, "the existing profile upsert can still update the same id");
  assert.equal(grants.rows[0].created_at_update, false, "created_at has no direct authenticated UPDATE grant");
  console.log("PASS profile identity immutability and server-owned creation timestamps");
} finally {
  await db.close();
}
