// Disposable PGlite contract for private schema isolation and definer RPC continuity.
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const db = await PGlite.create({ dataDir: "memory://" });
try {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA private; CREATE TABLE private.gym_registration_rate_secret (id integer PRIMARY KEY); INSERT INTO private.gym_registration_rate_secret(id) VALUES (1); CREATE FUNCTION public.read_private_secret_count() RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT count(*)::integer FROM private.gym_registration_rate_secret $$; GRANT USAGE ON SCHEMA private TO anon, authenticated; GRANT EXECUTE ON FUNCTION public.read_private_secret_count() TO anon; REVOKE USAGE ON SCHEMA private FROM anon, authenticated;");
  const grants = await db.query("SELECT has_schema_privilege('anon','private','USAGE') AS anon_usage, has_schema_privilege('authenticated','private','USAGE') AS authenticated_usage");
  assert.equal(grants.rows[0].anon_usage, false, "anonymous callers must not resolve private schema objects directly");
  assert.equal(grants.rows[0].authenticated_usage, false, "authenticated callers must not resolve private schema objects directly");
  await db.exec("SET ROLE anon");
  const result = await db.query("SELECT public.read_private_secret_count() AS count");
  await db.exec("RESET ROLE");
  assert.equal(result.rows[0].count, 1, "reviewed SECURITY DEFINER public RPCs retain their private helper access");
  console.log("PASS private schema namespace isolation with SECURITY DEFINER helper continuity");
} finally {
  await db.close();
}
