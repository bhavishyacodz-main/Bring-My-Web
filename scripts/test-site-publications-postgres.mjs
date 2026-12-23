// Disposable PostgreSQL/PGlite regression harness for immutable site publications.
// Synthetic users, sites, assets and roles only. Never connects to hosted Supabase.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261221210000_immutable_site_publications.sql"), "utf8");
const entitlementMigration = readFileSync(resolve(root, "supabase/migrations/20261221235930_site_publish_entitlements.sql"), "utf8");
const trialPolicyMigration = readFileSync(resolve(root, "supabase/migrations/20261222004000_account_trial_and_commercial_policy.sql"), "utf8");
const assetBatchMigration = readFileSync(resolve(root, "supabase/migrations/20261223160607_public_site_asset_batch.sql"), "utf8");
let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch (cause) {
  throw new Error("PGlite is missing. Use the already locked development dependency; this harness does not install packages.", { cause });
}

const db = await PGlite.create({ dataDir: "memory://" });
const ownerA = "10000000-0000-4000-8000-000000000001";
const ownerB = "20000000-0000-4000-8000-000000000002";
const siteA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const assetPath = siteA + "/" + assetA + "/hero.webp";
let checks = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
  checks += 1;
}
async function rejected(label, action, code) {
  let failure;
  try { await action(); } catch (cause) { failure = cause; }
  assert(Boolean(failure), "Expected rejection: " + label);
  if (code) {
    const actualCode = failure.code ?? failure.cause?.code ?? failure.originalError?.code;
    assert(actualCode === code || String(failure.message || failure).includes(code),
      label + " must use SQLSTATE " + code + " (received " + String(actualCode) + ": " + String(failure.message || failure) + ")");
  }
}
async function asUser(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}
async function asAnon(sql, params = []) {
  await db.exec("SET ROLE anon");
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}

try {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; " +
    "CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid $$; " +
    "CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$; " +
    "CREATE TABLE auth.users (id uuid PRIMARY KEY); " +
    "CREATE TABLE public.sites (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, name text NOT NULL, slug text NOT NULL, status text NOT NULL DEFAULT 'draft', template_id text NOT NULL, template_version text NOT NULL, content_schema_version integer NOT NULL, revision bigint NOT NULL, draft_content jsonb NOT NULL); " +
    "CREATE TABLE public.site_assets (id uuid PRIMARY KEY, site_id uuid NOT NULL REFERENCES public.sites(id), owner_id uuid NOT NULL REFERENCES auth.users(id), bucket_id text NOT NULL DEFAULT 'site-media', object_path text NOT NULL, mime_type text NOT NULL, alt_text text NOT NULL DEFAULT ''); " +
    "CREATE SCHEMA storage; CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL, file_size_limit bigint, allowed_mime_types text[]); " +
    "CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL, name text NOT NULL, owner_id text, UNIQUE(bucket_id, name)); " +
    "ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY; CREATE POLICY sites_select_own ON public.sites FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid())); " +
    "ALTER TABLE public.site_assets ENABLE ROW LEVEL SECURITY; CREATE POLICY site_assets_select_own ON public.site_assets FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid())); " +
    "CREATE POLICY site_assets_insert_own ON public.site_assets FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid())); " +
    "CREATE POLICY site_assets_delete_own ON public.site_assets FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid())); " +
    "ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; CREATE POLICY site_media_select_own ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'site-media'); " +
    "CREATE POLICY site_media_insert_own ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'site-media'); " +
    "CREATE POLICY site_media_delete_own ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'site-media'); " +
    "GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role; GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role; " +
    "GRANT SELECT ON public.sites TO authenticated; GRANT SELECT, INSERT, DELETE ON public.site_assets TO authenticated; " +
    "GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated; GRANT ALL ON storage.buckets TO service_role;");
  await db.exec(migration);
  await db.exec(entitlementMigration);
  await db.exec(trialPolicyMigration);
  await db.exec(assetBatchMigration);
  await db.query("INSERT INTO auth.users (id) VALUES ($1::uuid), ($2::uuid)", [ownerA, ownerB]);
  const document = { site: { title: "Owner A" }, heroAssetId: assetA };
  await db.query(
    "INSERT INTO public.sites (id,user_id,name,slug,template_id,template_version,content_schema_version,revision,draft_content) VALUES ($1::uuid,$2::uuid,'Owner A','owner-a','tpl_biostudio_v1','1.1.0',2,7,$3::jsonb),($4::uuid,$5::uuid,'Owner B','owner-b','tpl_biostudio_v1','1.0.0',1,4,'{}'::jsonb)",
    [siteA, ownerA, JSON.stringify(document), siteB, ownerB]
  );
  await db.query(
    "INSERT INTO public.site_assets (id,site_id,owner_id,object_path,mime_type,alt_text) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,'image/webp','Hero')",
    [assetA, siteA, ownerA, assetPath]
  );
  await db.query("INSERT INTO storage.objects (bucket_id,name,owner_id) VALUES ('site-media',$1,$2)", [assetPath, ownerA]);

  await rejected("first publication without an explicit entitlement", () =>
    asUser(ownerA, "SELECT * FROM public.publish_site_snapshot($1::uuid,7,NULL)", [siteA]), "P0001");
  const beforePurchase = await asUser(ownerA,
    "SELECT id FROM public.site_publish_entitlements WHERE site_id=$1::uuid", [siteA]);
  assert(beforePurchase.rows.length === 0, "draft creation and first publish attempt must not create a free entitlement");
  await db.exec("SET ROLE service_role");
  try {
    await db.query("SELECT * FROM public.grant_site_publish_entitlement($1::uuid,$2::uuid,'pay_test_001',2592000)", [siteA, ownerA]);
  } finally { await db.exec("RESET ROLE"); }
  const first = await asUser(ownerA, "SELECT * FROM public.publish_site_snapshot($1::uuid,7,NULL)", [siteA]);
  assert(Number(first.rows[0]?.publication_version) === 1, "owner with paid entitlement must create version 1");
  const purchased = await asUser(ownerA,
    "SELECT source, starts_at, expires_at FROM public.site_publish_entitlements WHERE site_id=$1::uuid", [siteA]);
  assert(purchased.rows.length === 1 && purchased.rows[0].source === "payment",
    "publishing must use the explicit verified payment entitlement");
  assert(Date.parse(purchased.rows[0].expires_at) > Date.now(),
    "purchased publishing entitlement must be active");
  await db.exec("SET ROLE service_role");
  try {
    await db.query("SELECT * FROM public.grant_customer_complimentary_trial($1::uuid,$2::uuid)", [ownerA, siteA]);
  } finally { await db.exec("RESET ROLE"); }
  const trial = await asUser(ownerA,
    "SELECT source, expires_at FROM public.site_publish_entitlements WHERE site_id=$1::uuid AND source='complimentary'", [siteA]);
  assert(trial.rows.length === 1 && Date.parse(trial.rows[0].expires_at) > Date.now(),
    "owner-approved complimentary trial must create a separate active entitlement");
  await rejected("second complimentary trial for the same customer account", async () => {
    await db.exec("SET ROLE service_role");
    try { await db.query("SELECT * FROM public.grant_customer_complimentary_trial($1::uuid,$2::uuid)", [ownerA, siteA]); }
    finally { await db.exec("RESET ROLE"); }
  }, "P0001");
  await rejected("stale competing publish", () =>
    asUser(ownerA, "SELECT * FROM public.publish_site_snapshot($1::uuid,7,NULL)", [siteA]), "40001");
  await db.query("UPDATE public.sites SET revision=8 WHERE id=$1::uuid", [siteA]);
  const secondPublish = await asUser(ownerA, "SELECT * FROM public.publish_site_snapshot($1::uuid,8,1)", [siteA]);
  assert(Number(secondPublish.rows[0]?.publication_version) === 2, "second publish must append version 2");
  const currentAfterSecondPublish = await db.query(
    "SELECT published_version FROM public.sites WHERE id=$1::uuid", [siteA]
  );
  assert(Number(currentAfterSecondPublish.rows[0]?.published_version) === 2,
    "second publish must advance the site's current publication pointer to version 2");
  await db.query("UPDATE public.site_publish_entitlements SET starts_at=pg_catalog.now()-interval '2 seconds', expires_at=pg_catalog.now()-interval '1 second' WHERE site_id=$1::uuid", [siteA]);
  const expiredSnapshot = await asAnon("SELECT * FROM public.get_public_site_snapshot($1::uuid)", [siteA]);
  assert(expiredSnapshot.rows.length === 0, "expired entitlement must hide the public site");
  const expiredAsset = await asAnon("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed", [siteA, assetA]);
  assert(expiredAsset.rows[0]?.allowed === false, "expired entitlement must hide published media");
  const expiredBatchAssets = await asAnon("SELECT asset_id FROM public.get_public_site_assets($1::uuid,$2::uuid[])", [siteA, [assetA]]);
  assert(expiredBatchAssets.rows.length === 0, "batch resolver must hide assets after entitlement expiry");
  await rejected("rollback without active entitlement", () =>
    asUser(ownerA, "SELECT * FROM public.rollback_site_publication($1::uuid,1,2)", [siteA]), "P0001");
  await db.exec("SET ROLE service_role");
  try {
    await db.query("SELECT * FROM public.grant_site_publish_entitlement($1::uuid,$2::uuid,'pay_test_002',2592000)", [siteA, ownerA]);
  } finally { await db.exec("RESET ROLE"); }
  const rollback = await asUser(ownerA, "SELECT * FROM public.rollback_site_publication($1::uuid,1,2)", [siteA]);
  assert(Number(rollback.rows[0]?.publication_version) === 3, "rollback after entitlement renewal must append version 3");
  const renewedSnapshot = await asAnon("SELECT * FROM public.get_public_site_snapshot($1::uuid)", [siteA]);
  assert(renewedSnapshot.rows.length === 1 && Number(renewedSnapshot.rows[0].publication_version) === 3,
    "verified paid entitlement must restore public access using the new rollback version");
  const ownerHistory = await asUser(ownerA, "SELECT publication_version FROM public.site_publications WHERE site_id=$1::uuid", [siteA]);
  assert(ownerHistory.rows.length === 3, "owner must read all three immutable publication history entries");
  const foreignHistory = await asUser(ownerB, "SELECT publication_version FROM public.site_publications WHERE site_id=$1::uuid", [siteA]);
  assert(foreignHistory.rows.length === 0, "another owner must not read foreign publication history");
  await rejected("foreign-site publish", () => asUser(ownerB, "SELECT * FROM public.publish_site_snapshot($1::uuid,7,NULL)", [siteA]), "P0002");
  await db.query("UPDATE public.sites SET draft_content=$2::jsonb WHERE id=$1::uuid", [siteB, JSON.stringify(document)]);
  await rejected("foreign-site media reference", () => asUser(ownerB,
    "SELECT * FROM public.publish_site_snapshot($1::uuid,4,NULL)", [siteB]), "22023");

  await rejected("authenticated direct publication update", () => asUser(ownerA, "UPDATE public.site_publications SET snapshot='{}'::jsonb WHERE site_id=$1::uuid", [siteA]));
  await rejected("authenticated direct publication delete", () => asUser(ownerA, "DELETE FROM public.site_publications WHERE site_id=$1::uuid", [siteA]));
  await rejected("privileged publication update trigger", () => db.query("UPDATE public.site_publications SET snapshot='{}'::jsonb WHERE site_id=$1::uuid", [siteA]), "55000");
  await rejected("privileged publication delete trigger", () => db.query("DELETE FROM public.site_publications WHERE site_id=$1::uuid", [siteA]), "55000");
  await rejected("privileged publication truncate trigger", () => db.exec("TRUNCATE public.site_publications CASCADE"), "55000");
  await rejected("site deletion cannot cascade through immutable history", () => db.query("DELETE FROM public.sites WHERE id=$1::uuid", [siteA]));
  await rejected("account deletion cannot cascade through immutable history", () => db.query("DELETE FROM auth.users WHERE id=$1::uuid", [ownerA]));

  const historyAfterRollback = await asUser(ownerA,
    "SELECT publication_version, action, based_on_publication_version FROM public.site_publications WHERE site_id=$1::uuid ORDER BY publication_version DESC", [siteA]);
  assert(historyAfterRollback.rows.length === 3, "rollback must preserve all earlier history");
  assert(Number(historyAfterRollback.rows[0].publication_version) === 3 && historyAfterRollback.rows[0].action === "rollback", "new rollback must be newest history row");
  assert(Number(historyAfterRollback.rows[1].publication_version) === 2, "intermediate publication must remain unchanged");
  assert(Number(historyAfterRollback.rows[2].publication_version) === 1, "original publication must remain unchanged");
  assert(Number(historyAfterRollback.rows[0].based_on_publication_version) === 1, "rollback lineage must point to the restored version");
  await rejected("stale competing rollback", () => asUser(ownerA, "SELECT * FROM public.rollback_site_publication($1::uuid,1,2)", [siteA]), "40001");
  const secondRollback = await asUser(ownerA, "SELECT * FROM public.rollback_site_publication($1::uuid,1,3)", [siteA]);
  assert(Number(secondRollback.rows[0]?.publication_version) === 4, "a fresh rollback must append version 4");

  const anonSnapshot = await asAnon("SELECT * FROM public.get_public_site_snapshot($1::uuid)", [siteA]);
  assert(anonSnapshot.rows.length === 1 && Number(anonSnapshot.rows[0].publication_version) === 4, "anonymous read must resolve only current publication");
  const anonAsset = await asAnon("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed", [siteA, assetA]);
  assert(anonAsset.rows[0]?.allowed === true, "current publication media must be public");
  const batchAssets = await asAnon("SELECT asset_id, object_path FROM public.get_public_site_assets($1::uuid,$2::uuid[])", [siteA, [assetA]]);
  assert(batchAssets.rows.length === 1 && batchAssets.rows[0].asset_id === assetA,
    "batch resolver must return the approved asset from the current publication");
  assert(batchAssets.rows[0].object_path === assetPath, "batch resolver must return only the approved private object path");
  const batchForeign = await asAnon("SELECT asset_id FROM public.get_public_site_assets($1::uuid,$2::uuid[])", [siteB, [assetA]]);
  assert(batchForeign.rows.length === 0, "batch resolver must not cross site boundaries");
  const batchTooLarge = await asAnon("SELECT asset_id FROM public.get_public_site_assets($1::uuid,$2::uuid[])", [siteA, Array(501).fill(assetA)]);
  assert(batchTooLarge.rows.length === 0, "batch resolver must reject oversized manifests without returning paths");
  const batchPrivileges = await db.query(
    "SELECT pg_catalog.has_function_privilege('anon','public.get_public_site_assets(uuid,uuid[])','EXECUTE') AS anon_can_execute, pg_catalog.has_function_privilege('authenticated','public.get_public_site_assets(uuid,uuid[])','EXECUTE') AS authenticated_can_execute",
  );
  assert(batchPrivileges.rows[0].anon_can_execute === true && batchPrivileges.rows[0].authenticated_can_execute === true,
    "only the public-facing roles should receive the batch resolver grant");
  const anonForeignAsset = await asAnon("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed", [siteB, assetA]);
  assert(anonForeignAsset.rows[0]?.allowed === false, "asset cannot cross site boundaries");

  await db.exec("ALTER TABLE public.site_publications DISABLE TRIGGER site_publications_immutable_update_delete");
  await db.query("UPDATE public.site_publications SET snapshot='{\"tampered\":true}'::jsonb WHERE site_id=$1::uuid AND publication_version=4", [siteA]);
  await db.exec("ALTER TABLE public.site_publications ENABLE TRIGGER site_publications_immutable_update_delete");
  const publicAfterTamper = await asAnon("SELECT * FROM public.get_public_site_snapshot($1::uuid)", [siteA]);
  assert(publicAfterTamper.rows.length === 0, "public resolver must fail closed when snapshot checksum mismatches");
  const assetAfterTamper = await asAnon("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed", [siteA, assetA]);
  assert(assetAfterTamper.rows[0]?.allowed === false, "public asset access must fail closed when current snapshot checksum mismatches");
  const batchAfterTamper = await asAnon("SELECT asset_id FROM public.get_public_site_assets($1::uuid,$2::uuid[])", [siteA, [assetA]]);
  assert(batchAfterTamper.rows.length === 0, "batch resolver must fail closed when the current snapshot checksum mismatches");

  process.stdout.write("Publication PostgreSQL/PGlite contracts: " + checks + " assertions passed in disposable memory database. Not hosted Supabase verification.\n");
} finally {
  await db.close();
}
