// Disposable PGlite coverage for pending-payment idempotency, price snapshots and calendar periods.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261225181000_gym_pending_payment_preview_amount_guard.sql", import.meta.url),
  "utf8",
);
const db = await PGlite.create({ dataDir: "memory://" });
const owner = "10000000-0000-4000-8000-000000000001";
const otherOwner = "10000000-0000-4000-8000-000000000002";
const site = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherSite = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const member = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const overlapMember = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const leapMember = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const plan = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const paymentKey = "11111111-1111-4111-8111-111111111111";

async function asOwner(userId, sql, params = []) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)", [userId]);
  await db.exec("SET ROLE authenticated");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("RESET ROLE");
  }
}

const recordPending = (values, memberId = member) => asOwner(owner, `
  SELECT public.gym_record_payment(
    $1::uuid,$2::uuid,$3::uuid,$4::text,'pending',$5::date,$6::text,
    $7::uuid,$8::integer,$9::date,$10::date,$11::integer
  ) AS payment_id
`, [
  site, memberId, plan, values.method ?? "upi", values.requestedStart ?? values.start,
  values.note ?? "", values.key, values.amount, values.start, values.end, values.months ?? 1,
]);

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE public.sites (id uuid PRIMARY KEY, user_id uuid NOT NULL);
    CREATE TABLE public.gym_members (
      id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL,
      name text NOT NULL, whatsapp_number text NOT NULL
    );
    CREATE TABLE public.gym_membership_plans (
      id uuid PRIMARY KEY, site_id uuid NOT NULL, owner_id uuid NOT NULL,
      name text NOT NULL, duration_months integer NOT NULL, price_inr integer NOT NULL,
      is_active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE public.gym_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL, owner_id uuid NOT NULL, member_id uuid NOT NULL,
      plan_id uuid NOT NULL, amount_inr integer NOT NULL, payment_method text NOT NULL,
      status text NOT NULL, note text NOT NULL, requested_starts_on date,
      paid_at timestamptz, idempotency_key uuid NOT NULL, request_fingerprint text NOT NULL,
      plan_name_snapshot text NOT NULL, duration_months_snapshot integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(site_id,owner_id,idempotency_key)
    );
    CREATE TABLE public.gym_memberships (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id uuid NOT NULL, owner_id uuid NOT NULL, member_id uuid NOT NULL,
      plan_id uuid NOT NULL, payment_id uuid NOT NULL,
      starts_on date NOT NULL, expires_on date NOT NULL
    );
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    CREATE FUNCTION public.gym_assert_owner_access(p_site_id uuid) RETURNS uuid
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
      AS $f$
      DECLARE v_owner uuid;
      BEGIN
        SELECT site.user_id INTO v_owner FROM public.sites site
        WHERE site.id=p_site_id AND site.user_id=auth.uid();
        IF NOT FOUND THEN RAISE EXCEPTION 'Gym workspace unavailable' USING ERRCODE='P0002'; END IF;
        RETURN v_owner;
      END;
      $f$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.gym_assert_owner_access(uuid) TO authenticated;
  `);
  await db.exec(migration);
  await db.query("INSERT INTO public.sites(id,user_id) VALUES ($1::uuid,$2::uuid),($3::uuid,$4::uuid)", [site,owner,otherSite,otherOwner]);
  await db.query(`
    INSERT INTO public.gym_members(id,site_id,owner_id,name,whatsapp_number)
    VALUES ($1::uuid,$2::uuid,$3::uuid,'January member','+919876543210'),
      ($4::uuid,$2::uuid,$3::uuid,'Overlap member','+919876543211'),
      ($5::uuid,$2::uuid,$3::uuid,'Leap member','+919876543212')
  `, [member,site,owner,overlapMember,leapMember]);
  await db.query(`
    INSERT INTO public.gym_membership_plans(id,site_id,owner_id,name,duration_months,price_inr,is_active)
    VALUES ($1::uuid,$2::uuid,$3::uuid,'Monthly',1,1000,true)
  `, [plan,site,owner]);

  const january = await recordPending({
    key: paymentKey, start: "2025-01-31", end: "2025-02-27", amount: 1000,
  });
  const firstPaymentId = january.rows[0].payment_id;
  assert.match(firstPaymentId, /^[0-9a-f-]{36}$/i);
  const repeated = await recordPending({
    key: paymentKey, start: "2025-01-31", end: "2025-02-27", amount: 1000,
  });
  assert.equal(repeated.rows[0].payment_id, firstPaymentId,
    "repeating the same idempotency key and payload must return the original payment");
  let reusedKeyError;
  try {
    await recordPending({ key: paymentKey, start: "2025-01-31", end: "2025-02-27", amount: 1000, note: "different payload" });
  } catch (error) { reusedKeyError = error; }
  assert.equal(reusedKeyError?.code, "22023", "an idempotency key cannot be reused for different details");

  const leap = await recordPending({
    key: "33333333-3333-4333-8333-333333333333", start: "2024-01-31", end: "2024-02-28", amount: 1000,
  }, leapMember);
  assert.match(leap.rows[0].payment_id, /^[0-9a-f-]{36}$/i,
    "January 31 in a leap year must use the correct calendar-month expiry");

  const legacyKey = "99999999-9999-4999-8999-999999999999";
  const legacyPayment = "aaaaaaaa-1111-4111-8111-111111111111";
  const legacyFingerprint = await db.query(`
    SELECT pg_catalog.md5(pg_catalog.concat_ws('|',$1::text,$2::text,$3::text,'upi','pending','2025-03-01',''))
      AS fingerprint
  `,[site,member,plan]);
  await db.query(`
    INSERT INTO public.gym_payments(
      id,site_id,owner_id,member_id,plan_id,amount_inr,payment_method,status,note,
      requested_starts_on,idempotency_key,request_fingerprint,plan_name_snapshot,duration_months_snapshot
    ) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,1000,'upi','pending','',
      '2025-03-01',$6::uuid,$7,'Monthly',1)
  `,[legacyPayment,site,owner,member,plan,legacyKey,legacyFingerprint.rows[0].fingerprint]);
  const recoveredLegacy = await recordPending({
    key: legacyKey, start: "2025-03-01", end: "2025-03-31", amount: 1000,
  });
  assert.equal(recoveredLegacy.rows[0].payment_id,legacyPayment,
    "legacy MD5 payment request keys must recover without creating a second pending payment");

  const noActivation = await db.query("SELECT count(*)::integer AS count FROM public.gym_memberships");
  assert.equal(noActivation.rows[0].count, 0, "recording a pending payment must not activate a membership");

  let duplicatePendingError;
  try {
    await recordPending({ key: "abababab-abab-4bab-8bab-abababababab", start: "2025-04-01", end: "2025-04-30", amount: 1000 });
  } catch (error) { duplicatePendingError = error; }
  assert.equal(duplicatePendingError?.code, "23505",
    "a second pending payment for the same member and plan requires the first to be confirmed or cancelled");
  const savedTerms = await db.query(`
    SELECT amount_inr,status,plan_name_snapshot,duration_months_snapshot
    FROM public.gym_payments WHERE id=$1::uuid
  `, [firstPaymentId]);
  assert.equal(savedTerms.rows[0].amount_inr, 1000);
  assert.equal(savedTerms.rows[0].status, "pending");
  assert.equal(savedTerms.rows[0].plan_name_snapshot, "Monthly");
  assert.equal(savedTerms.rows[0].duration_months_snapshot, 1);

  await db.query("UPDATE public.gym_membership_plans SET price_inr=1200 WHERE id=$1::uuid", [plan]);
  let stalePriceError;
  try {
    await recordPending({ key: "44444444-4444-4444-8444-444444444444", start: "2025-05-01", end: "2025-05-31", amount: 1000 });
  } catch (error) { stalePriceError = error; }
  assert.equal(stalePriceError?.code, "40001", "a changed plan price must invalidate the old preview");
  await db.query("UPDATE public.gym_membership_plans SET price_inr=1000 WHERE id=$1::uuid", [plan]);

  await db.query("UPDATE public.gym_membership_plans SET duration_months=2 WHERE id=$1::uuid", [plan]);
  let staleDurationError;
  try {
    await recordPending({ key: "88888888-8888-4888-8888-888888888888", start: "2025-05-01", end: "2025-05-31", amount: 1000, months: 1 });
  } catch (error) { staleDurationError = error; }
  assert.equal(staleDurationError?.code, "40001", "a changed plan duration must invalidate the old preview");
  await db.query("UPDATE public.gym_membership_plans SET duration_months=1 WHERE id=$1::uuid", [plan]);

  await db.query(`
    INSERT INTO public.gym_memberships(site_id,owner_id,member_id,plan_id,payment_id,starts_on,expires_on)
    VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'2025-06-10','2025-06-20')
  `, [site,owner,overlapMember,plan,firstPaymentId]);
  let overlapError;
  try {
    await asOwner(owner, `
      SELECT public.gym_record_payment(
        $1::uuid,$2::uuid,$3::uuid,'cash','pending','2025-06-15','',
        '55555555-5555-4555-8555-555555555555'::uuid,1000,'2025-06-15','2025-07-14',1
      )
    `, [site,overlapMember,plan]);
  } catch (error) { overlapError = error; }
  assert.equal(overlapError?.code, "23P01", "a pending payment cannot reserve overlapping membership dates");

  let crossTenantError;
  try {
    await asOwner(owner, `
      SELECT public.gym_record_payment(
        $1::uuid,$2::uuid,$3::uuid,'cash','pending','2025-07-01','',
        '66666666-6666-4666-8666-666666666666'::uuid,1000,'2025-07-01','2025-07-31',1
      )
    `, [otherSite,member,plan]);
  } catch (error) { crossTenantError = error; }
  assert.equal(crossTenantError?.code, "P0002", "another owner's gym must remain inaccessible");

  let paidStatusError;
  try {
    await asOwner(owner, `
      SELECT public.gym_record_payment(
        $1::uuid,$2::uuid,$3::uuid,'cash','paid','2025-08-01','',
        '77777777-7777-4777-8777-777777777777'::uuid,1000,'2025-08-01','2025-08-31',1
      )
    `, [site,member,plan]);
  } catch (error) { paidStatusError = error; }
  assert.equal(paidStatusError?.code, "22023", "the pending-payment RPC must reject paid status");

  console.log("PASS Gym pending payment idempotency, preview guards, calendar periods and tenant isolation");
} finally {
  await db.close();
}
