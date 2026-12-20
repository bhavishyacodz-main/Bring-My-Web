// Disposable PostgreSQL/PGlite regression harness for site-scoped media.
// Uses synthetic roles and rows only; never connects to hosted Supabase.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261220200000_site_scoped_private_media.sql"), "utf8");
const deletionMigration = readFileSync(resolve(root, "supabase/migrations/20261220230000_transactional_site_asset_deletion.sql"), "utf8");
let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch (cause) {
  throw new Error("PGlite is missing. Run npm ci to install the locked development dependencies.", { cause });
}

const db = await PGlite.create({ dataDir: "memory://" });
const ownerA = "10000000-0000-4000-8000-000000000001";
const ownerB = "20000000-0000-4000-8000-000000000002";
const siteA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const pathA = siteA + "/" + assetA + "/hero.webp";
let checks = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
  checks += 1;
}
async function rejected(label, action) {
  let failed = false;
  try { await action(); } catch { failed = true; }
  assert(failed, "Expected rejection: " + label);
}
async function serviceRoleQuery(sql, params = []) {
  await db.exec("SET ROLE service_role");
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}

async function asUser(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.sites (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth.users(id),
      draft_content jsonb NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL,
      file_size_limit bigint, allowed_mime_types text[]
    );
    CREATE TABLE storage.objects (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text NOT NULL REFERENCES storage.buckets(id),
      name text NOT NULL,
      owner_id text,
      UNIQUE (bucket_id, name)
    );
    ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
    CREATE POLICY sites_select_own ON public.sites FOR SELECT TO authenticated
      USING (user_id = (SELECT auth.uid()));
    GRANT USAGE ON SCHEMA public, auth, storage TO authenticated, anon, service_role;
    GRANT SELECT ON public.sites TO authenticated;
    GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated, service_role;
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT ALL ON storage.buckets TO service_role;
  `);
  await db.exec(migration);
  await db.exec(deletionMigration);
  await db.query("INSERT INTO auth.users (id) VALUES ($1::uuid), ($2::uuid)", [ownerA, ownerB]);
  await db.query("INSERT INTO public.sites (id, user_id) VALUES ($1::uuid, $2::uuid), ($3::uuid, $4::uuid)", [siteA, ownerA, siteB, ownerB]);

  const bucket = await db.query("SELECT public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'site-media'");
  assert(bucket.rows.length === 1 && bucket.rows[0].public === false, "site-media bucket must exist and remain private");
  assert(Number(bucket.rows[0].file_size_limit) === 10485760, "bucket must enforce the 10 MB maximum");
  assert(bucket.rows[0].allowed_mime_types.join(",") === "image/jpeg,image/png,image/webp,image/avif", "bucket must allow only supported image MIME types");

  const assetPrivileges = await db.query(`
    SELECT
      pg_catalog.has_table_privilege('anon', 'public.site_assets', 'SELECT') AS anon_select,
      pg_catalog.has_table_privilege('authenticated', 'public.site_assets', 'SELECT') AS auth_select,
      pg_catalog.has_table_privilege('authenticated', 'public.site_assets', 'UPDATE') AS auth_update,
      pg_catalog.has_table_privilege('authenticated', 'public.site_assets', 'INSERT') AS auth_insert,
      pg_catalog.has_table_privilege('authenticated', 'public.site_assets', 'DELETE') AS auth_delete,
      EXISTS (
        SELECT 1 FROM pg_catalog.pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'site_media_delete_restrict_clients'
          AND permissive = 'RESTRICTIVE'
      ) AS storage_delete_restricted,
      (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.site_assets'::regclass) AS rls
  `);
  const grants = assetPrivileges.rows[0];
  assert(grants.anon_select === false && grants.auth_select === true && grants.auth_update === false && grants.auth_insert === true && grants.auth_delete === false && grants.storage_delete_restricted === true && grants.rls === true,
    "asset metadata grants and RLS must enforce the browser write boundary");

  await asUser(ownerA, `
    INSERT INTO public.site_assets (id, site_id, owner_id, object_path, mime_type, byte_size)
    VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'image/webp', 2048)
  `, [assetA, siteA, ownerA, pathA]);
  await asUser(ownerA, "INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('site-media', $1, $2::text)", [pathA, ownerA]);
  await db.query("UPDATE public.sites SET draft_content = $2::jsonb WHERE id = $1::uuid", [siteA, JSON.stringify({ sections: [{ props: { items: [{ image: { assetId: assetA } }] } }] })]);

  const visible = await asUser(ownerA, "SELECT id FROM public.site_assets WHERE id = $1::uuid", [assetA]);
  assert(visible.rows.length === 1, "owner must read their own asset metadata");
  const objectVisible = await asUser(ownerA, "SELECT name FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1", [pathA]);
  assert(objectVisible.rows.length === 1, "owner must read matching private object");
  await rejected("direct authenticated metadata deletion", () => asUser(ownerA,
    "DELETE FROM public.site_assets WHERE id = $1::uuid", [assetA]));
  const directStorageDelete = await asUser(ownerA,
    "DELETE FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1 RETURNING name", [pathA]);
  assert(directStorageDelete.rows.length === 0, "restrictive Storage RLS must hide the saved-reference object from client DELETE");
  const objectAfterDirectDelete = await serviceRoleQuery(
    "SELECT name FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1", [pathA]);
  assert(objectAfterDirectDelete.rows.length === 1, "direct authenticated Storage deletion must leave the protected object intact");
  await rejected("prepare deletion of a saved-draft reference", () =>
    asUser(ownerA, "SELECT * FROM public.prepare_site_asset_deletion($1::uuid, $2::uuid)", [siteA, assetA]));
  // Simulate a privileged Storage API removal that bypasses the owner workflow:
  // the database must still refuse to remove metadata for a saved reference.
  await serviceRoleQuery("DELETE FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1", [pathA]);
  await rejected("metadata deletion for a saved-draft reference", () =>
    serviceRoleQuery("DELETE FROM public.site_assets WHERE id = $1::uuid", [assetA]));

  const assetB = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const pathB = siteA + "/" + assetB + "/unused.webp";
  await asUser(ownerA, `
    INSERT INTO public.site_assets (id, site_id, owner_id, object_path, mime_type, byte_size)
    VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'image/webp', 512)
  `, [assetB, siteA, ownerA, pathB]);
  await asUser(ownerA, "INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('site-media', $1, $2::text)", [pathB, ownerA]);
  const prepared = await asUser(ownerA,
    "SELECT * FROM public.prepare_site_asset_deletion($1::uuid, $2::uuid)", [siteA, assetB]);
  assert(prepared.rows.length === 1 && Boolean(prepared.rows[0].deletion_token),
    "owner can prepare deletion for an unreferenced asset");
  const nullTokenFinalize = await asUser(ownerA,
    "SELECT public.finalize_site_asset_deletion($1::uuid, $2::uuid, NULL::uuid) AS finalized",
    [siteA, assetB]);
  assert(nullTokenFinalize.rows[0].finalized === false,
    "finalization requires the prepared deletion token");
  const hiddenPendingMetadata = await asUser(ownerA, "SELECT id FROM public.site_assets WHERE id = $1::uuid", [assetB]);
  const hiddenPendingObject = await asUser(ownerA, "SELECT name FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1", [pathB]);
  assert(hiddenPendingMetadata.rows.length === 0 && hiddenPendingObject.rows.length === 0,
    "pending deletion hides metadata and Storage objects from the owner");
  await serviceRoleQuery("DELETE FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1", [pathB]);
  const finalized = await asUser(ownerA,
    "SELECT public.finalize_site_asset_deletion($1::uuid, $2::uuid, $3::uuid) AS finalized",
    [siteA, assetB, prepared.rows[0].deletion_token]);
  assert(finalized.rows[0].finalized === true, "metadata finalizes only after Storage API object removal");
  const removedMetadata = await db.query("SELECT id FROM public.site_assets WHERE id = $1::uuid", [assetB]);
  assert(removedMetadata.rows.length === 0, "successful Storage removal and finalization remove metadata");


  const foreignMetadata = await asUser(ownerB, "SELECT id FROM public.site_assets WHERE id = $1::uuid", [assetA]);
  const foreignObject = await asUser(ownerB, "SELECT name FROM storage.objects WHERE bucket_id = 'site-media' AND name = $1", [pathA]);
  assert(foreignMetadata.rows.length === 0 && foreignObject.rows.length === 0, "other site owner must not read asset metadata or object");

  await rejected("forged owner metadata", () => asUser(ownerA,
    "INSERT INTO public.site_assets (site_id, owner_id, object_path, mime_type, byte_size) VALUES ($1::uuid, $2::uuid, $3, 'image/webp', 10)",
    [siteB, ownerA, siteB + "/dddddddd-dddd-4ddd-8ddd-dddddddddddd/x.webp"]));
  await rejected("foreign site metadata", () => asUser(ownerA,
    "INSERT INTO public.site_assets (site_id, owner_id, object_path, mime_type, byte_size) VALUES ($1::uuid, $2::uuid, $3, 'image/webp', 10)",
    [siteB, ownerB, siteB + "/dddddddd-dddd-4ddd-8ddd-dddddddddddd/x.webp"]));
  await rejected("object without matching metadata", () => asUser(ownerA,
    "INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('site-media', $1, $2::text)",
    [siteA + "/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/orphan.webp", ownerA]));
  await rejected("wrong bucket", () => asUser(ownerA,
    "INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('public', $1, $2::text)",
    [pathA, ownerA]));
  await rejected("metadata update from browser", () => asUser(ownerA,
    "UPDATE public.site_assets SET object_path = $1 WHERE id = $2::uuid",
    [siteA + "/" + assetA + "/replaced.webp", assetA]));
  await rejected("unsupported MIME type", () => asUser(ownerA,
    "INSERT INTO public.site_assets (site_id, owner_id, object_path, mime_type, byte_size) VALUES ($1::uuid, $2::uuid, $3, 'image/svg+xml', 10)",
    [siteA, ownerA, siteA + "/ffffffff-ffff-4fff-8fff-ffffffffffff/a.svg"]));
  await rejected("zero-byte asset", () => asUser(ownerA,
    "INSERT INTO public.site_assets (site_id, owner_id, object_path, mime_type, byte_size) VALUES ($1::uuid, $2::uuid, $3, 'image/webp', 0)",
    [siteA, ownerA, siteA + "/ffffffff-ffff-4fff-8fff-ffffffffffff/empty.webp"]));
  await rejected("asset larger than 10 MB", () => asUser(ownerA,
    "INSERT INTO public.site_assets (site_id, owner_id, object_path, mime_type, byte_size) VALUES ($1::uuid, $2::uuid, $3, 'image/webp', 10485761)",
    [siteA, ownerA, siteA + "/ffffffff-ffff-4fff-8fff-ffffffffffff/large.webp"]));
  await rejected("malformed object path", () => asUser(ownerA,
    "INSERT INTO public.site_assets (site_id, owner_id, object_path, mime_type, byte_size) VALUES ($1::uuid, $2::uuid, $3, 'image/webp', 10)",
    [siteA, ownerA, siteB + "/ffffffff-ffff-4fff-8fff-ffffffffffff/foreign.webp"]));

  const anonAccess = await db.query("SELECT pg_catalog.has_table_privilege('anon', 'public.site_assets', 'SELECT') AS can_read");
  assert(anonAccess.rows[0].can_read === false, "anonymous role must not access asset metadata");

  process.stdout.write("Site-scoped media PostgreSQL/PGlite checks: " + checks + " security and constraint assertions passed. This is disposable local verification, not hosted Supabase verification.\\n");
} finally {
  await db.close();
}
