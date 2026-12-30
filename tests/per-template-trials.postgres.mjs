// Full-migration, disposable PGlite contract for per-template 24-hour publishing trials.
// Synthetic accounts and provider references only. Never connects to hosted Supabase.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup, other } from "./rentals/database.mjs";

// Exercise sites created before legacy templates left the gallery.
const db = await setup(undefined, { beforeRetirement: true });
const ownerC = "30000000-0000-4000-8000-000000000003";
const ownerD = "40000000-0000-4000-8000-000000000004";
const ownerE = "50000000-0000-4000-8000-000000000005";
const ownerF = "60000000-0000-4000-8000-000000000006";
const ownerG = "70000000-0000-4000-8000-000000000007";
const templates = [
  ["tpl_biostudio_v1", "1.1.1", 2, "Trial Bio"],
  ["tpl_skillbridge_education_v1", "1.1.1", 2, "Trial School"],
  ["tpl_gym_membership_manager_v1", "1.0.2", 2, "Trial Gym"],
];
let checks = 0;
function check(value, message) { assert.ok(value, message); checks += 1; }
async function asRole(role, subject, query, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [subject ?? ""]);
  await db.exec("set role " + role);
  try { return await db.query(query, args); }
  finally { await db.exec("reset role"); }
}
const customer = (subject, query, args = []) => asRole("authenticated", subject, query, args);
const service = (query, args = []) => asRole("service_role", null, query, args);
async function purchase(subject, siteId, suffix) {
  const order = (await customer(subject, "select * from public.create_billing_order($1::uuid,30,$2::uuid)", [siteId, randomUUID()])).rows[0];
  await service("select public.claim_billing_order_checkout($1)", [order.order_id]);
  await service("select public.attach_razorpay_order($1,$2)", [order.order_id, "order_" + suffix]);
  const capture = (await service("select * from public.complete_billing_order($1,$2,$3,'INR')",
    ["order_" + suffix, "pay_" + suffix, order.amount_due_inr * 100])).rows[0];
  assert.equal(capture.disposition, "fulfilled");
}
async function createSite(subject, templateId, version, schemaVersion, name) {
  return (await customer(subject,
    "select * from public.create_site_draft_idempotent($1,$2,$3,$4,$5,$6::uuid)",
    [name, name.toLowerCase().replace(/[^a-z0-9]+/g,"-"), templateId, version, schemaVersion, randomUUID()]
  )).rows[0];
}
async function publish(subject, siteId, revision = 0, version = null) {
  return customer(subject, "select * from public.publish_site_snapshot($1::uuid,$2::bigint,$3::bigint)", [siteId, revision, version]);
}
try {
  await db.query("insert into auth.users(id) values ($1::uuid),($2::uuid),($3::uuid),($4::uuid),($5::uuid)", [ownerC, ownerD, ownerE, ownerF, ownerG]);

  // One account can own one site and redeem one independent trial per template.
  const created = [];
  for (const [templateId, templateVersion, schemaVersion, name] of templates) {
    const site = await createSite(ownerC, templateId, templateVersion, schemaVersion, name);
    created.push(site);
    const before = (await customer(ownerC,
      "select trial_eligible,trial_used,entitled from public.get_my_site_publication_entitlement($1::uuid)", [site.id]
    )).rows[0];
    check(before.trial_eligible === true && before.trial_used === false && before.entitled === false,
      templateId + " must start with an unused, independent trial");
    const first = await publish(ownerC, site.id);
    check(Number(first.rows[0]?.publication_version) === 1, templateId + " first publication should succeed on its trial");
    const redemption = (await db.query(
      "select id,template_id,site_id,activated_at,expires_at,extract(epoch from (expires_at-activated_at))::integer as duration_seconds from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id=$2",
      [ownerC, templateId]
    )).rows[0];
    check(redemption?.site_id === site.id && redemption.duration_seconds === 86400,
      templateId + " trial must start at publication and last exactly 24 hours");
    const entitlement = (await db.query(
      "select source,trial_template_id,starts_at,expires_at from public.site_publish_entitlements where site_id=$1::uuid and source='trial'",
      [site.id]
    )).rows[0];
    check(entitlement?.source === "trial" && entitlement.trial_template_id === templateId &&
      Date.parse(entitlement.starts_at) === Date.parse(redemption.activated_at) && Date.parse(entitlement.expires_at) === Date.parse(redemption.expires_at),
      templateId + " must have one matching publishing entitlement");
    const firstPublication = (await db.query(
      "select site_id,entitlement_source from public.site_template_first_publications where owner_id=$1::uuid and template_id=$2",
      [ownerC, templateId]
    )).rows[0];
    check(firstPublication?.site_id === site.id && firstPublication.entitlement_source === "trial",
      templateId + " must record a first publication under the trial entitlement");
    const after = (await customer(ownerC,
      "select trial_eligible,trial_used,entitled,entitlement_source from public.get_my_site_publication_entitlement($1::uuid)", [site.id]
    )).rows[0];
    check(after.trial_eligible === false && after.trial_used === true && after.entitled === true &&
      after.entitlement_source === "trial", templateId + " trial state must be consumed and active");
  }

  // Human-readable public aliases resolve to the same immutable publication as UUID routes.
  const alias = (await db.query(
    "select public_slug from public.sites where id=$1::uuid", [created[0].id]
  )).rows[0].public_slug;
  check(typeof alias === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(alias),
    "each website must receive a stable readable public alias");
  const aliasSnapshot = await asRole("anon", null,
    "select site_id,public_slug from public.get_public_site_snapshot_by_identifier($1)", [alias]);
  check(aliasSnapshot.rows[0]?.site_id === created[0].id && aliasSnapshot.rows[0]?.public_slug === alias,
    "public alias must resolve to the same currently published website");
  const uuidSnapshot = await asRole("anon", null,
    "select site_id from public.get_public_site_snapshot_by_identifier($1)", [created[0].id]);
  check(uuidSnapshot.rows[0]?.site_id === created[0].id,
    "existing UUID public website links must remain compatible");

  // Same-template creation is rejected atomically; other template identities remain independent.
  await assert.rejects(
    createSite(ownerC, "tpl_biostudio_v1", "1.1.1", 2, "Second Bio"),
    (error) => error.code === "P0001" && String(error.message).includes("SITE_TEMPLATE_ALREADY_EXISTS"),
  );
  checks += 1;
  const trialCount = (await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid", [ownerC]
  )).rows[0].count;
  check(trialCount === 3, "three templates must create exactly three independent trial redemptions");

  // A lost response and republishing the same saved draft do not extend or duplicate the trial.
  const bio = created[0];
  const beforeRetry = (await db.query(
    "select activated_at,expires_at from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id=$2",
    [ownerC, templates[0][0]]
  )).rows[0];
  const retry = await publish(ownerC, bio.id, 0, 0);
  check(Number(retry.rows[0]?.publication_version) === 1, "same-revision publication retry must return the original snapshot");
  await db.query("update public.sites set revision=revision+1 where id=$1::uuid", [bio.id]);
  const republished = await publish(ownerC, bio.id, 1, 1);
  check(Number(republished.rows[0]?.publication_version) === 2, "republish during an active trial should append a snapshot");
  const afterRepublish = (await db.query(
    "select activated_at,expires_at from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id=$2",
    [ownerC, templates[0][0]]
  )).rows[0];
  check(Date.parse(afterRepublish.activated_at) === Date.parse(beforeRetry.activated_at) && Date.parse(afterRepublish.expires_at) === Date.parse(beforeRetry.expires_at),
    "republishing must not extend the 24-hour trial");

  await assert.rejects(
    db.query("update public.sites set template_id='tpl_skillbridge_education_v1' where id=$1::uuid", [bio.id]),
    (error) => error.code === "42501",
  );
  checks += 1;

  const activationDefinition = (await db.query(
    "select pg_get_functiondef('public.activate_site_template_trial(uuid)'::regprocedure) as definition"
  )).rows[0].definition;
  const siteIdentityDefinition = (await db.query(
    "select pg_get_functiondef('public.enforce_one_site_per_template()'::regprocedure) as definition"
  )).rows[0].definition;
  check(activationDefinition.includes("pg_advisory_xact_lock") &&
    activationDefinition.includes("ON CONFLICT (owner_id, template_id)"),
    "concurrent trial requests must serialize and use a unique owner/template redemption");
  check(siteIdentityDefinition.includes("pg_advisory_xact_lock"),
    "concurrent site creation must serialize by owner and canonical template identity");

  // Trial activation cannot be called by a browser before publication.
  check((await db.query(
    "select has_function_privilege('authenticated','public.activate_site_template_trial(uuid)','execute') as allowed"
  )).rows[0].allowed === false, "direct client trial activation must be revoked");

  // Failed publication attempts do not consume eligibility.
  const failedSite = await createSite(ownerD, "tpl_biostudio_v1", "1.1.1", 2, "Failed Trial");
  await assert.rejects(publish(ownerD, failedSite.id, 1, null), (error) => error.code === "40001");
  checks += 1;
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid",
    [ownerD]
  )).rows[0].count === 0, "failed publication must leave trial eligibility untouched");
  const firstSuccessful = await publish(ownerD, failedSite.id);
  check(Number(firstSuccessful.rows[0]?.publication_version) === 1, "first successful publication should activate the trial");
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid",
    [ownerD]
  )).rows[0].count === 1, "successful publication must create exactly one trial redemption");

  // Simulate the authorized site-purge sequence: remove site-scoped records,
  // but keep the immutable owner/template redemption with no site foreign key.
  await db.query("update public.sites set published_version=null where id=$1::uuid", [failedSite.id]);
  await db.exec("alter table public.site_publications disable trigger user");
  await db.query("delete from public.site_publications where site_id=$1::uuid", [failedSite.id]);
  await db.exec("alter table public.site_publications enable trigger user");
  await db.query("delete from public.site_publish_entitlements where site_id=$1::uuid", [failedSite.id]);
  await db.query("delete from public.sites where id=$1::uuid", [failedSite.id]);
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [ownerD]
  )).rows[0].count === 1, "website deletion must not delete the lifetime trial redemption");
  const recreated = await createSite(ownerD, "tpl_biostudio_v1", "1.1.1", 2, "Recreated Bio");
  await assert.rejects(
    publish(ownerD, recreated.id),
    (error) => error.code === "P0001" && String(error.message).includes("TEMPLATE_TRIAL_ALREADY_USED"),
  );
  checks += 1;
  const recreatedState = (await customer(ownerD,
    "select trial_eligible,trial_used,trial_expires_at from public.get_my_site_publication_entitlement($1::uuid)",
    [recreated.id]
  )).rows[0];
  check(recreatedState.trial_eligible === false && recreatedState.trial_used === true,
    "recreated website must inherit the template's used trial status");
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [ownerD]
  )).rows[0].count === 1, "recreating a deleted website must not grant a second lifetime trial");

  // Two overlapping first-publication requests for one site return one immutable publication and one trial.
  const concurrentSite = await createSite(ownerF, "tpl_skillbridge_education_v1", "1.1.1", 2, "Concurrent Trial");
  const concurrentResults = await Promise.all([
    publish(ownerF, concurrentSite.id),
    publish(ownerF, concurrentSite.id),
  ]);
  check(concurrentResults.every((result) => Number(result.rows[0]?.publication_version) === 1),
    "concurrent publication retries must resolve to the same committed snapshot");
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid",
    [ownerF]
  )).rows[0].count === 1, "concurrent publication retries must create only one lifetime trial redemption");

  // Direct paid purchase before a trial does not silently consume the free trial.
  const paidSite = await createSite(ownerE, "tpl_biostudio_v1", "1.1.1", 2, "Paid First");
  await purchase(ownerE, paidSite.id, "trialdirect001");
  const paidFirstPublish = await publish(ownerE, paidSite.id);
  check(Number(paidFirstPublish.rows[0]?.publication_version) === 1, "direct paid entitlement should publish without a trial");
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid",
    [ownerE]
  )).rows[0].count === 0, "direct paid purchase must not create a trial redemption");
  const paidFirstState = (await customer(ownerE,
    "select trial_eligible,trial_used,entitled from public.get_my_site_publication_entitlement($1::uuid)", [paidSite.id]
  )).rows[0];
  check(paidFirstState.trial_used === false && paidFirstState.trial_eligible === false && paidFirstState.entitled === true,
    "paid first publication must not create or offer a trial after the first publication");
  check((await db.query(
    "select entitlement_source from public.site_template_first_publications where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [ownerE]
  )).rows[0]?.entitlement_source === "payment", "paid-first publication must record its source without a trial redemption");

  // Paid sites are retained for financial history; deletion is reversible, not a hard purge.
  await assert.rejects(db.query("delete from public.sites where id=$1::uuid", [paidSite.id]), error => ["23001", "23503"].includes(error.code));
  checks += 1;
  await assert.rejects(createSite(ownerE, "tpl_biostudio_v1", "1.1.1", 2, "Paid First Recreated"),
    (error) => error.code === "P0001" && String(error.message).includes("SITE_TEMPLATE_ALREADY_EXISTS"));
  checks += 1;
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid",
    [ownerE]
  )).rows[0].count === 0, "paid-first publication must remain separate from trial redemption history");
  check((await db.query(
    "select count(*)::integer as count from public.site_template_first_publications where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [ownerE]
  )).rows[0].count === 1, "paid-first publication history must survive attempted hard deletion");

  // An account-wide complimentary override remains sufficient for first publication.
  // It must not be rejected by the later site-entitlement-only validation.
  const overrideSite = await createSite(ownerG, "tpl_biostudio_v1", "1.1.1", 2, "Complimentary Override");
  await db.query(
    "insert into public.site_publish_account_overrides(owner_id,reason,starts_at,expires_at) values ($1::uuid,'trial regression test',pg_catalog.now()-interval '1 minute',pg_catalog.now()+interval '1 day')",
    [ownerG]
  );
  const overridePublication = await publish(ownerG, overrideSite.id);
  check(Number(overridePublication.rows[0]?.publication_version) === 1,
    "active account-wide complimentary override must permit first publication");
  check((await db.query(
    "select count(*)::integer as count from public.site_template_trial_redemptions where owner_id=$1::uuid",
    [ownerG]
  )).rows[0].count === 0,
    "complimentary override publication must not consume a free trial");
  check((await db.query(
    "select entitlement_source from public.site_template_first_publications where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [ownerG]
  )).rows[0]?.entitlement_source === "complimentary_override",
    "first publication must preserve the complimentary override source");

  const overrideLimits = async () => (await db.query(
    "select * from public.site_effective_plan_limits($1::uuid)", [overrideSite.id]
  )).rows;
  check((await overrideLimits()).length === 1, "active override must resolve a bounded plan");
  await db.query("update public.site_publish_account_overrides set starts_at=now()-interval '2 days',expires_at=now()-interval '1 day' where owner_id=$1::uuid", [ownerG]);
  check((await overrideLimits()).length === 0, "expired override must not grant plan limits");
  await db.query("update public.site_publish_account_overrides set starts_at=now()+interval '1 day',expires_at=now()+interval '2 days' where owner_id=$1::uuid", [ownerG]);
  check((await overrideLimits()).length === 0, "future override must not grant plan limits");
  await db.query("update public.site_publish_account_overrides set starts_at=now()-interval '1 day',expires_at=null where owner_id=$1::uuid", [ownerG]);
  check((await overrideLimits()).length === 1, "indefinite override must retain bounded plan limits");

  // Paid conversion during an active trial is queued after its remaining value.
  const gym = created[2];
  const gymTrial = (await db.query(
    "select expires_at from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id=$2",
    [ownerC, templates[2][0]]
  )).rows[0];
  await purchase(ownerC, gym.id, "trialconversion001");
  const paidAfterTrial = (await db.query(
    "select starts_at,expires_at from public.site_publish_entitlements where site_id=$1::uuid and source='payment' and payment_reference='pay_trialconversion001'",
    [gym.id]
  )).rows[0];
  check(Date.parse(paidAfterTrial.starts_at) === Date.parse(gymTrial.expires_at),
    "paid conversion during a trial must begin after the remaining trial window");
  const stackedValidity = (await customer(ownerC,
    "select expires_at,total_expires_at,next_starts_at,next_expires_at,upcoming_entitlement_count from public.get_my_site_publication_entitlement($1::uuid)",
    [gym.id]
  )).rows[0];
  check(Date.parse(stackedValidity.expires_at) === Date.parse(gymTrial.expires_at) &&
    Date.parse(stackedValidity.total_expires_at) === Date.parse(paidAfterTrial.expires_at) &&
    Date.parse(stackedValidity.next_starts_at) === Date.parse(paidAfterTrial.starts_at) &&
    Date.parse(stackedValidity.next_expires_at) === Date.parse(paidAfterTrial.expires_at) &&
    Number(stackedValidity.upcoming_entitlement_count) === 1,
    "entitlement read must distinguish active expiry from total and scheduled purchased validity");

  // Expiry enforcement is synchronous on public reads; owner records remain stored.
  const expiredSite = created[1];
  await db.query(
    "update public.site_publish_entitlements set starts_at=pg_catalog.now()-interval '25 hours', expires_at=pg_catalog.now()-interval '1 second' where site_id=$1::uuid and source='trial'",
    [expiredSite.id]
  );
  const publicAfterExpiry = await asRole("anon", null,
    "select * from public.get_public_site_snapshot($1::uuid)", [expiredSite.id]);
  check(publicAfterExpiry.rows.length === 0, "expired trial must hide the public website without a background job");
  const ownerSite = (await customer(ownerC,
    "select id,draft_content,published_version from public.sites where id=$1::uuid", [expiredSite.id]
  )).rows[0];
  check(ownerSite?.id === expiredSite.id && Number(ownerSite.published_version) === 1,
    "expiry must preserve the owner's website, draft and publication history");
  const expiredStatus = (await customer(ownerC,
    "select entitled,trial_eligible,trial_used from public.get_my_site_publication_entitlement($1::uuid)", [expiredSite.id]
  )).rows[0];
  check(expiredStatus.entitled === false && expiredStatus.trial_eligible === false && expiredStatus.trial_used === true,
    "expired trial remains used and cannot be reactivated");

  // Trial history is account-private and deliberately has no site foreign key,
  // so website deletion cannot cascade into lifetime redemption history.
  const ownHistory = await customer(ownerC,
    "select template_id from public.site_template_trial_redemptions order by template_id");
  const foreignHistory = await customer(other,
    "select template_id from public.site_template_trial_redemptions");
  check(ownHistory.rows.length === 3 && foreignHistory.rows.length === 0,
    "trial history RLS must isolate accounts");
  const siteForeignKeys = await db.query(
    "select count(*)::integer as count from information_schema.key_column_usage where table_schema='public' and table_name='site_template_trial_redemptions' and column_name='site_id' and position_in_unique_constraint is not null"
  );
  check(siteForeignKeys.rows[0].count === 0, "trial history site_id must not cascade or block site deletion");
  const firstPublicationForeignKeys = await db.query(
    "select count(*)::integer as count from information_schema.key_column_usage where table_schema='public' and table_name='site_template_first_publications' and column_name='site_id' and position_in_unique_constraint is not null"
  );
  check(firstPublicationForeignKeys.rows[0].count === 0, "first-publication history must survive website deletion too");
  await assert.rejects(
    db.query("update public.site_template_trial_redemptions set expires_at=expires_at+interval '1 hour' where owner_id=$1::uuid", [ownerC]),
    /immutable/i,
  );
  checks += 1;

  const trialIdentityColumns = (await db.query(
    "select pg_catalog.array_agg(column_name order by ordinal_position) as columns from information_schema.columns where table_schema='public' and table_name='site_template_trial_redemptions'"
  )).rows[0].columns;
  check(trialIdentityColumns.includes("template_id") &&
    !trialIdentityColumns.includes("template_version") &&
    !trialIdentityColumns.includes("template_name"),
    "template renames and version changes must not change canonical trial identity");

  const ownerFirstPublications = await customer(ownerE,
    "select template_id from public.site_template_first_publications");
  const foreignFirstPublications = await customer(other,
    "select template_id from public.site_template_first_publications");
  check(ownerFirstPublications.rows.length === 1 && foreignFirstPublications.rows.length === 0,
    "first-publication history must be private to its owner");
  await assert.rejects(
    db.query("update public.site_template_first_publications set first_published_at=first_published_at+interval '1 second' where owner_id=$1::uuid", [ownerE]),
    /immutable/i,
  );
  checks += 1;

  // Existing SkillBridge ownership must never redirect a new ClassLink draft.
  const classLink = await createSite(ownerC, templates[1][0], "1.1.1", 2, "ClassLink Academy");
  check(classLink.id !== created[1].id, "ClassLink needs a separate site and inbox");
  const eligibility = (await customer(ownerC,
    "select trial_eligible, entitled from public.get_my_site_publication_entitlement($1::uuid)", [classLink.id])).rows[0];
  check(!eligibility.trial_eligible && !eligibility.entitled, "Legacy access must not transfer or reset");
  await assert.rejects(createSite(ownerC, templates[1][0], "1.1.1", 2, "ClassLink Duplicate"),
    /SITE_TEMPLATE_ALREADY_EXISTS/);
  await assert.rejects(db.query("update public.sites set slug='legacy-school' where id=$1::uuid", [classLink.id]),
    /SITE_TEMPLATE_IDENTITY_IMMUTABLE/);
  checks += 2;

  // New template IDs use the same registry-backed entitlement logic without code changes.
  const trialFunction = (await db.query(
    "select pg_get_functiondef('public.activate_site_template_trial(uuid)'::regprocedure) as definition"
  )).rows[0].definition;
  check(!trialFunction.includes("tpl_biostudio_v1") &&
    !trialFunction.includes("tpl_skillbridge_education_v1") &&
    !trialFunction.includes("tpl_gym_membership_manager_v1"),
    "trial activation must not hardcode the current template catalogue");

  console.log("PASS " + checks + " per-template trial, duplicate-site, idempotency, expiry, paid-conversion, RLS and template-agnostic PostgreSQL checks");
} finally {
  await db.close();
}
