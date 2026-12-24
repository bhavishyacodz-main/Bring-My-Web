// Disposable PGlite coverage for owner-scoped Gym expiry lists and lifetime totals.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261223090540_gym_complete_expiry_and_financial_overviews.sql", import.meta.url),
  "utf8",
);
const deletionMigration = readFileSync(
  new URL("../supabase/migrations/20261223141620_gym_write_guard_site_deletion.sql", import.meta.url),
  "utf8",
);
const reminderMigration = readFileSync(
  new URL("../supabase/migrations/20261223072759_gym_reminder_resend_marker.sql", import.meta.url),
  "utf8",
);
const reminderReconciliationMigration = readFileSync(
  new URL("../supabase/migrations/20261223151756_reconcile_gym_reminder_rpc.sql", import.meta.url),
  "utf8",
);
const bootstrapMigration = readFileSync(
  new URL("../supabase/migrations/20261223160344_gym_dashboard_bootstrap.sql", import.meta.url),
  "utf8",
);
const consistentBootstrapMigration = readFileSync(
  new URL("../supabase/migrations/20261225130000_gym_dashboard_bootstrap_consistent_snapshot.sql", import.meta.url),
  "utf8",
);
const monthlyFinancialMigration = readFileSync(
  new URL("../supabase/migrations/20261225140000_gym_monthly_financial_summary.sql", import.meta.url),
  "utf8",
);
const whatsappCommunicationMigration = readFileSync(
  new URL("../supabase/migrations/20261225142000_gym_whatsapp_communication_consent_and_history.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "10000000-0000-4000-8000-000000000002";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function asOwner(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("RESET ROLE");
  }
}

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;

    CREATE TABLE public.sites (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL,
      template_id text NOT NULL,
      name text NOT NULL DEFAULT 'Test Gym'
    );
    CREATE TABLE public.gym_members (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      name text NOT NULL,
      whatsapp_number text NOT NULL,
      email text NOT NULL,
      location text NOT NULL,
      whatsapp_consent boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.gym_memberships (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      member_id uuid NOT NULL,
      plan_id uuid NOT NULL,
      payment_id uuid NOT NULL,
      starts_on date NOT NULL,
      expires_on date NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.gym_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      amount_inr integer NOT NULL,
      status text NOT NULL,
      paid_at timestamptz
    );
    CREATE TABLE public.gym_reminder_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      member_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      reminder_type text NOT NULL,
      recorded_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (membership_id, reminder_type)
    );
    CREATE TABLE public.site_publish_entitlements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      plan_duration_days integer NOT NULL DEFAULT 30,
      price_paid_inr integer NOT NULL DEFAULT 0
    );
    CREATE TABLE public.site_publish_account_overrides (
      owner_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz
    );
    CREATE TABLE public.site_deletion_requests (
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      status text NOT NULL
    );
    CREATE TABLE public.gym_profiles (
      site_id uuid PRIMARY KEY,
      owner_id uuid NOT NULL,
      gym_name text NOT NULL DEFAULT 'Test Gym',
      whatsapp_number text NOT NULL DEFAULT '+919876543210',
      email text NOT NULL DEFAULT '',
      location text NOT NULL DEFAULT 'Jabalpur'
    );
    CREATE TABLE public.gym_membership_plans (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      name text NOT NULL DEFAULT 'Monthly',
      duration_months integer NOT NULL DEFAULT 1,
      price_inr integer NOT NULL DEFAULT 1500,
      is_active boolean NOT NULL DEFAULT true
    );
    ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_publish_entitlements ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.site_deletion_requests ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.gym_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.gym_profiles ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.gym_membership_plans ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.gym_reminder_logs ENABLE ROW LEVEL SECURITY;
    CREATE POLICY gym_reminder_logs_owner_select ON public.gym_reminder_logs FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    GRANT SELECT ON public.gym_reminder_logs TO authenticated;
    CREATE POLICY sites_owner_select ON public.sites FOR SELECT TO authenticated
      USING (user_id = (SELECT auth.uid()));
    CREATE POLICY gym_members_owner_select ON public.gym_members FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()) AND EXISTS (
        SELECT 1 FROM public.sites s WHERE s.id=gym_members.site_id AND s.user_id=(SELECT auth.uid())
          AND s.template_id='tpl_gym_membership_manager_v1'
      ));
    CREATE POLICY entitlements_owner_select ON public.site_publish_entitlements FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY deletion_requests_owner_select ON public.site_deletion_requests FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY profiles_owner_select ON public.gym_profiles FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    CREATE POLICY plans_owner_select ON public.gym_membership_plans FOR SELECT TO authenticated
      USING (owner_id = (SELECT auth.uid()));
    GRANT SELECT ON public.sites, public.site_publish_entitlements, public.site_deletion_requests,
      public.gym_profiles, public.gym_membership_plans TO authenticated;
    CREATE FUNCTION public.get_my_site_publication_entitlement(p_site_id uuid)
    RETURNS TABLE(
      entitled boolean, expires_at timestamptz, trial_eligible boolean, trial_used boolean,
      trial_started_at timestamptz, trial_expires_at timestamptz, entitlement_source text,
      total_expires_at timestamptz, next_starts_at timestamptz, next_expires_at timestamptz,
      upcoming_entitlement_count integer
    )
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS $f$
      SELECT
        EXISTS (SELECT 1 FROM public.site_publish_entitlements e
          WHERE e.site_id=p_site_id AND e.owner_id=auth.uid()
            AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()),
        (SELECT e.expires_at FROM public.site_publish_entitlements e
          WHERE e.site_id=p_site_id AND e.owner_id=auth.uid()
            AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
          ORDER BY e.expires_at DESC LIMIT 1),
        false, false, NULL::timestamptz, NULL::timestamptz, 'subscription',
        (SELECT pg_catalog.max(e.expires_at) FROM public.site_publish_entitlements e
          WHERE e.site_id=p_site_id AND e.owner_id=auth.uid()),
        (SELECT pg_catalog.min(e.starts_at) FROM public.site_publish_entitlements e
          WHERE e.site_id=p_site_id AND e.owner_id=auth.uid() AND e.starts_at>pg_catalog.now()),
        (SELECT pg_catalog.min(e.expires_at) FROM public.site_publish_entitlements e
          WHERE e.site_id=p_site_id AND e.owner_id=auth.uid() AND e.starts_at>pg_catalog.now()),
        (SELECT pg_catalog.count(*)::integer FROM public.site_publish_entitlements e
          WHERE e.site_id=p_site_id AND e.owner_id=auth.uid() AND e.starts_at>pg_catalog.now())
      WHERE EXISTS (SELECT 1 FROM public.sites s WHERE s.id=p_site_id AND s.user_id=auth.uid());
    $f$;
    GRANT EXECUTE ON FUNCTION public.get_my_site_publication_entitlement(uuid) TO authenticated;
    CREATE FUNCTION public.is_site_deletion_pending(p_site_id uuid) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
      AS $f$ SELECT EXISTS (SELECT 1 FROM public.site_deletion_requests d WHERE d.site_id=p_site_id AND d.status='pending') $f$;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.gym_members TO authenticated;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
  `);

  await db.query("INSERT INTO auth.users(id) VALUES ($1::uuid),($2::uuid)", [owner, otherOwner]);
  await db.exec(readFileSync(new URL("../supabase/migrations/20261223072719_gym_readonly_dashboard_summary.sql", import.meta.url), "utf8"));
  await db.exec(migration);
  await db.exec(deletionMigration);
  await db.exec(reminderMigration);
  await db.exec(reminderReconciliationMigration);
  await db.exec(bootstrapMigration);
  // Keep the disposable database migration order identical to timestamp order.
  await db.exec(consistentBootstrapMigration);
  await db.exec(monthlyFinancialMigration);
  await db.exec(whatsappCommunicationMigration);
  await db.query("INSERT INTO public.sites(id,user_id,template_id) VALUES ($1::uuid,$2::uuid,'tpl_gym_membership_manager_v1'),($3::uuid,$4::uuid,'tpl_gym_membership_manager_v1')",
    [site, owner, otherSite, otherOwner]);
  await db.query("INSERT INTO public.site_publish_entitlements(site_id,owner_id,starts_at,expires_at) VALUES ($1::uuid,$2::uuid,now()-interval '1 day',now()+interval '30 days'),($3::uuid,$4::uuid,now()-interval '1 day',now()+interval '30 days')",
    [site, owner, otherSite, otherOwner]);
  await db.query("INSERT INTO public.site_publish_entitlements(site_id,owner_id,starts_at,expires_at,plan_duration_days,price_paid_inr) VALUES ($1::uuid,$2::uuid,now()+interval '30 days',now()+interval '60 days',30,299)",
    [site, owner]);
  await db.query("INSERT INTO public.gym_profiles(site_id,owner_id,gym_name,whatsapp_number,email,location) VALUES ($1::uuid,$2::uuid,'Performance Test Gym','+919876543210','gym@example.test','Jabalpur')",
    [site, owner]);
  await db.query("INSERT INTO public.gym_membership_plans(site_id,owner_id,name,duration_months,price_inr,is_active) VALUES ($1::uuid,$2::uuid,'Monthly',1,1500,true)",
    [site, owner]);

  await db.exec("SET TIME ZONE 'Asia/Kolkata'");
  await db.query(`
    INSERT INTO public.gym_members(site_id,owner_id,name,whatsapp_number,email,location)
    SELECT $1::uuid,$2::uuid,
      'Expiring '||pg_catalog.lpad(n::text,3,'0'),
      '+91987654'||pg_catalog.lpad(n::text,4,'0'),
      'member'||n||'@example.test','Jabalpur'
    FROM pg_catalog.generate_series(1,101) n
  `, [site, owner]);

  await db.query(`
    INSERT INTO public.gym_memberships(site_id,owner_id,member_id,plan_id,payment_id,starts_on,expires_on,created_at)
    SELECT $1::uuid,$2::uuid,m.id,gen_random_uuid(),gen_random_uuid(),
      CURRENT_DATE-30,CURRENT_DATE+3,now()-interval '90 days'
    FROM public.gym_members m
    WHERE m.site_id=$1::uuid AND m.name LIKE 'Expiring %'
  `, [site, owner]);

  await db.query(`
    INSERT INTO public.gym_members(site_id,owner_id,name,whatsapp_number,email,location)
    VALUES
      ($1::uuid,$2::uuid,'Expired A','+919999000001','expired-a@example.test','Jabalpur'),
      ($1::uuid,$2::uuid,'Expired B','+919999000002','expired-b@example.test','Jabalpur'),
      ($1::uuid,$2::uuid,'Future renewal','+919999000003','future@example.test','Jabalpur'),
      ($3::uuid,$4::uuid,'Other owner member','+919999000004','other@example.test','Jabalpur')
  `, [site, owner, otherSite, otherOwner]);

  await db.query(`
    INSERT INTO public.gym_memberships(site_id,owner_id,member_id,plan_id,payment_id,starts_on,expires_on)
    SELECT $1::uuid,$2::uuid,m.id,gen_random_uuid(),gen_random_uuid(),CURRENT_DATE-30,CURRENT_DATE-10
    FROM public.gym_members m WHERE m.site_id=$1::uuid AND m.name IN ('Expired A','Expired B')
  `, [site, owner]);

  await db.query(`
    INSERT INTO public.gym_memberships(site_id,owner_id,member_id,plan_id,payment_id,starts_on,expires_on)
    SELECT $1::uuid,$2::uuid,m.id,gen_random_uuid(),gen_random_uuid(),CURRENT_DATE-20,CURRENT_DATE+3
    FROM public.gym_members m WHERE m.site_id=$1::uuid AND m.name='Future renewal'
  `, [site, owner]);

  // The current membership remains the effective record while a renewal is scheduled.
  await db.query(`
    INSERT INTO public.gym_memberships(site_id,owner_id,member_id,plan_id,payment_id,starts_on,expires_on)
    SELECT $1::uuid,$2::uuid,m.id,gen_random_uuid(),gen_random_uuid(),CURRENT_DATE+4,CURRENT_DATE+34
    FROM public.gym_members m WHERE m.site_id=$1::uuid AND m.name='Future renewal'
  `, [site, owner]);

  await db.query(`
    INSERT INTO public.gym_memberships(site_id,owner_id,member_id,plan_id,payment_id,starts_on,expires_on)
    SELECT $1::uuid,$2::uuid,m.id,gen_random_uuid(),gen_random_uuid(),CURRENT_DATE-30,CURRENT_DATE+2
    FROM public.gym_members m WHERE m.owner_id=$2::uuid
  `, [otherSite, otherOwner]);

  await db.query(`
    INSERT INTO public.gym_payments(site_id,owner_id,amount_inr,status,paid_at)
    VALUES
      ($1::uuid,$2::uuid,299,'paid',now()),
      ($1::uuid,$2::uuid,499,'paid',now()-interval '40 days'),
      ($1::uuid,$2::uuid,17,'paid',(pg_catalog.date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')),
      ($1::uuid,$2::uuid,23,'paid',((pg_catalog.date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') + interval '1 month') AT TIME ZONE 'Asia/Kolkata')),
      ($1::uuid,$2::uuid,100,'pending',NULL),
      ($1::uuid,$2::uuid,200,'cancelled',NULL),
      ($3::uuid,$4::uuid,9999,'paid',now())
  `, [site, owner, otherSite, otherOwner]);

  const writeAccess = await asOwner(owner,
    "SELECT public.gym_owner_write_allowed($1::uuid) AS allowed", [site]);
  assert.equal(writeAccess.rows[0].allowed, true, "active owners can edit while deletion is not pending");
  await asOwner(owner,
    "INSERT INTO public.gym_members(site_id,owner_id,name,whatsapp_number,email,location) VALUES ($1::uuid,$2::uuid,'Allowed write','+919999111111','allowed@example.test','Jabalpur')",
    [site, owner]);

  await db.query("UPDATE public.gym_members SET whatsapp_consent=true WHERE site_id=$1::uuid AND name='Expiring 001'", [site]);
  const reminderMember = await db.query("SELECT id FROM public.gym_members WHERE site_id=$1::uuid AND name='Expiring 001'", [site]);
  const memberId = reminderMember.rows[0].id;
  const firstReminder = await asOwner(owner,
    "SELECT public.gym_log_reminder($1::uuid,'3_day') AS id", [memberId]);
  const reminderId = firstReminder.rows[0].id;
  await db.query("UPDATE public.gym_reminder_logs SET recorded_at=now()-interval '1 day' WHERE id=$1::uuid", [reminderId]);
  const secondReminder = await asOwner(owner,
    "SELECT public.gym_log_reminder($1::uuid,'3_day') AS id", [memberId]);
  assert.equal(secondReminder.rows[0].id, reminderId, "re-marking a reminder must update the existing record");
  const reminderTimestamp = await db.query("SELECT recorded_at FROM public.gym_reminder_logs WHERE id=$1::uuid", [reminderId]);
  assert.ok(new Date(reminderTimestamp.rows[0].recorded_at).getTime() > Date.now() - 60_000, "resent reminder timestamp must refresh");
  let nullReminderTypeError;
  try {
    await asOwner(owner, "SELECT public.gym_log_reminder($1::uuid,NULL)", [memberId]);
  } catch (error) {
    nullReminderTypeError = error;
  }
  assert.equal(nullReminderTypeError?.code, "22023", "null reminder types must be rejected explicitly");

  await db.query("UPDATE public.gym_members SET whatsapp_consent=true WHERE site_id=$1::uuid AND name='Future renewal'", [site]);
  const futureRenewalMember = await db.query("SELECT id FROM public.gym_members WHERE site_id=$1::uuid AND name='Future renewal'", [site]);
  const futureMemberId = futureRenewalMember.rows[0].id;
  const currentMembership = await db.query(
    "SELECT id FROM public.gym_memberships WHERE site_id=$1::uuid AND member_id=$2::uuid AND starts_on<=CURRENT_DATE ORDER BY expires_on DESC LIMIT 1",
    [site, futureMemberId],
  );
  const scheduledReminder = await asOwner(owner,
    "SELECT public.gym_log_reminder($1::uuid,'3_day') AS id", [futureMemberId]);
  const scheduledReminderMembership = await db.query(
    "SELECT membership_id FROM public.gym_reminder_logs WHERE id=$1::uuid", [scheduledReminder.rows[0].id],
  );
  assert.equal(scheduledReminderMembership.rows[0].membership_id, currentMembership.rows[0].id,
    "reminder must attach to the active membership rather than the scheduled future renewal");

  await db.query("INSERT INTO public.site_deletion_requests(site_id,owner_id,status) VALUES ($1::uuid,$2::uuid,'pending')", [site, owner]);
  const deletionBlocked = await asOwner(owner,
    "SELECT public.gym_owner_write_allowed($1::uuid) AS allowed", [site]);
  assert.equal(deletionBlocked.rows[0].allowed, false, "pending deletion must disable Gym mutations");
  let deletionWriteError;
  try {
    await asOwner(owner,
      "INSERT INTO public.gym_members(site_id,owner_id,name,whatsapp_number,email,location) VALUES ($1::uuid,$2::uuid,'Blocked write','+919999111112','blocked@example.test','Jabalpur')",
      [site, owner]);
  } catch (error) {
    deletionWriteError = error;
  }
  assert.equal(deletionWriteError?.code, "42501", "RLS must block writes during pending deletion");

  const firstPage = await asOwner(owner,
    "SELECT * FROM public.gym_membership_expiry_readonly($1::uuid,'expiring',100,0)", [site]);
  assert.equal(firstPage.rows.length, 100, "expiry list must return the requested first page");
  assert.equal(Number(firstPage.rows[0].total_count), 102, "expiry count must include records beyond the initial member page");
  assert.ok(firstPage.rows.every((row) => Number(row.days_remaining) >= 0 && Number(row.days_remaining) <= 7));

  const secondPage = await asOwner(owner,
    "SELECT * FROM public.gym_membership_expiry_readonly($1::uuid,'expiring',100,100)", [site]);
  assert.equal(secondPage.rows.length, 2, "expiry pagination must return remaining records without duplication");
  assert.ok(secondPage.rows.every((row) => row.member_name !== "Other owner member"));

  const expired = await asOwner(owner,
    "SELECT * FROM public.gym_membership_expiry_readonly($1::uuid,'expired',50,0)", [site]);
  assert.deepEqual(expired.rows.map((row) => row.member_name).sort(), ["Expired A", "Expired B"]);
  assert.ok(expired.rows.every((row) => Number(row.days_remaining) < 0));

  const dashboard = await asOwner(owner,
    "SELECT * FROM public.gym_dashboard_summary_readonly($1::uuid)", [site]);
  assert.equal(Number(dashboard.rows[0].total_members), 105);
  assert.equal(Number(dashboard.rows[0].active_members), 102);
  assert.equal(Number(dashboard.rows[0].expiring_soon), 102);
  assert.equal(Number(dashboard.rows[0].expired), 2, "overview counts must match the complete paginated expiry lists");

  const financial = await asOwner(owner,
    "SELECT * FROM public.gym_dashboard_financial_summary_readonly($1::uuid)", [site]);
  assert.equal(Number(financial.rows[0].paid_total_inr), 838, "paid total must include every paid payment, including exact month-boundary records");
  assert.equal(Number(financial.rows[0].paid_month_total_inr), 316, "monthly revenue must include the India month start and exclude the next month start");
  assert.equal(Number(financial.rows[0].pending_total_inr), 100, "pending amount must exclude paid and cancelled payments");
  assert.equal(Number(financial.rows[0].paid_count), 4);
  assert.equal(Number(financial.rows[0].pending_count), 1);
  assert.equal(Number(financial.rows[0].total_payment_count), 6, "other owners' payments must not enter the summary");

  const bootstrapResult = await asOwner(owner,
    "SELECT public.gym_dashboard_bootstrap($1::uuid) AS data", [site]);
  const bootstrap = bootstrapResult.rows[0].data;
  assert.equal(bootstrap.site.id, site, "bootstrap must include the owner's Gym site");
  assert.equal(bootstrap.site.name, "Test Gym");
  assert.equal(typeof bootstrap.server_now, "string", "bootstrap must include a server timestamp from the same snapshot");
  assert.equal(Number.isFinite(Date.parse(bootstrap.server_now)), true);
  assert.equal(bootstrap.active_entitlement !== null, true, "bootstrap must include active access");
  assert.equal(bootstrap.latest_entitlement !== null, true, "bootstrap must include the latest entitlement");
  assert.equal(bootstrap.upcoming_entitlements.length, 1, "bootstrap must include future renewals");
  assert.equal(bootstrap.deletion_pending, true, "bootstrap must surface the deletion requested earlier");
  assert.equal(bootstrap.publication_entitlement.entitled, true);
  assert.equal(bootstrap.profile.gym_name, "Performance Test Gym");
  assert.equal(bootstrap.plans.length, 1);
  assert.equal(Number(bootstrap.summary.total_members), 105);
  assert.equal(bootstrap.expiring.length, 5, "bootstrap should return only the first five expiring records");
  assert.ok(bootstrap.expiring.every(row => typeof row.member_created_at === "string" && typeof row.membership_created_at === "string" && typeof row.payment_id === "string"));
  assert.ok(bootstrap.expiring.every(row => Object.hasOwn(row, "latest_reminder_at")), "bootstrap must include reminder metadata on each expiry row");
  assert.equal(bootstrap.expired.length, 2);
  assert.ok(bootstrap.expired.every(row => Object.hasOwn(row, "latest_reminder_at")));
  assert.equal(Number(bootstrap.financial.paid_total_inr), 838);
  assert.equal(Number(bootstrap.financial.paid_month_total_inr), 316);
  assert.equal(Number(bootstrap.financial.pending_total_inr), 100);

  const bootstrapPrivileges = await db.query(
    "SELECT has_function_privilege('anon','public.gym_dashboard_bootstrap(uuid)','EXECUTE') AS anon_can_execute, has_function_privilege('authenticated','public.gym_dashboard_bootstrap(uuid)','EXECUTE') AS authenticated_can_execute",
  );
  assert.equal(bootstrapPrivileges.rows[0].anon_can_execute, false, "anonymous visitors must not execute the private bootstrap");
  assert.equal(bootstrapPrivileges.rows[0].authenticated_can_execute, true);

  const financialPrivileges = await db.query(
    "SELECT has_function_privilege('anon','public.gym_dashboard_financial_summary_readonly(uuid)','EXECUTE') AS anon_can_execute, has_function_privilege('authenticated','public.gym_dashboard_financial_summary_readonly(uuid)','EXECUTE') AS authenticated_can_execute",
  );
  assert.equal(financialPrivileges.rows[0].anon_can_execute, false, "anonymous visitors must not execute the private financial summary");
  assert.equal(financialPrivileges.rows[0].authenticated_can_execute, true);

  let financialOwnerIsolationError;
  try {
    await asOwner(owner, "SELECT * FROM public.gym_dashboard_financial_summary_readonly($1::uuid)", [otherSite]);
  } catch (error) {
    financialOwnerIsolationError = error;
  }
  assert.equal(financialOwnerIsolationError?.code, "P0002", "financial summaries must not expose another owner's payments");

  let ownerIsolationError;
  try {
    await asOwner(owner, "SELECT * FROM public.gym_membership_expiry_readonly($1::uuid,'expiring',50,0)", [otherSite]);
  } catch (error) {
    ownerIsolationError = error;
  }
  assert.equal(ownerIsolationError?.code, "P0002", "a customer must not read another owner's expiry records");
  let bootstrapOwnerIsolationError;
  try {
    await asOwner(owner, "SELECT public.gym_dashboard_bootstrap($1::uuid)", [otherSite]);
  } catch (error) {
    bootstrapOwnerIsolationError = error;
  }
  assert.equal(bootstrapOwnerIsolationError?.code, "P0002", "bootstrap must not return another owner's dashboard");

  let invalidStatusError;
  try {
    await asOwner(owner, "SELECT * FROM public.gym_membership_expiry_readonly($1::uuid,'all',50,0)", [site]);
  } catch (error) {
    invalidStatusError = error;
  }
  assert.equal(invalidStatusError?.code, "22023", "expiry RPC must reject unsupported filters");


  await db.query("DELETE FROM public.site_deletion_requests WHERE site_id=$1::uuid AND owner_id=$2::uuid", [site, owner]);

  const communicationMember = await asOwner(owner,
    "SELECT id FROM public.gym_members WHERE site_id=$1::uuid AND name='Expiring 001'", [site]);
  assert.equal(communicationMember.rows.length, 1);
  const communicationMemberId = communicationMember.rows[0].id;

  let marketingWithoutGeneralError;
  try {
    await db.query(
      "UPDATE public.gym_members SET whatsapp_marketing_consent=true,whatsapp_marketing_consent_at=now() WHERE id=$1::uuid",
      [communicationMemberId]);
  } catch (error) { marketingWithoutGeneralError = error; }
  assert.equal(marketingWithoutGeneralError?.code, "23514",
    "promotional consent must require general WhatsApp consent");

  await db.query(
    "UPDATE public.gym_members SET whatsapp_general_consent=true,whatsapp_general_consent_at=now(),whatsapp_marketing_consent=true,whatsapp_marketing_consent_at=now() WHERE id=$1::uuid",
    [communicationMemberId]);
  const communicationIdempotencyKey = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const communicationInsert = await asOwner(owner,
    "INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,'welcome','Welcome to the gym', $4::uuid) RETURNING id",
    [site, owner, communicationMemberId, communicationIdempotencyKey]);
  assert.equal(communicationInsert.rows.length, 1);

  const ownerCommunicationHistory = await asOwner(owner,
    "SELECT id,message_type,message_text FROM public.gym_communication_logs WHERE id=$1::uuid",
    [communicationInsert.rows[0].id]);
  assert.equal(ownerCommunicationHistory.rows.length, 1,
    "the owner must be able to read their own communication history");

  const otherOwnerCommunicationHistory = await asOwner(otherOwner,
    "SELECT id FROM public.gym_communication_logs WHERE id=$1::uuid",
    [communicationInsert.rows[0].id]);
  assert.equal(otherOwnerCommunicationHistory.rows.length, 0,
    "communication history must be isolated between gym owners");

  let duplicateCommunicationKeyError;
  try {
    await asOwner(owner,
      "INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,'welcome','Welcome to the gym', $4::uuid)",
      [site, owner, communicationMemberId, communicationIdempotencyKey]);
  } catch (error) { duplicateCommunicationKeyError = error; }
  assert.equal(duplicateCommunicationKeyError?.code, "23505",
    "communication retries must not create duplicate history entries");

  await db.query("INSERT INTO public.site_deletion_requests(site_id,owner_id,status) VALUES ($1::uuid,$2::uuid,'pending')", [site, owner]);
  let communicationDuringDeletionError;
  try {
    await asOwner(owner,
      "INSERT INTO public.gym_communication_logs(site_id,owner_id,member_id,message_type,message_text,idempotency_key) VALUES ($1::uuid,$2::uuid,$3::uuid,'welcome','Must be blocked during deletion','dddddddd-dddd-4ddd-8ddd-dddddddddddd')",
      [site, owner, communicationMemberId]);
  } catch (error) { communicationDuringDeletionError = error; }
  assert.equal(communicationDuringDeletionError?.code, "42501",
    "RLS must block direct communication-log inserts during pending site deletion");

  const communicationPrivileges = await db.query(
    "SELECT has_table_privilege('anon','public.gym_communication_logs','SELECT') AS anon_can_read, has_table_privilege('anon','public.gym_communication_logs','INSERT') AS anon_can_insert, has_table_privilege('authenticated','public.gym_communication_logs','SELECT') AS owner_can_read, has_table_privilege('authenticated','public.gym_communication_logs','INSERT') AS owner_can_insert",
  );
  assert.equal(communicationPrivileges.rows[0].anon_can_read, false);
  assert.equal(communicationPrivileges.rows[0].anon_can_insert, false);
  assert.equal(communicationPrivileges.rows[0].owner_can_read, true);
  assert.equal(communicationPrivileges.rows[0].owner_can_insert, true);

  const communicationRls = await db.query(
    "SELECT relrowsecurity FROM pg_class WHERE oid='public.gym_communication_logs'::regclass",
  );
  assert.equal(communicationRls.rows[0].relrowsecurity, true,
    "communication history must have RLS enabled");

  console.log("PASS Gym dashboard bootstrap, owner/RLS isolation, expiry pagination, India-month revenue boundaries, WhatsApp consent constraints and communication history isolation");
} finally {
  await db.close();
}
