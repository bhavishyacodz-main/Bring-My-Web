// Disposable PostgreSQL/PGlite media-retention lifecycle contracts.
// Synthetic users and rows only. Never connects to hosted Supabase.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mediaMigration = readFileSync(resolve(root, "supabase/migrations/20261220200000_site_scoped_private_media.sql"), "utf8");
const publicationMigration = readFileSync(resolve(root, "supabase/migrations/20261221210000_immutable_site_publications.sql"), "utf8");
const deletionMigration = readFileSync(resolve(root, "supabase/migrations/20261221220000_site_deletion_requests.sql"), "utf8");
const entitlementMigration = readFileSync(resolve(root, "supabase/migrations/20261221235930_site_publish_entitlements.sql"), "utf8");
const trialPolicyMigration = readFileSync(resolve(root, "supabase/migrations/20261222004000_account_trial_and_commercial_policy.sql"), "utf8");
const hardeningMigration = readFileSync(resolve(root, "supabase/migrations/20261222000000_harden_media_metadata_and_privileges.sql"), "utf8");
const assetDeletionMigration = readFileSync(resolve(root, "supabase/migrations/20261222001000_complete_site_asset_deletion.sql"), "utf8");
const deletionDraftGateMigration = readFileSync(resolve(root, "supabase/migrations/20261222162700_block_draft_writes_during_site_deletion.sql"), "utf8");
let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch (cause) {
  throw new Error("PGlite is missing. Use the already locked development dependency; this harness does not install packages.", { cause });
}

const db = await PGlite.create({ dataDir: "memory://" });
const ownerA = "10000000-0000-4000-8000-000000000001";
const ownerB = "20000000-0000-4000-8000-000000000002";
const ownerC = "30000000-0000-4000-8000-000000000003";
const siteA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const siteB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const assetB = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const assetC = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const assetD = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const pathFor = (site, asset) => site + "/" + asset + "/image.webp";
let checks = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
  checks += 1;
}
async function rejected(label, action, code) {
  let failure;
  try { await action(); } catch (cause) { failure = cause; }
  assert(Boolean(failure), "Expected rejection: " + label);
  if (code) assert(failure.code === code || String(failure.message || failure).includes(code), label + " must use SQLSTATE " + code);
}
async function asRole(role, userId, sql, params = [], authTime = Math.floor(Date.now() / 1000)) {
  if (userId) {
    await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
    await db.query("SELECT pg_catalog.set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: userId, auth_time: authTime })]);
  }
  await db.exec("SET ROLE " + role);
  try { return await db.query(sql, params); }
  finally { await db.exec("RESET ROLE"); }
}
const asUser = (userId, sql, params = [], authTime = Math.floor(Date.now() / 1000)) => asRole("authenticated", userId, sql, params, authTime);

try {
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; " +
    "CREATE SCHEMA auth; " +
    "CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid $$; " +
    "CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT COALESCE(NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$; " +
    "CREATE TABLE auth.users (id uuid PRIMARY KEY); " +
    "CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, display_name text); " +
    "CREATE TABLE public.site_template_registry (id integer PRIMARY KEY); " +
    "CREATE TABLE public.site_template_schema_registry (template_id text NOT NULL, template_version text NOT NULL, content_schema_version integer NOT NULL, validation_schema jsonb NOT NULL, PRIMARY KEY (template_id,template_version,content_schema_version)); " +
    // This harness exercises media lifecycle, not template-document validation. Keep a minimal validator stub so draft writes reach media-reference checks.
    "CREATE FUNCTION public.validate_template_document(jsonb,jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $ SELECT true $; " +
    "CREATE TABLE public.site_enquiries (id integer PRIMARY KEY); " +
    "CREATE SCHEMA rental; CREATE TABLE rental.trips (id integer PRIMARY KEY); " +
    "CREATE TABLE public.sites (" +
      "id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, " +
      "name text NOT NULL, slug text NOT NULL, status text NOT NULL DEFAULT 'draft', " +
      "template_id text NOT NULL, template_version text NOT NULL, content_schema_version integer NOT NULL, " +
      "revision bigint NOT NULL, draft_content jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), " +
      "updated_at timestamptz NOT NULL DEFAULT now()); " +
    "ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY; " +
    "CREATE POLICY sites_select_own ON public.sites FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid())); " +
    "GRANT SELECT ON public.sites TO authenticated; " +
    "CREATE SCHEMA storage; " +
    "CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL, file_size_limit bigint, allowed_mime_types text[]); " +
    "CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL REFERENCES storage.buckets(id), name text NOT NULL, owner_id text, UNIQUE(bucket_id,name)); " +
    "ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; " +
    "GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role; " +
    "GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role; " +
    "GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role; " +
    "GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated; " +
    "GRANT SELECT ON storage.objects TO anon; " +
    "GRANT ALL ON storage.buckets TO service_role;"
  );

  await db.exec(mediaMigration);
  await db.exec(publicationMigration);
  await db.exec(deletionMigration);
  await db.exec(entitlementMigration);
  await db.exec(trialPolicyMigration);
  await db.exec(hardeningMigration);
  await db.exec(assetDeletionMigration);
  await db.exec(deletionDraftGateMigration);

  await db.query("INSERT INTO public.site_template_schema_registry (template_id,template_version,content_schema_version,validation_schema) VALUES ('tpl_biostudio_v1','1.1.0',2,'{\"sections\":[],\"registration\":{}}'::jsonb)");
  await db.query("INSERT INTO auth.users (id) VALUES ($1::uuid),($2::uuid),($3::uuid)", [ownerA, ownerB, ownerC]);
  await db.query("INSERT INTO public.profiles (id,display_name) VALUES ($1::uuid,$2)", [ownerC,"Disposable account"]);
  await db.query(
    "INSERT INTO public.sites (id,user_id,name,slug,template_id,template_version,content_schema_version,revision,draft_content) " +
    "VALUES ($1::uuid,$2::uuid,'Owner A','owner-a','tpl_biostudio_v1','1.1.0',2,7,$3::jsonb), " +
    "($4::uuid,$5::uuid,'Owner B','owner-b','tpl_biostudio_v1','1.1.0',2,3,'{}'::jsonb)",
    [siteA, ownerA, JSON.stringify({ site: { title: "A" }, heroAssetId: assetA }), siteB, ownerB]
  );

  for (const [asset, site, owner] of [[assetA,siteA,ownerA],[assetB,siteA,ownerA],[assetC,siteB,ownerB]]) {
    const path = pathFor(site, asset);
    await db.query(
      "INSERT INTO public.site_assets (id,site_id,owner_id,bucket_id,object_path,mime_type,byte_size) " +
      "VALUES ($1::uuid,$2::uuid,$3::uuid,'site-media',$4,'image/webp',64)",
      [asset,site,owner,path]
    );
    await db.query("INSERT INTO storage.objects (bucket_id,name,owner_id) VALUES ('site-media',$1,$2)",[path,owner]);
  }

  const bucket = await db.query("SELECT public FROM storage.buckets WHERE id='site-media'");
  assert(bucket.rows.length === 1 && bucket.rows[0].public === false, "site-media bucket must remain private");
  const previewAcl = await db.query(
    "SELECT pg_catalog.has_table_privilege('authenticated','public.site_assets','DELETE') AS can_delete_metadata"
  );
  assert(previewAcl.rows[0].can_delete_metadata === false, "authenticated users must delete metadata only through the guarded RPC");
  const serviceRoleAcl = await db.query(
    "SELECT pg_catalog.has_table_privilege('service_role','public.sites','DELETE') AS sites_delete, " +
    "pg_catalog.has_table_privilege('service_role','public.site_assets','DELETE') AS assets_delete, " +
    "pg_catalog.has_table_privilege('service_role','public.site_deletion_requests','TRUNCATE') AS deletion_truncate, " +
    "pg_catalog.has_table_privilege('service_role','public.site_enquiries','SELECT') AS enquiries_select, " +
    "pg_catalog.has_table_privilege('service_role','rental.trips','SELECT') AS rental_select"
  );
  assert(serviceRoleAcl.rows[0].sites_delete === false &&
    serviceRoleAcl.rows[0].assets_delete === false &&
    serviceRoleAcl.rows[0].deletion_truncate === false &&
    serviceRoleAcl.rows[0].enquiries_select === false &&
    serviceRoleAcl.rows[0].rental_select === false,
    "service_role must not have direct destructive access to customer site tables");
  await rejected("direct authenticated media metadata insert", () =>
    asUser(ownerA,
      "INSERT INTO public.site_assets (id,site_id,owner_id,bucket_id,object_path,mime_type,byte_size) " +
      "VALUES ($1::uuid,$2::uuid,$3::uuid,'site-media',$4,'image/webp',64)",
      [assetD,siteA,ownerA,pathFor(siteA,assetD)]));
  const reservedAsset = await asUser(ownerA,
    "SELECT * FROM public.create_site_asset_metadata($1::uuid,$2::uuid,$3,'image/webp',64,'Reserved image')",
    [assetD,siteA,pathFor(siteA,assetD)]);
  assert(reservedAsset.rows.length === 1 && reservedAsset.rows[0].id === assetD &&
    reservedAsset.rows[0].site_id === siteA && Number(reservedAsset.rows[0].byte_size) === 64,
    "authenticated owners should reserve validated media metadata through the RPC");
  await db.query("INSERT INTO storage.objects (bucket_id,name,owner_id) VALUES ('site-media',$1,$2)",
    [pathFor(siteA,assetD),ownerA]);
  const mediaAvailable = await asUser(ownerA,
    "SELECT public.site_media_references_available($1::uuid,ARRAY[$2::uuid]) AS available",[siteA,assetA]);
  assert(mediaAvailable.rows[0].available === true,
    "publication media preflight should confirm owned metadata and physical Storage object");
  const foreignMedia = await asUser(ownerA,
    "SELECT public.site_media_references_available($1::uuid,ARRAY[$2::uuid]) AS available",[siteA,assetC]);
  assert(foreignMedia.rows[0].available === false,
    "publication media preflight must reject another customer's asset");
  const emptyMedia = await asUser(ownerA,
    "SELECT public.site_media_references_available($1::uuid,ARRAY[]::uuid[]) AS available",[siteA]);
  assert(emptyMedia.rows[0].available === true,
    "a website with no image references should pass media preflight");

  const noTrialBeforeApproval = await db.query(
    "SELECT id FROM public.site_publish_entitlements WHERE owner_id=$1::uuid AND source='complimentary'", [ownerA]);
  assert(noTrialBeforeApproval.rows.length === 0,
    "media lifecycle setup must not receive an automatic complimentary entitlement");
  await db.exec("SET ROLE service_role");
  try {
    await db.query("SELECT * FROM public.grant_customer_complimentary_trial($1::uuid,$2::uuid)", [ownerA, siteA]);
  } finally { await db.exec("RESET ROLE"); }
  const first = await asUser(ownerA,
    "SELECT * FROM public.publish_site_snapshot($1::uuid,7,NULL)",[siteA]);
  assert(Number(first.rows[0].publication_version) === 1, "publish should create first immutable version");
  const complimentary = await db.query(
    "SELECT source, starts_at, expires_at FROM public.site_publish_entitlements WHERE site_id=$1::uuid",[siteA]);
  assert(complimentary.rows.length === 1 && complimentary.rows[0].source === "complimentary",
    "owner-approved trial should create exactly one complimentary entitlement");
  const firstExpiry = new Date(complimentary.rows[0].expires_at).getTime();
  const firstStart = new Date(complimentary.rows[0].starts_at).getTime();
  assert(firstExpiry - firstStart === 24 * 60 * 60 * 1000,
    "complimentary publishing access must last exactly 24 hours");

  // A published asset remains protected even after the current draft stops using it.
  const saved = await asUser(ownerA,
    "SELECT * FROM public.save_site_draft($1::uuid,7,$2::jsonb,2)",
    [siteA,JSON.stringify({site:{title:"A without hero"}})]);
  assert(Number(saved.rows[0].revision) === 8, "draft without the old media should save");
  const second = await asUser(ownerA,
    "SELECT * FROM public.publish_site_snapshot($1::uuid,8,1)",[siteA]);
  assert(Number(second.rows[0].publication_version) === 2, "republishing during an active pass should work");
  const afterRepublish = await db.query(
    "SELECT expires_at FROM public.site_publish_entitlements WHERE site_id=$1::uuid AND source='complimentary'",[siteA]);
  assert(new Date(afterRepublish.rows[0].expires_at).getTime() === firstExpiry,
    "republishing must not extend the complimentary period");

  await db.query("UPDATE public.site_publish_entitlements SET starts_at=pg_catalog.now()-interval '1 day 1 second', expires_at=pg_catalog.now()-interval '1 second' WHERE site_id=$1::uuid",[siteA]);
  const expiredPublic = await asRole("anon", null,
    "SELECT * FROM public.get_public_site_snapshot($1::uuid)",[siteA]);
  assert(expiredPublic.rows.length === 0, "expired entitlement must stop public website access");
  await rejected("publishing after entitlement expiry", () =>
    asUser(ownerA,"SELECT * FROM public.publish_site_snapshot($1::uuid,8,2)",[siteA]),"PUBLISH_ENTITLEMENT_REQUIRED");
  await rejected("authenticated customer cannot grant paid access", () =>
    asUser(ownerA,"SELECT * FROM public.grant_site_publish_entitlement($1::uuid,$2::uuid,'forged',86400)",[siteA,ownerA]));
  const paid = await asRole("service_role", null,
    "SELECT * FROM public.grant_site_publish_entitlement($1::uuid,$2::uuid,$3,86400)",[siteA,ownerA,"payment-ref-001"]);
  const paidAgain = await asRole("service_role", null,
    "SELECT * FROM public.grant_site_publish_entitlement($1::uuid,$2::uuid,$3,86400)",[siteA,ownerA,"payment-ref-001"]);
  assert(paid.rows[0].entitlement_id === paidAgain.rows[0].entitlement_id,
    "payment reference retries must be idempotent");
  const renewed = await asUser(ownerA,
    "SELECT * FROM public.publish_site_snapshot($1::uuid,8,2)",[siteA]);
  assert(Number(renewed.rows[0].publication_version) === 3, "verified paid entitlement should restore publishing");
  const restoredPublic = await asRole("anon", null,
    "SELECT * FROM public.get_public_site_snapshot($1::uuid)",[siteA]);
  assert(restoredPublic.rows.length === 1, "active renewed entitlement should restore public access");
  const blockedHistoricalDelete = await asUser(ownerA,
    "DELETE FROM storage.objects WHERE bucket_id='site-media' AND name=$1 RETURNING name",
    [pathFor(siteA,assetA)]);
  assert(blockedHistoricalDelete.rows.length === 0, "Storage RLS must retain media referenced by any historical publication");
  const stillPresent = await db.query("SELECT id FROM public.site_assets WHERE id=$1::uuid",[assetA]);
  assert(stillPresent.rows.length === 1, "historically referenced asset metadata must remain");

  // Even privileged metadata deletion must not break an immutable historical snapshot.
  await db.query("DELETE FROM storage.objects WHERE bucket_id='site-media' AND name=$1",[pathFor(siteA,assetA)]);
  await rejected("privileged metadata delete cannot remove publication-retained media", () =>
    db.query("DELETE FROM public.site_assets WHERE id=$1::uuid",[assetA]), "23514");
  await db.query("INSERT INTO storage.objects (bucket_id,name,owner_id) VALUES ('site-media',$1,$2)",
    [pathFor(siteA,assetA),ownerA]);

  await rejected("publication-retained asset cannot be prepared for deletion", () =>
    asUser(ownerA,"SELECT * FROM public.prepare_site_asset_deletion($1::uuid,$2::uuid)",[siteA,assetA]),"23514");

  // Unused assets require a durable prepare -> Storage delete -> finalize sequence.
  const preparedDelete = await asUser(ownerA,
    "SELECT * FROM public.prepare_site_asset_deletion($1::uuid,$2::uuid)",[siteA,assetB]);
  assert(preparedDelete.rows.length === 1 && typeof preparedDelete.rows[0].deletion_token === "string",
    "unused media should receive a deletion reservation token");
  const pendingReservations = await asUser(ownerA,
    "SELECT * FROM public.list_site_asset_deletion_reservations($1::uuid)",[siteA]);
  assert(pendingReservations.rows.length === 1 &&
    pendingReservations.rows[0].deletion_token === preparedDelete.rows[0].deletion_token,
    "owner can discover a durable pending media cleanup reservation");
  const removedObject = await asUser(ownerA,
    "DELETE FROM storage.objects WHERE bucket_id='site-media' AND name=$1 RETURNING name",
    [pathFor(siteA,assetB)]);
  assert(removedObject.rows.length === 1, "only prepared private media should be deletable");
  const removedMetadata = await asUser(ownerA,
    "SELECT public.finalize_site_asset_deletion($1::uuid,$2::uuid,$3::uuid) AS deleted",
    [siteA,assetB,preparedDelete.rows[0].deletion_token]);
  assert(removedMetadata.rows[0].deleted === true, "metadata should finalize only after Storage removal");
  const missingAsset = await db.query("SELECT id FROM public.site_assets WHERE id=$1::uuid",[assetB]);
  assert(missingAsset.rows.length === 0, "successful cleanup should remove metadata");

  // A failed Storage request must leave a retryable reservation, not a permanent orphan.
  const interrupted = await asUser(ownerA,
    "SELECT * FROM public.prepare_site_asset_deletion($1::uuid,$2::uuid)",[siteA,assetD]);
  assert(interrupted.rows.length === 1, "interrupted cleanup should retain its reservation");
  await rejected("draft cannot acquire media reserved for deletion", () =>
    asUser(ownerA,"SELECT * FROM public.save_site_draft($1::uuid,8,$2::jsonb,2)",
      [siteA,JSON.stringify({site:{},heroAssetId:assetD})]),"22023");
  const retryList = await asUser(ownerA,
    "SELECT * FROM public.list_site_asset_deletion_reservations($1::uuid)",[siteA]);
  const retryEntry = retryList.rows.find((row) => row.asset_id === assetD);
  assert(retryEntry && retryEntry.deletion_token === interrupted.rows[0].deletion_token,
    "cleanup recovery must return the same token while Storage removal is pending");
  const retryAgain = await asUser(ownerA,
    "SELECT * FROM public.prepare_site_asset_deletion($1::uuid,$2::uuid)",[siteA,assetD]);
  assert(retryAgain.rows[0].deletion_token === interrupted.rows[0].deletion_token,
    "repeated prepare must be idempotent after an interrupted request");
  const retryObject = await asUser(ownerA,
    "DELETE FROM storage.objects WHERE bucket_id='site-media' AND name=$1 RETURNING name",
    [pathFor(siteA,assetD)]);
  assert(retryObject.rows.length === 1, "owner can retry the pending Storage removal");
  await rejected("re-uploading bytes after deletion has been reserved", () =>
    asUser(ownerA,
      "INSERT INTO storage.objects (bucket_id,name,owner_id) VALUES ('site-media',$1,$2)",
      [pathFor(siteA,assetD),ownerA]), "42501");
  const retryFinalized = await asUser(ownerA,
    "SELECT public.finalize_site_asset_deletion($1::uuid,$2::uuid,$3::uuid) AS deleted",
    [siteA,assetD,interrupted.rows[0].deletion_token]);
  assert(retryFinalized.rows[0].deleted === true, "retry can finalize metadata after Storage removal");
  const recoveredAsset = await db.query("SELECT id FROM public.site_assets WHERE id=$1::uuid",[assetD]);
  assert(recoveredAsset.rows.length === 0, "recovered cleanup removes the orphaned metadata");

  const preparedB = await asUser(ownerB,
    "SELECT * FROM public.prepare_site_asset_deletion($1::uuid,$2::uuid)",[siteB,assetC]);
  await rejected("metadata cannot be finalized before Storage bytes", () =>
    asUser(ownerB,"SELECT public.finalize_site_asset_deletion($1::uuid,$2::uuid,$3::uuid)",
      [siteB,assetC,preparedB.rows[0].deletion_token]),"23514");
  await rejected("direct authenticated metadata delete is revoked", () =>
    asUser(ownerB,"DELETE FROM public.site_assets WHERE id=$1::uuid",[assetC]));

  // Owner B cannot remove owner A's object through Storage RLS.
  const foreignDelete = await asUser(ownerB,
    "DELETE FROM storage.objects WHERE bucket_id='site-media' AND name=$1 RETURNING name",
    [pathFor(siteA,assetA)]);
  assert(foreignDelete.rows.length === 0, "foreign owner cannot delete another site's object");

  // The draft RPC verifies both metadata and object existence while holding the site row.
  await rejected("draft cannot acquire a reference to a deleted object", () =>
    asUser(ownerA,"SELECT * FROM public.save_site_draft($1::uuid,8,$2::jsonb,2)",
      [siteA,JSON.stringify({site:{},heroAssetId:assetB})]),"22023");

  // A new publication and rollback retain the original asset across every version.
  const fourth = await asUser(ownerA,
    "SELECT * FROM public.publish_site_snapshot($1::uuid,8,3)",[siteA]);
  assert(Number(fourth.rows[0].publication_version) === 4, "fourth publication should append version 4");
  const rollback = await asUser(ownerA,
    "SELECT * FROM public.rollback_site_publication($1::uuid,1,4)",[siteA]);
  assert(Number(rollback.rows[0].publication_version) === 5, "rollback should append version 5");
  const retained = await db.query("SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed",[siteA,assetA]);
  assert(retained.rows[0].allowed === true, "rollback target media must still be available to the public renderer");

  await rejected("site deletion cannot cascade through retained assets or history", () =>
    db.query("DELETE FROM public.sites WHERE id=$1::uuid",[siteA]));
  await rejected("account deletion cannot cascade through retained assets or history", () =>
    db.query("DELETE FROM auth.users WHERE id=$1::uuid",[ownerA]));
  await rejected("site deletion cannot orphan an unpublished asset", () =>
    db.query("DELETE FROM public.sites WHERE id=$1::uuid",[siteB]));
  await rejected("account deletion cannot orphan an unpublished asset", () =>
    db.query("DELETE FROM auth.users WHERE id=$1::uuid",[ownerB]));

  // Empty accounts may cascade their minimal profile; accounts with retained site data remain blocked.
  await db.query("DELETE FROM auth.users WHERE id=$1::uuid",[ownerC]);
  const deletedProfile = await db.query("SELECT id FROM public.profiles WHERE id=$1::uuid",[ownerC]);
  assert(deletedProfile.rows.length === 0, "empty account deletion should cascade its minimal profile");

  // Even a privileged stale draft cannot publish a reference after its object is gone.
  await db.query("UPDATE public.sites SET draft_content=$2::jsonb WHERE id=$1::uuid",
    [siteA,JSON.stringify({site:{},heroAssetId:assetB})]);
  const deletionGateRevisionResult = await db.query(
    "SELECT revision FROM public.sites WHERE id=$1::uuid", [siteA]);
  const deletionGateRevision = Number(deletionGateRevisionResult.rows[0].revision);
  assert(Number.isInteger(deletionGateRevision) && deletionGateRevision > 0,
    "deletion-gate checks must use the current site revision after publication rollback");
  await rejected("publish rejects metadata whose Storage object is missing", () =>
    asUser(ownerA,"SELECT * FROM public.publish_site_snapshot($1::uuid,$2,5)",[siteA,deletionGateRevision]),"22023");


  const unusedAsset = "11111111-1111-4111-8111-111111111111";
  await db.query(
    "INSERT INTO public.site_assets (id,site_id,owner_id,bucket_id,object_path,mime_type,byte_size) VALUES ($1::uuid,$2::uuid,$3::uuid,'site-media',$4,'image/webp',64)",
    [unusedAsset,siteA,ownerA,pathFor(siteA,unusedAsset)]
  );
  await db.query("INSERT INTO storage.objects (bucket_id,name,owner_id) VALUES ('site-media',$1,$2)",
    [pathFor(siteA,unusedAsset),ownerA]);

  // Restore a valid draft so the next assertions exercise the deletion gate, not the earlier missing-media gate.
  await db.query("UPDATE public.sites SET draft_content=$2::jsonb WHERE id=$1::uuid", [siteA, JSON.stringify({site:{title:"A without hero"}})]);

  // Deletion requests are owner-scoped, idempotent, reversible during grace,
  // and immediately gate public snapshot, asset, and site writes.
  await rejected("stale authentication cannot request site deletion through direct RPC", () =>
    asUser(ownerA,"SELECT * FROM public.request_site_deletion($1::uuid)",[siteA],Math.floor(Date.now()/1000)-3600),"42501");
  await rejected("foreign owner cannot request site deletion", () =>
    asUser(ownerB,"SELECT * FROM public.request_site_deletion($1::uuid)",[siteA]),"P0002");
  const requested = await asUser(ownerA,
    "SELECT * FROM public.request_site_deletion($1::uuid)",[siteA]);
  assert(requested.rows.length === 1 && requested.rows[0].status === "pending",
    "owner request should enter pending state");
  assert(requested.rows[0].already_pending === false,
    "first request must be reported as newly created");
  const firstGraceUntil = requested.rows[0].grace_until;
  const duplicate = await asUser(ownerA,
    "SELECT * FROM public.request_site_deletion($1::uuid)",[siteA]);
  assert(duplicate.rows[0].already_pending === true,
    "duplicate request must be idempotent");
  assert(new Date(duplicate.rows[0].grace_until).getTime() === new Date(firstGraceUntil).getTime(),
    "duplicate request must not reset the recovery deadline");

  const hiddenSnapshot = await asRole("anon", null,
    "SELECT * FROM public.get_public_site_snapshot($1::uuid)",[siteA]);
  assert(hiddenSnapshot.rows.length === 0,
    "pending deletion must immediately hide the public snapshot");
  const foreignRequestRows = await asUser(ownerB,
    "SELECT site_id FROM public.site_deletion_requests WHERE site_id=$1::uuid",[siteA]);
  assert(foreignRequestRows.rows.length === 0,
    "another owner cannot inspect a site's deletion request");
  const hiddenStorageObject = await asRole("anon", null,
    "SELECT name FROM storage.objects WHERE bucket_id='site-media' AND name=$1",
    [pathFor(siteA,assetA)]);
  assert(hiddenStorageObject.rows.length === 0,
    "anonymous Storage policy must stop serving pending-site media");
  const hiddenAssetMetadata = await asRole("anon", null,
    "SELECT * FROM public.get_public_site_asset($1::uuid,$2::uuid)",[siteA,assetA]);
  assert(hiddenAssetMetadata.rows.length === 0,
    "public asset metadata resolver must fail closed while deletion is pending");
  const hiddenAsset = await asRole("anon", null,
    "SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed",[siteA,assetA]);
  assert(hiddenAsset.rows[0].allowed === false,
    "pending deletion must immediately deny public asset lookup");
  const hiddenPrivateObject = await asUser(ownerA,
    "SELECT name FROM storage.objects WHERE bucket_id='site-media' AND name=$1",
    [pathFor(siteA,assetA)]);
  assert(hiddenPrivateObject.rows.length === 0,
    "pending deletion must stop new authenticated signed-URL source reads");
  const blockedMediaDelete = await asUser(ownerA,
    "DELETE FROM storage.objects WHERE bucket_id='site-media' AND name=$1 RETURNING name",
    [pathFor(siteA,unusedAsset)]);
  assert(blockedMediaDelete.rows.length === 0,
    "pending deletion must block authenticated media deletion as well as upload/read");

  await rejected("pending deletion blocks new asset metadata", () =>
    asUser(ownerA,
      "SELECT * FROM public.create_site_asset_metadata($1::uuid,$2::uuid,$3,'image/webp',64,'Blocked image')",
      ["ffffffff-ffff-4fff-8fff-ffffffffffff",siteA,pathFor(siteA,"ffffffff-ffff-4fff-8fff-ffffffffffff")]),"55000");
  await rejected("pending deletion blocks draft writes", () =>
    asUser(ownerA,"SELECT * FROM public.save_site_draft($1::uuid,$2,$3::jsonb,2)",
      [siteA,deletionGateRevision,JSON.stringify({site:{title:"blocked"}})]),"55000");
  await rejected("pending deletion blocks publication writes", () =>
    asUser(ownerA,"SELECT * FROM public.publish_site_snapshot($1::uuid,8,5)",[siteA]),"55000");
  await rejected("pending deletion blocks rollback writes", () =>
    asUser(ownerA,"SELECT * FROM public.rollback_site_publication($1::uuid,1,5)",[siteA]),"55000");

  await rejected("foreign owner cannot cancel another site's deletion", () =>
    asUser(ownerB,"SELECT public.cancel_site_deletion($1::uuid)",[siteA]),"P0002");
  const cancelled = await asUser(ownerA,
    "SELECT public.cancel_site_deletion($1::uuid) AS cancelled",[siteA]);
  assert(cancelled.rows[0].cancelled === true,
    "owner can cancel during the recovery window");
  const restoredSnapshot = await asRole("anon", null,
    "SELECT * FROM public.get_public_site_snapshot($1::uuid)",[siteA]);
  assert(restoredSnapshot.rows.length === 1,
    "cancellation restores public snapshot serving");
  const restoredAsset = await asRole("anon", null,
    "SELECT public.is_public_site_asset($1::uuid,$2::uuid) AS allowed",[siteA,assetA]);
  assert(restoredAsset.rows[0].allowed === true,
    "cancellation restores public asset serving");
  const noPendingRequest = await asUser(ownerA,
    "SELECT public.cancel_site_deletion($1::uuid) AS cancelled",[siteA]);
  assert(noPendingRequest.rows[0].cancelled === false,
    "cancelling an already cancelled request is a safe no-op");

  const requestedAgain = await asUser(ownerA,
    "SELECT * FROM public.request_site_deletion($1::uuid)",[siteA]);
  assert(requestedAgain.rows[0].already_pending === false,
    "a new request after cancellation starts a fresh recovery window");
  await db.query(
    "UPDATE public.site_deletion_requests SET requested_at=pg_catalog.now()-interval '31 days', grace_until=pg_catalog.now()-interval '1 day' WHERE site_id=$1::uuid",
    [siteA]);
  await rejected("expired recovery window cannot be cancelled", () =>
    asUser(ownerA,"SELECT public.cancel_site_deletion($1::uuid)",[siteA]),"55000");

  process.stdout.write("Media lifecycle PostgreSQL/PGlite contracts: " + checks + " assertions. Disposable database only; not hosted Supabase verification.\n");
} finally {
  await db.close();
}
