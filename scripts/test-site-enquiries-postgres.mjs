import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261221235000_public_skillbridge_enquiries.sql", import.meta.url), "utf8");
const entitlementMigration = readFileSync(new URL("../supabase/migrations/20261221235930_site_publish_entitlements.sql", import.meta.url), "utf8");
const multiTemplateMigration = readFileSync(new URL("../supabase/migrations/20261222210253_gym_public_enquiries.sql", import.meta.url), "utf8");
const workflowMigration = readFileSync(new URL("../supabase/migrations/20261225160000_site_enquiry_workflow_and_idempotent_intake.sql", import.meta.url), "utf8");
const bioTemplate = readFileSync(new URL("../src/features/templates/packages/bio-studio/v1/Template.jsx", import.meta.url), "utf8");
const publishedRenderer = readFileSync(new URL("../src/features/templates/published-template-renderer.tsx", import.meta.url), "utf8");
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "20000000-0000-4000-8000-000000000002";
const skillSite = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const bioSite = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
let checks = 0;
let submissionCounter = 0;
function ok(value, message) { assert.ok(value, message); checks += 1; }
async function rejected(action, code, message) {
  await assert.rejects(action, (error) => error.code === code, message);
  checks += 1;
}
async function submit(siteId, email = "student@example.invalid", extras = {}) {
  const submissionId = extras.submissionId ?? `dddddddd-dddd-4ddd-8ddd-${(++submissionCounter).toString(16).padStart(12, "0")}`;
  const result = await db.query(
    "select public.submit_public_site_enquiry($1,$2,$3,$4,$5,$6,$7,$8) as accepted",
    [siteId, extras.name ?? "Student Name", email, extras.phone ?? "", extras.message ?? "Please contact me.", extras.consent ?? true, extras.website ?? "", submissionId],
  );
  return result.rows[0].accepted;
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $function$
      SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    $function$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
    CREATE TABLE public.sites (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth.users(id),
      name text NOT NULL DEFAULT 'Site',
      slug text NOT NULL DEFAULT 'site',
      published_version bigint
    );
    CREATE TABLE public.site_publications (
      site_id uuid NOT NULL,
      publication_version bigint NOT NULL,
      template_id text NOT NULL,
      template_version text NOT NULL DEFAULT '1.0.0',
      content_schema_version integer NOT NULL DEFAULT 1,
      snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
      asset_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
      snapshot_checksum text NOT NULL DEFAULT '',
      created_by uuid,
      PRIMARY KEY (site_id, publication_version)
    );
    CREATE TABLE public.site_assets (
      id uuid PRIMARY KEY,
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      bucket_id text NOT NULL
    );
    CREATE TABLE public.site_deletion_requests (site_id uuid NOT NULL, status text NOT NULL);
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
    AS $function$ SELECT EXISTS (
      SELECT 1 FROM public.site_deletion_requests d
      WHERE d.site_id = p_site_id AND d.status = 'pending'
    ) $function$;
  `);
  await db.exec(migration);
  await db.query("INSERT INTO auth.users(id) VALUES ($1),($2)", [owner, otherOwner]);
  await db.query("INSERT INTO public.sites(id,user_id,published_version) VALUES ($1,$2,1),($3,$4,1),($5,$2,1)", [skillSite, owner, otherSite, otherOwner, bioSite]);
  await db.query("INSERT INTO public.site_publications(site_id,publication_version,template_id) VALUES ($1,1,'tpl_skillbridge_education_v1'),($2,1,'tpl_skillbridge_education_v1'),($3,1,'tpl_biostudio_v1')", [skillSite, otherSite, bioSite]);
  await db.exec(entitlementMigration);
  await db.exec(multiTemplateMigration);
  await db.exec(workflowMigration);
  ok(bioTemplate.includes("BioEnquiryForm") && bioTemplate.includes("onSubmitEnquiry"), "BioStudio published contact section renders the shared enquiry form.");
  ok(publishedRenderer.includes("tpl_biostudio_v1") && publishedRenderer.includes("onSubmitEnquiry={submitEnquiry}"), "BioStudio submissions use the shared public enquiry endpoint.");

  await db.exec("SET ROLE anon");
  ok(await submit(skillSite) === true, "Anonymous visitor can submit an enquiry for a published SkillBridge site.");
  ok(await submit("dddddddd-dddd-4ddd-8ddd-dddddddddddd") === false, "Unknown site is rejected without revealing owner data.");
  const htmlMessage = "<script>" + "A".repeat(300) + "</script>";
  ok(await submit(bioSite, "bio-customer@example.invalid", { message: htmlMessage }) === true, "Published BioStudio sites accept enquiries through the shared RPC.");
  ok(await submit(skillSite, "bot@example.invalid", { website: "filled-by-bot" }) === true, "Honeypot submissions are silently accepted.");
  await rejected(() => submit(skillSite, "not-an-email"), "22023", "Invalid email must be rejected.");
  await rejected(() => submit(skillSite, "student@example.invalid", { name: " " }), "22023", "Blank name must be rejected.");
  await rejected(() => submit(skillSite, "consent@example.invalid", { consent: false }), "22023", "Enquiry without consent must be rejected.");
  const retryId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  await submit(skillSite, "retry@example.invalid", { submissionId: retryId });
  await submit(skillSite, "retry@example.invalid", { submissionId: retryId });

  for (let i = 0; i < 4; i += 1) await submit(skillSite);
  ok(await submit(otherSite, "other-student@example.invalid") === true, "A second owner can receive enquiries for their own published SkillBridge site.");
  await rejected(() => submit(skillSite), "P0001", "Sixth enquiry from the same email in one hour must be rate limited.");
  for (let i = 0; i < 5; i += 1) await submit(skillSite, `phone-${i}@example.invalid`, { phone: "9876543210" });
  await rejected(() => submit(skillSite, "phone-over-limit@example.invalid", { phone: "+91 98765 43210" }),
    "P0001", "The same normalized phone number must be rate limited even when formatting differs.");
  await assert.rejects(db.query("select * from public.site_enquiries"), /permission denied/i);
  checks += 1;
  await db.exec("RESET ROLE");
  const previewRow = await db.query("SELECT message, message_preview FROM public.site_enquiries WHERE site_id=$1 AND email=$2", [bioSite, "bio-customer@example.invalid"]);
  ok(previewRow.rows[0].message === htmlMessage && previewRow.rows[0].message_preview.length === 240,
    "Full visitor text remains stored as text while the inbox preview is capped at 240 characters.");
  const retryRows = await db.query("SELECT count(*)::integer AS count FROM public.site_enquiries WHERE site_id=$1 AND submission_id=$2", [skillSite, retryId]);
  ok(retryRows.rows[0].count === 1, "Repeated submission IDs create exactly one enquiry.");

  await db.query("UPDATE public.site_publish_entitlements SET starts_at=pg_catalog.now()-interval '1 day 1 second', expires_at=pg_catalog.now()-interval '1 second' WHERE site_id=$1", [skillSite]);
  await db.exec("SET ROLE anon");
  ok(await submit(skillSite, "expired@example.invalid") === false,
    "expired publishing entitlement must reject direct enquiry RPC calls");
  await db.exec("RESET ROLE");

  await db.exec("SET ROLE service_role");
  await db.query("SELECT * FROM public.grant_site_publish_entitlement($1,$2,$3,$4)",
    [skillSite, owner, "enquiry-renewal-ref", 86400]);
  await db.exec("RESET ROLE");
  await db.exec("SET ROLE anon");
  ok(await submit(skillSite, "renewed@example.invalid") === true,
    "a verified renewal entitlement should restore enquiry submissions");
  await db.exec("RESET ROLE");
  await db.query("INSERT INTO public.site_deletion_requests(site_id,status) VALUES ($1,'pending')", [skillSite]);
  await db.exec("SET ROLE anon");
  ok(await submit(skillSite, "pending-delete@example.invalid") === false,
    "pending website deletion must reject direct enquiry submissions");
  await db.exec("RESET ROLE");

  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [owner]);
  await db.exec("SET ROLE authenticated");
  const ownRows = await db.query("SELECT id, owner_id, name FROM public.site_enquiries");
  ok(ownRows.rows.length === 13, "Owner can read only their stored enquiries, including idempotent, phone-limited and renewed submissions.");
  ok(ownRows.rows.every((row) => row.owner_id === owner), "Enquiry rows carry the actual site owner.");
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [otherOwner]);
  const foreignRows = await db.query("SELECT id, site_id FROM public.site_enquiries");
  ok(foreignRows.rows.length === 1 && foreignRows.rows[0].site_id === otherSite, "Another customer can read only their own website enquiries.");
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [owner]);
  const workflowTarget = await db.query("SELECT id FROM public.site_enquiries WHERE site_id=$1 AND submission_id=$2", [skillSite, retryId]);
  await db.query("SELECT public.update_site_enquiry_workflow($1, $2)", [workflowTarget.rows[0].id, "read"]);
  const readState = await db.query("SELECT read_at, replied_at, archived_at FROM public.site_enquiries WHERE id=$1", [workflowTarget.rows[0].id]);
  ok(readState.rows[0].read_at !== null && readState.rows[0].replied_at === null && readState.rows[0].archived_at === null,
    "Marking read changes only the read state.");
  await db.query("SELECT public.update_site_enquiry_workflow($1, $2)", [workflowTarget.rows[0].id, "replied"]);
  await db.query("SELECT public.update_site_enquiry_workflow($1, $2)", [workflowTarget.rows[0].id, "archive"]);
  const independentState = await db.query("SELECT read_at, replied_at, archived_at FROM public.site_enquiries WHERE id=$1", [workflowTarget.rows[0].id]);
  ok(independentState.rows[0].read_at !== null && independentState.rows[0].replied_at !== null && independentState.rows[0].archived_at !== null,
    "Read, replied and archived states can coexist independently.");

  const aggregateSummary = await db.query("SELECT * FROM public.get_site_enquiry_summary(NULL)");
  const aggregateReference = await db.query(`
    SELECT
      count(*) FILTER (WHERE archived_at IS NULL)::bigint AS active_count,
      count(*) FILTER (WHERE read_at IS NULL AND archived_at IS NULL)::bigint AS unread_count,
      count(*) FILTER (WHERE replied_at IS NOT NULL AND archived_at IS NULL)::bigint AS replied_count,
      count(*) FILTER (WHERE archived_at IS NOT NULL)::bigint AS archived_count
    FROM public.site_enquiries WHERE owner_id=$1
  `, [owner]);
  ok(
    aggregateSummary.rows[0].active_count === aggregateReference.rows[0].active_count
      && aggregateSummary.rows[0].unread_count === aggregateReference.rows[0].unread_count
      && aggregateSummary.rows[0].replied_count === aggregateReference.rows[0].replied_count
      && aggregateSummary.rows[0].archived_count === aggregateReference.rows[0].archived_count,
    "Combined inbox summary matches independently computed owner-scoped status counts."
  );
  ok(
    aggregateSummary.rows[0].historical_site_ids.includes(skillSite)
      && aggregateSummary.rows[0].historical_site_ids.includes(bioSite)
      && !aggregateSummary.rows[0].historical_site_ids.includes(otherSite),
    "Combined inbox summary returns every distinct historical website ID without leaking another owner's site."
  );
  const scopedSummary = await db.query("SELECT * FROM public.get_site_enquiry_summary($1)", [skillSite]);
  const scopedReference = await db.query(`
    SELECT count(*) FILTER (WHERE archived_at IS NULL)::bigint AS active_count
    FROM public.site_enquiries WHERE owner_id=$1 AND site_id=$2
  `, [owner, skillSite]);
  ok(
    scopedSummary.rows[0].active_count === scopedReference.rows[0].active_count,
    "Website-scoped summary counts match the selected owner's website."
  );
  await assert.rejects(db.query("UPDATE public.site_enquiries SET message='changed' WHERE id=$1", [workflowTarget.rows[0].id]), /permission denied/i);
  checks += 1;
  await assert.rejects(db.query("UPDATE public.site_enquiries SET read_at=NULL WHERE id=$1", [workflowTarget.rows[0].id]), /permission denied/i);
  checks += 1;
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [otherOwner]);
  const foreignUpdate = await db.query("SELECT public.update_site_enquiry_workflow($1, $2) AS changed", [workflowTarget.rows[0].id, "unread"]);
  ok(foreignUpdate.rows[0].changed === false, "A different authenticated owner cannot update another owner's enquiry.");
  await rejected(() => db.query("SELECT public.update_site_enquiry_workflow($1, $2)", [workflowTarget.rows[0].id, "message-edit"]),
    "22023", "The database rejects unknown workflow actions.");
  await db.exec("RESET ROLE");

  const grants = await db.query(`
    SELECT
      pg_catalog.has_table_privilege('anon','public.site_enquiries','SELECT') AS anon_select,
      pg_catalog.has_function_privilege('anon','public.submit_public_site_enquiry(uuid,text,text,text,text,boolean,text,uuid)','EXECUTE') AS anon_submit,
      pg_catalog.has_function_privilege('authenticated','public.update_site_enquiry_workflow(uuid,text)','EXECUTE') AS owner_workflow,
      pg_catalog.has_function_privilege('anon','public.update_site_enquiry_workflow(uuid,text)','EXECUTE') AS anon_workflow,
      pg_catalog.has_function_privilege('authenticated','public.get_site_enquiry_summary(uuid)','EXECUTE') AS owner_summary,
      pg_catalog.has_function_privilege('anon','public.get_site_enquiry_summary(uuid)','EXECUTE') AS anon_summary
  `);
  ok(grants.rows[0].anon_select === false, "Anonymous users cannot query enquiry records directly.");
  ok(grants.rows[0].anon_submit === true, "Anonymous users can call only the bounded submission function.");
  ok(grants.rows[0].owner_workflow === true && grants.rows[0].anon_workflow === false, "Only authenticated owners can call the workflow RPC.");
  ok(grants.rows[0].owner_summary === true && grants.rows[0].anon_summary === false, "Only authenticated owners can call the summary RPC.");

  console.log("PASS " + checks + " shared enquiry intake, idempotency, workflow, rate-limit and owner-isolation checks");
} finally {
  await db.close();
}
