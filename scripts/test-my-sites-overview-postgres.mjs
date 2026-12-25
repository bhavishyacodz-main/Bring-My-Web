import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const initialMigration = readFileSync(resolve(root, "supabase/migrations/20261223161020_my_sites_overview.sql"), "utf8");
const orderingFixMigration = readFileSync(resolve(root, "supabase/migrations/20261223161211_my_sites_overview_ordering_fix.sql"), "utf8");
const unreadCountsMigration = readFileSync(resolve(root, "supabase/migrations/20261225161000_my_sites_unread_counts_include_zero.sql"), "utf8");
const db = new PGlite();

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO PUBLIC;
    CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC;

    CREATE TABLE public.sites (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL,
      public_id text NOT NULL,
      name text NOT NULL,
      slug text NOT NULL,
      template_id text NOT NULL,
      status text NOT NULL,
      updated_at timestamptz NOT NULL,
      published_version bigint
    );
    CREATE TABLE public.site_publish_entitlements (
      id uuid PRIMARY KEY,
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      source text NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      plan_duration_days integer,
      price_paid_inr integer
    );
    CREATE TABLE public.site_deletion_requests (
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      status text NOT NULL,
      requested_at timestamptz NOT NULL,
      grace_until timestamptz NOT NULL
    );
    CREATE TABLE public.site_template_trial_redemptions (
      owner_id uuid NOT NULL,
      template_id text NOT NULL,
      activated_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE public.site_template_first_publications (
      owner_id uuid NOT NULL,
      template_id text NOT NULL,
      first_published_at timestamptz NOT NULL,
      entitlement_source text NOT NULL
    );
    CREATE TABLE public.site_publish_account_overrides (
      owner_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz
    );
    CREATE TABLE public.site_enquiries (
      id uuid PRIMARY KEY,
      owner_id uuid NOT NULL,
      site_id uuid NOT NULL,
      read_at timestamptz,
      archived_at timestamptz
    );

    ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_publish_entitlements ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_deletion_requests ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_template_trial_redemptions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_template_first_publications ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_enquiries ENABLE ROW LEVEL SECURITY;

    CREATE POLICY sites_owner_select ON public.sites FOR SELECT TO authenticated
      USING (user_id = (SELECT auth.uid()));
    CREATE POLICY entitlements_owner_select ON public.site_publish_entitlements FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY deletion_owner_select ON public.site_deletion_requests FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY trials_owner_select ON public.site_template_trial_redemptions FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY first_publications_owner_select ON public.site_template_first_publications FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY enquiries_owner_select ON public.site_enquiries FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));

    GRANT SELECT ON public.sites, public.site_publish_entitlements, public.site_deletion_requests,
      public.site_template_trial_redemptions, public.site_template_first_publications, public.site_enquiries TO authenticated;

    CREATE FUNCTION public.get_my_site_publication_entitlement(p_site_id uuid)
    RETURNS TABLE(entitled boolean, expires_at timestamptz, entitlement_source text)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS $function$
      SELECT
        (o.owner_id IS NOT NULL OR active_entitlement.expires_at IS NOT NULL),
        CASE WHEN o.owner_id IS NOT NULL THEN o.expires_at ELSE active_entitlement.expires_at END,
        CASE WHEN o.owner_id IS NOT NULL THEN 'complimentary_override' ELSE NULL END
      FROM public.sites s
      LEFT JOIN LATERAL (
        SELECT override.owner_id, override.expires_at
        FROM public.site_publish_account_overrides override
        WHERE override.owner_id = s.user_id
          AND override.starts_at <= pg_catalog.now()
          AND (override.expires_at IS NULL OR override.expires_at > pg_catalog.now())
        ORDER BY override.starts_at DESC
        LIMIT 1
      ) o ON true
      LEFT JOIN LATERAL (
        SELECT pg_catalog.max(e.expires_at) AS expires_at
        FROM public.site_publish_entitlements e
        WHERE e.site_id = s.id AND e.owner_id = s.user_id
          AND e.starts_at <= pg_catalog.now() AND e.expires_at > pg_catalog.now()
      ) active_entitlement ON true
      WHERE s.id = p_site_id AND s.user_id = auth.uid()
      LIMIT 1;
    $function$;
    GRANT EXECUTE ON FUNCTION public.get_my_site_publication_entitlement(uuid) TO authenticated;
  `);

  await db.exec(initialMigration);
  await db.exec(orderingFixMigration);
  await db.exec(unreadCountsMigration);

  const ownerA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const ownerB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const siteA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const siteB = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const siteC = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

  await db.query(`
    INSERT INTO public.sites(id,user_id,public_id,name,slug,template_id,status,updated_at,published_version)
    VALUES
      ($1::uuid,$2::uuid,'BMW-WEB-A','Owner A paid','owner-a-paid','tpl_biostudio_v1','draft',now()-interval '2 days',1),
      ($3::uuid,$2::uuid,'BMW-WEB-B','Owner A expired','owner-a-expired','tpl_skillbridge_education_v1','draft',now(),1),
      ($4::uuid,$5::uuid,'BMW-WEB-C','Owner B paid','owner-b-paid','tpl_biostudio_v1','draft',now()-interval '1 day',1)
  `, [siteA, ownerA, siteB, siteC, ownerB]);

  await db.query(`
    INSERT INTO public.site_enquiries(id,owner_id,site_id,read_at,archived_at)
    VALUES
      ('aaaaaaaa-0000-4000-8000-000000000001',$1::uuid,$2::uuid,NULL,NULL),
      ('aaaaaaaa-0000-4000-8000-000000000002',$1::uuid,$2::uuid,NULL,NULL),
      ('aaaaaaaa-0000-4000-8000-000000000003',$1::uuid,$2::uuid,now(),NULL),
      ('aaaaaaaa-0000-4000-8000-000000000004',$1::uuid,$2::uuid,NULL,now()),
      ('bbbbbbbb-0000-4000-8000-000000000001',$3::uuid,$4::uuid,NULL,NULL)
  `, [ownerA, siteA, ownerB, siteC]);

  await db.query(`
    INSERT INTO public.site_publish_entitlements(id,site_id,owner_id,source,starts_at,expires_at,plan_duration_days,price_paid_inr)
    VALUES
      ('11111111-1111-4111-8111-111111111111',$1::uuid,$2::uuid,'payment',now()-interval '1 day',now()+interval '29 days',30,299),
      ('22222222-2222-4222-8222-222222222222',$1::uuid,$2::uuid,'payment',now()+interval '29 days',now()+interval '209 days',180,749),
      ('33333333-3333-4333-8333-333333333333',$3::uuid,$4::uuid,'payment',now()-interval '1 day',now()+interval '30 days',30,299)
  `, [siteA, ownerA, siteC, ownerB]);
  await db.query(
    "INSERT INTO public.site_deletion_requests(site_id,owner_id,status,requested_at,grace_until) VALUES ($1::uuid,$2::uuid,'pending',now(),now()+interval '7 days')",
    [siteA, ownerA],
  );
  await db.query(
    "INSERT INTO public.site_template_trial_redemptions(owner_id,template_id,activated_at,expires_at) VALUES ($1::uuid,'tpl_biostudio_v1',now()-interval '1 day',now()+interval '1 day')",
    [ownerA],
  );
  await db.query(
    "INSERT INTO public.site_template_first_publications(owner_id,template_id,first_published_at,entitlement_source) VALUES ($1::uuid,'tpl_biostudio_v1',now()-interval '1 day','payment')",
    [ownerA],
  );

  async function asUser(userId, query, params = []) {
    await db.exec("BEGIN; SET LOCAL ROLE authenticated;");
    try {
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const result = await db.query(query, params);
      await db.exec("COMMIT;");
      return result;
    } catch (error) {
      await db.exec("ROLLBACK;");
      throw error;
    }
  }

  async function asAnon(query, params = []) {
    await db.exec("BEGIN; SET LOCAL ROLE anon;");
    try {
      const result = await db.query(query, params);
      await db.exec("COMMIT;");
      return result;
    } catch (error) {
      await db.exec("ROLLBACK;");
      throw error;
    }
  }

  const ownerAResult = await asUser(ownerA, "SELECT public.get_my_sites_overview() AS data");
  const ownerAOverview = ownerAResult.rows[0].data;
  assert.equal(ownerAOverview.sites.length, 2, "the overview must return only the authenticated owner's sites");
  assert.deepEqual(ownerAOverview.sites.map((site) => site.id), [siteB, siteA], "site cards remain sorted by updated time");
  assert.equal(ownerAOverview.entitlements.length, 2, "only the owner's entitlement rows are included");
  assert.equal(ownerAOverview.deletion_requests.length, 1, "pending deletion metadata is preserved");
  assert.equal(ownerAOverview.trials.length, 1, "template trial status is preserved");
  assert.equal(ownerAOverview.first_publications.length, 1, "first publication source is preserved");
  assert.equal(ownerAOverview.account_entitlement.entitled, false, "the inactive probe must not inherit another site's paid access");
  const ownerAUnread = new Map(ownerAOverview.unread_counts.map((item) => [item.site_id, item.count]));
  assert.equal(ownerAUnread.get(siteA), 2, "only unread, unarchived enquiries are counted");
  assert.equal(ownerAUnread.get(siteB), 0, "owned sites with no unread enquiries receive an explicit zero");
  assert.equal(ownerAOverview.unread_counts.length, 2, "the overview includes only the authenticated owner's sites");
  assert.equal(typeof ownerAOverview.server_now, "string");
  assert.equal("draft_content" in ownerAOverview.sites[0], false, "the overview must not return draft documents");

  const ownerBResult = await asUser(ownerB, "SELECT public.get_my_sites_overview() AS data");
  const ownerBOverview = ownerBResult.rows[0].data;
  assert.deepEqual(ownerBOverview.sites.map((site) => site.id), [siteC], "RLS must isolate another owner's sites");
  assert.equal(ownerBOverview.entitlements.length, 1);
  assert.deepEqual(ownerBOverview.unread_counts, [{ site_id: siteC, count: 1 }], "unread counts are isolated to the authenticated owner");

  await db.query(
    "INSERT INTO public.site_publish_account_overrides(owner_id,starts_at,expires_at) VALUES ($1::uuid,now()-interval '1 day',NULL)",
    [ownerA],
  );
  const permanentOverrideResult = await asUser(ownerA, "SELECT public.get_my_sites_overview() AS data");
  const permanentOverride = permanentOverrideResult.rows[0].data.account_entitlement;
  assert.equal(permanentOverride.entitled, true, "permanent account overrides must be returned");
  assert.equal(permanentOverride.expires_at, null, "permanent overrides must not acquire a false expiry");

  const privileges = await db.query(`
    SELECT
      pg_catalog.has_function_privilege('anon','public.get_my_sites_overview()','EXECUTE') AS anon_can_execute,
      pg_catalog.has_function_privilege('authenticated','public.get_my_sites_overview()','EXECUTE') AS authenticated_can_execute
  `);
  assert.equal(privileges.rows[0].anon_can_execute, false, "anonymous visitors must not execute the private overview");
  assert.equal(privileges.rows[0].authenticated_can_execute, true);

  let anonymousError;
  try { await asAnon("SELECT public.get_my_sites_overview()"); } catch (error) { anonymousError = error; }
  assert.equal(anonymousError?.code, "42501", "anonymous execution must be denied");

  let unauthenticatedError;
  try { await db.query("SELECT public.get_my_sites_overview()"); } catch (error) { unauthenticatedError = error; }
  assert.equal(unauthenticatedError?.code, "42501", "the overview must reject a missing JWT user");

  console.log("PASS My Sites overview: batched unread counts, zero counts, owner/RLS isolation, trials, deletion, entitlement and permanent override");
} finally {
  await db.close();
}
