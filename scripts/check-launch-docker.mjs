import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { migrationVersions, isolatedEnvironment } from "./check-launch.mjs";

const env = isolatedEnvironment();
const name = "bmw-launch-pg-" + randomUUID();
const docker = (args, input) => spawnSync("docker", args, { input, env, encoding: "utf8", timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024 });
function checked(args, input) {
  const r = docker(args, input);
  if (r.status !== 0) throw Error(args[0] + ": " + (r.error?.message ?? r.stderr ?? r.stdout));
  return r.stdout;
}
if (docker(["info", "--format", "{{.ServerVersion}}"]).status !== 0) {
  console.log("SKIP: local Docker unavailable");
  process.exit(78);
}
const context = docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
if (context.status !== 0 || !/^(unix:\/\/|npipe:\/\/)/.test(context.stdout.trim())) {
  throw Error("Refusing a non-local or unverified Docker endpoint");
}
// No host port, external database URL, existing container, or mounted volume.
let created = false;
try {
  checked(["run", "-d", "--name", name, "--network", "none", "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:17"]);
  created = true;
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (docker(["exec", name, "pg_isready", "-U", "postgres"]).status === 0) { ready = true; break; }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!ready) throw Error("Fresh PostgreSQL did not become ready");
  const sql = (content) => checked(["exec", "-i", name, "psql", "-X", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], content);
  // Minimal Auth/Storage schema, separate from the real Supabase integration.
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE supabase_auth_admin;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,aud text,role text,email text,raw_app_meta_data jsonb,raw_user_meta_data jsonb);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,owner_id text, UNIQUE(bucket_id,name));
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
    GRANT SELECT,INSERT,DELETE ON storage.objects TO authenticated;
  `);
  for (const file of migrationVersions(readdirSync("supabase/migrations")).values()) {
    try { sql(readFileSync("supabase/migrations/" + file, "utf8")); }
    catch (error) { throw Error(file + ": " + error.message); }
    console.log("PASS migration " + file);
  }
  sql(readFileSync("supabase/tests/launch-rls.sql", "utf8"));
  console.log("PASS native PostgreSQL 17 fresh installation and RLS assertions");
} finally {
  if (created) checked(["rm", "-f", "-v", name]);
}
