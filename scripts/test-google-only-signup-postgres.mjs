import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(
  resolve(root, "supabase/migrations/20261224000300_google_only_signup_policy.sql"),
  "utf8",
);

let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch (cause) {
  throw new Error("PGlite is missing. Run npm ci to install the locked development dependencies.", { cause });
}

const database = await PGlite.create({ dataDir: "memory://" });
try {
  await database.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE supabase_auth_admin;
  `);
  await database.exec(migration);

  const google = await database.query(
    "SELECT public.hook_bringmyweb_google_only_signup($1::jsonb) AS result",
    [JSON.stringify({ user: { app_metadata: { provider: "google" } } })],
  );
  assert.deepEqual(google.rows[0].result, {}, "Google account creation must be allowed");

  for (const provider of ["email", "github", "discord", null]) {
    const event = { user: { app_metadata: { provider } } };
    const result = await database.query(
      "SELECT public.hook_bringmyweb_google_only_signup($1::jsonb) AS result",
      [JSON.stringify(event)],
    );
    assert.equal(result.rows[0].result.error.http_code, 403, provider + " signup must be rejected");
  }

  const grants = await database.query(`
    SELECT
      pg_catalog.has_function_privilege('anon', 'public.hook_bringmyweb_google_only_signup(jsonb)', 'EXECUTE') AS anon_execute,
      pg_catalog.has_function_privilege('authenticated', 'public.hook_bringmyweb_google_only_signup(jsonb)', 'EXECUTE') AS authenticated_execute,
      pg_catalog.has_function_privilege('supabase_auth_admin', 'public.hook_bringmyweb_google_only_signup(jsonb)', 'EXECUTE') AS auth_admin_execute
  `);
  assert.equal(grants.rows[0].anon_execute, false, "anonymous clients must not execute the hook function");
  assert.equal(grants.rows[0].authenticated_execute, false, "signed-in clients must not execute the hook function");
  assert.equal(grants.rows[0].auth_admin_execute, true, "Supabase Auth must execute the hook function");

  process.stdout.write("PostgreSQL Google-only signup policy: provider decisions and function grants passed in PGlite.\n");
} finally {
  await database.close();
}
