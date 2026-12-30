// Synthetic, disposable database only. No network calls or hosted credentials.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
export const owner = "10000000-0000-4000-8000-000000000001";
export const other = "10000000-0000-4000-8000-000000000002";
export async function setup(db = awaitDefault(), { beforeRetirement = false } = {}) {
  db = await db;
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create role supabase_auth_admin;
 create schema auth; create table auth.users(id uuid primary key);
 create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner_id text, unique(bucket_id,name));
 grant usage on schema public,auth,storage to anon,authenticated,service_role;
 grant select,insert,delete on storage.objects to authenticated;`);
  // The account-level complimentary-access migration seeds this real account ID.
  // Add it to the disposable auth schema before migrations so its FK is valid.
  await db.query(
    "insert into auth.users(id) values ($1::uuid) on conflict (id) do nothing",
    ["0720392b-9889-4b4b-9360-f26018708292"],
  );
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  const migrationFiles = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const migrationVersions = new Map();
  for (const file of migrationFiles) {
    // Normalize Unicode and a possible leading BOM before validating the
    // timestamp. Keep the original filename for the subsequent file read.
    const normalizedFile = file.normalize("NFC").replace(/^\uFEFF/, "");
    const version = /^(\d{14})_/.exec(normalizedFile)?.[1];
    if (!version) {
      const codePoints = [...file].slice(0, 4).map((char) => "U+" + char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")).join(" ");
      throw Error("Migration filename has no 14-digit version: " + JSON.stringify(file) + " (leading code points: " + codePoints + ")");
    }
    const previous = migrationVersions.get(version);
    if (previous) throw Error("Duplicate Supabase migration version " + version + ": " + previous + " and " + file);
    migrationVersions.set(version, file);
  }
  for (const file of migrationFiles) {
    if (beforeRetirement && file.endsWith("_retire_legacy_site_creation.sql")) continue;
    try {
      await db.exec("begin;" + readFileSync(new URL(file, dir), "utf8") + ";commit;");
    } catch (e) {
      throw Error(file + " " + e.message + " " + e.where);
    }
  }
  await db.exec(`insert into auth.users values ('${owner}'),('${other}');`);
  return db;
}
function awaitDefault() {
  return PGlite.create({ dataDir: "memory://", extensions: { btree_gist } });
}
// Install the production creation policy after seeding historical customers.
export async function retireLegacyCreation(db) {
  const migration = new URL("../../supabase/migrations/20261230085405_retire_legacy_site_creation.sql", import.meta.url);
  await db.exec("reset role; begin;" + readFileSync(migration, "utf8") + "commit;");
}

export async function provision(db) {
  await db.exec(`set request.jwt.claim.sub='${owner}';set role authenticated;`);
  const site = (
    await db.query(
      "select id from public.create_site_draft_idempotent('Narmada','narmada','tpl_rentanything_auto_v1','1.0.0',1,gen_random_uuid())",
    )
  ).rows[0].id;
  await retireLegacyCreation(db);
  await db.exec("set role service_role");
  await db.query("select * from public.owner_grant_customer_complimentary_trial($1,$1,$2,'Approved disposable rental test')", [owner, site]);
  await db.exec("reset role; set role authenticated");
  const revision = (await db.query("select revision from public.sites where id=$1", [site])).rows[0].revision;
  await db.query("select * from public.publish_site_snapshot($1,$2,null)", [site, revision]);
  await db.exec(
    `reset role; update rental.access set self_drive=true,chauffeur=true,accepting=true where site='${site}'`,
  );
  return site;
}
export async function rpc(db, site, op, data = {}, token = null, subject = token ? null : owner) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [subject || ""]);
  await db.exec(subject ? "set role authenticated" : "set role anon");
  try {
    return (
      await db.query("select public.rental_command($1,$2,$3,$4) as result", [
        site,
        op,
        JSON.stringify(data),
        token,
      ])
    ).rows[0].result;
  } finally {
    await db.exec("reset role");
  }
}
