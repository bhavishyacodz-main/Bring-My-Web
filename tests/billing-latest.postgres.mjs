// All committed migrations in a disposable PGlite database. Provider IDs below are synthetic.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { retireLegacyCreation, setup, owner, other } from "./rentals/database.mjs";
// Exercise sites created before legacy templates left the gallery.
const db = await setup(undefined, { beforeRetirement: true });
async function asRole(role, subject, query, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [subject ?? ""]);
  await db.exec("set role " + role);
  try { return await db.query(query, args); }
  finally { await db.exec("reset role"); }
}
const customer = (query, args) => asRole("authenticated", owner, query, args);
const service = (query, args) => asRole("service_role", null, query, args);
const dateOnly = (value) => new Date(value).toISOString().slice(0, 10);
const one = async (result) => (await result).rows[0];
try {
  assert.equal((await db.query("select public.billing_commercial_schema_status() as ready")).rows[0].ready, true,
    "checkout readiness must include reconciliation, atomic publication and active template-plan alignment");
  await db.query("update public.commercial_plan_catalog set is_active=false where template_id='tpl_gym_membership_manager_v1'");
  assert.equal((await db.query("select public.billing_commercial_schema_status() as ready")).rows[0].ready, false,
    "checkout must fail closed when a published template has no active commercial plan");
  await db.query("update public.commercial_plan_catalog set is_active=true where template_id='tpl_gym_membership_manager_v1'");
  await db.query("update public.site_template_registry set publication_status='unpublished' where template_id='tpl_gym_membership_manager_v1'");
  assert.equal((await db.query("select public.billing_commercial_schema_status() as ready")).rows[0].ready, false,
    "checkout must fail closed when active prices belong to an unpublished template");
  await db.query("update public.site_template_registry set publication_status='published' where template_id='tpl_gym_membership_manager_v1'");
  assert.equal((await db.query("select public.billing_commercial_schema_status() as ready")).rows[0].ready, true);
  const site = (await one(customer("select id from public.create_site_draft_idempotent('Test studio','test-studio','tpl_biostudio_v1','1.1.1',2,$1)", [randomUUID()]))).id;
  assert.equal((await db.query("select has_function_privilege('authenticated','public.request_billing_refund(uuid,text)','execute') as allowed")).rows[0].allowed, false,
    "the legacy two-argument refund RPC must not bypass the three-day eligibility and mobile-number checks");
  assert.equal((await db.query("select has_function_privilege('authenticated','public.request_billing_refund(uuid,text,text)','execute') as allowed")).rows[0].allowed, true,
    "the current authenticated refund RPC remains available to the application");
  const create = (days, key = randomUUID()) => one(customer("select * from public.create_billing_order($1,$2,$3)", [site, days, key]));
  const skillSite = (await one(customer(
    "select id from public.create_site_draft_idempotent('Test school','test-school','tpl_skillbridge_education_v1','1.1.1',2,$1)",
    [randomUUID()],
  ))).id;
  const gymSite = (await one(customer(
    "select id from public.create_site_draft_idempotent('Test gym','test-gym','tpl_gym_membership_manager_v1','1.0.2',2,$1)",
    [randomUUID()],
  ))).id;

  await retireLegacyCreation(db);
  const launchPrices = await db.query(
    "select template_id,duration_days,price_inr from public.commercial_plan_catalog where is_active and template_id in ('tpl_biostudio_v1','tpl_skillbridge_education_v1') order by template_id,duration_days",
  );
  assert.equal(launchPrices.rows.length,10,"both launch templates must expose all five publishing durations");
  assert.deepEqual(
    launchPrices.rows.filter((row) => row.template_id === "tpl_biostudio_v1").map((row) => row.price_inr),
    [79, 199, 499, 899, 1499],
    "BioStudio prices must come from the authoritative database catalogue",
  );
  assert.deepEqual(
    launchPrices.rows.filter((row) => row.template_id === "tpl_skillbridge_education_v1").map((row) => row.price_inr),
    [129, 349, 899, 1599, 2799],
    "SkillBridge prices must come from the authoritative database catalogue",
  );
  const gymPrices = await db.query(
    "select duration_days,price_inr from public.commercial_plan_catalog where is_active and template_id='tpl_gym_membership_manager_v1' order by duration_days",
  );
  assert.deepEqual(gymPrices.rows,[
    {duration_days:30,price_inr:299},
    {duration_days:90,price_inr:499},
    {duration_days:180,price_inr:749},
  ],"Gym Manager subscription prices must match the published one-, three- and six-month offers");
  const gymOrder = await one(customer(
    "select * from public.create_billing_order($1,90,$2)",
    [gymSite,randomUUID()],
  ));
  assert.equal(gymOrder.amount_due_inr,499);
  await service("select public.claim_billing_order_checkout($1)", [gymOrder.order_id]);
  await service("select public.attach_razorpay_order($1,'order_gymcontract123')", [gymOrder.order_id]);
  const gymCapture = await one(service(
    "select * from public.complete_billing_order($1,$2,49900,'INR')",
    ["order_gymcontract123","pay_gymcontract123"],
  ));
  assert.equal(gymCapture.disposition,"fulfilled","Gym payment must fulfil despite its template-specific entitlement snapshot");
  const gymCalendarMember = await one(customer(
    "insert into public.gym_members(site_id,owner_id,name,whatsapp_number,email,location) values($1,$2,'Calendar Test','+919999000001','','') returning id",
    [gymSite, owner],
  ));
  const gymOneMonthPlan = await one(customer(
    "insert into public.gym_membership_plans(site_id,owner_id,name,duration_months,price_inr) values($1,$2,'Calendar One Month',1,299) returning id",
    [gymSite, owner],
  ));
  const gymThreeMonthPlan = await one(customer(
    "insert into public.gym_membership_plans(site_id,owner_id,name,duration_months,price_inr) values($1,$2,'Calendar Three Months',3,499) returning id",
    [gymSite, owner],
  ));
  const januaryMonthEnd = await one(customer(
    "select * from public.gym_preview_payment_period($1,$2,$3,$4,null)",
    [gymSite, gymCalendarMember.id, gymOneMonthPlan.id, "2027-01-31"],
  ));
  assert.equal(dateOnly(januaryMonthEnd.expires_on), "2027-02-27",
    "a one-month membership beginning on January 31 must clamp to February month-end and use inclusive expiry");
  const leapYearMonthEnd = await one(customer(
    "select * from public.gym_preview_payment_period($1,$2,$3,$4,null)",
    [gymSite, gymCalendarMember.id, gymOneMonthPlan.id, "2028-01-31"],
  ));
  assert.equal(dateOnly(leapYearMonthEnd.expires_on), "2028-02-28",
    "leap-year January 31 membership must expire on February 28");
  const threeMonthMonthEnd = await one(customer(
    "select * from public.gym_preview_payment_period($1,$2,$3,$4,null)",
    [gymSite, gymCalendarMember.id, gymThreeMonthPlan.id, "2027-08-31"],
  ));
  assert.equal(dateOnly(threeMonthMonthEnd.expires_on), "2027-11-29",
    "three-month August 31 membership must use inclusive November month-end expiry");
  const firstCalendarPreview = await one(customer(
    "select * from public.gym_preview_payment_period($1,$2,$3,null,null)",
    [gymSite, gymCalendarMember.id, gymOneMonthPlan.id],
  ));
  await one(customer(
    "select * from public.gym_record_payment_with_period($1,$2,$3,'cash',null,'',$4,$5,$6,$7)",
    [gymSite, gymCalendarMember.id, gymOneMonthPlan.id, randomUUID(), dateOnly(firstCalendarPreview.starts_on), dateOnly(firstCalendarPreview.expires_on), firstCalendarPreview.amount_inr],
  ));
  const renewalCalendarPreview = await one(customer(
    "select * from public.gym_preview_payment_period($1,$2,$3,null,null)",
    [gymSite, gymCalendarMember.id, gymOneMonthPlan.id],
  ));
  const expectedRenewalStart = new Date(firstCalendarPreview.expires_on);
  expectedRenewalStart.setUTCDate(expectedRenewalStart.getUTCDate() + 1);
  assert.equal(dateOnly(renewalCalendarPreview.starts_on), expectedRenewalStart.toISOString().slice(0, 10),
    "a renewal must begin on the day after the latest current membership expires");
  // Simulate a lost response after recording a pending payment. The retry must
  // recover its original request key and immutable purchased plan terms.
  {
  const requestFingerprint = "a".repeat(64);
  const key = (await one(customer("select public.gym_get_payment_request_key($1,$2) as key", [gymSite, requestFingerprint]))).key;
  const pendingPreview = await one(customer(
    "select * from public.gym_preview_payment_period($1,$2,$3,null,null)",
    [gymSite, gymCalendarMember.id, gymThreeMonthPlan.id],
  ));
  const pendingArgs = [gymSite, gymCalendarMember.id, gymThreeMonthPlan.id, "cash", "pending",
    dateOnly(pendingPreview.starts_on), "", key, pendingPreview.amount_inr,
    dateOnly(pendingPreview.starts_on), dateOnly(pendingPreview.expires_on), pendingPreview.duration_months];
  const pendingSql = "select public.gym_record_payment($1,$2,$3,$4,$5,$6::date,$7,$8::uuid,$9::integer,$10::date,$11::date,$12::integer) as id";
  const pending = await one(customer(pendingSql, pendingArgs));
  assert.equal((await one(customer(pendingSql, pendingArgs))).id, pending.id);
  assert.equal((await one(customer("select public.gym_get_payment_request_key($1,$2) as key", [gymSite, requestFingerprint]))).key, key);
  await assert.rejects(asRole("authenticated", other, "select public.gym_get_payment_request_key($1,$2)", [gymSite, requestFingerprint]));
  await db.query("update public.gym_membership_plans set price_inr=999, name='Changed Plan', duration_months=6 where id=$1", [gymThreeMonthPlan.id]);
  const snapshot = await one(customer("select * from public.gym_preview_payment_period($1,$2,$3,null,$4)",
    [gymSite, gymCalendarMember.id, gymThreeMonthPlan.id, pending.id]));
  assert.equal(snapshot.amount_inr, 499);
  assert.equal(snapshot.duration_months, 3);
  const confirmSql = "select * from public.gym_confirm_payment_with_period($1,$2,null,$3,$4,$5)";
  const confirmArgs = [gymSite, pending.id, dateOnly(snapshot.starts_on), dateOnly(snapshot.expires_on), snapshot.amount_inr];
  await assert.rejects(customer(confirmSql, [...confirmArgs.slice(0,4), 999]));
  const confirmed = await one(customer(confirmSql, confirmArgs));
  const duplicate = await one(customer(confirmSql, confirmArgs));
  assert.equal(confirmed.membership_id, duplicate.membership_id);
  const history = await one(customer("select plan_name_snapshot,duration_months_snapshot from public.gym_memberships where id=$1", [confirmed.membership_id]));
  assert.deepEqual(history, { plan_name_snapshot: "Calendar Three Months", duration_months_snapshot: 3 });
  assert.equal((await one(customer("select public.gym_complete_payment_request($1,$2,$3) as done", [gymSite, requestFingerprint, key]))).done, true);
  }
  const gymEntitlement = (await db.query(
    "select plan_template_id,plan_duration_days,price_paid_inr,products_or_services_limit,courses_limit,enquiries_mode from public.site_publish_entitlements where payment_reference='pay_gymcontract123'",
  )).rows[0];
  assert.deepEqual(gymEntitlement,{
    plan_template_id:"tpl_gym_membership_manager_v1",
    plan_duration_days:90,
    price_paid_inr:499,
    products_or_services_limit:50,
    courses_limit:null,
    enquiries_mode:"in-app",
  });
  const futureTemplateSnapshot = await db.query(
    `insert into public.site_publish_entitlements(
      site_id,owner_id,source,payment_reference,starts_at,expires_at,
      plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb,
      traffic_gb_per_30_days,products_or_services_limit,enquiries_per_30_days,enquiries_mode,support_tier
    ) values($1,$2,'payment','pay_future_template_contract',now(),now()+interval '30 days',
      'tpl_future_template_v1',30,100,100,5,10,20,'limited','standard')
    returning plan_template_id`,
    [gymSite,owner],
  );
  assert.equal(futureTemplateSnapshot.rows[0].plan_template_id,"tpl_future_template_v1",
    "a newly registered template must not require a template-ID-specific entitlement CHECK branch");
  const entitlementConstraint = (await db.query(
    "select pg_get_constraintdef(oid) as definition from pg_constraint where conrelid='public.site_publish_entitlements'::regclass and conname='site_publish_entitlements_commercial_snapshot_check'",
  )).rows[0].definition;
  assert.ok(!entitlementConstraint.includes("tpl_gym_membership_manager_v1") &&
    !entitlementConstraint.includes("tpl_future_template_v1"),
    "entitlement snapshot shape must be template-agnostic");
  for (const plan of launchPrices.rows) {
    const matrixSite = plan.template_id === "tpl_biostudio_v1" ? site : skillSite;
    const matrixOrder = await one(customer(
      "select * from public.create_billing_order($1,$2,$3)",
      [matrixSite,plan.duration_days,randomUUID()],
    ));
    assert.equal(matrixOrder.base_price_inr,plan.price_inr,plan.template_id+" "+plan.duration_days+"-day base price");
    assert.equal(matrixOrder.amount_due_inr,plan.price_inr,plan.template_id+" "+plan.duration_days+"-day payable price");
    assert.equal(matrixOrder.discount_percent,0,"no automatic first-purchase discount is applied");
    await service("select public.fail_billing_order($1,'PRICE_MATRIX_TEST')",[matrixOrder.order_id]);
  }
  await assert.rejects(asRole("authenticated", other, "select * from public.create_billing_order($1,30,$2)", [site, randomUUID()]), {code:"P0002"});
  const key = randomUUID();
  const order = await create(30, key);
  assert.equal(order.amount_due_inr, 199, "first-purchase discounts are disabled");
  assert.equal((await create(30, key)).order_id, order.order_id);
  assert.equal((await create(30)).order_id, order.order_id);
  await assert.rejects(create(90), {code:"P0001"});
  await assert.rejects(customer("select public.claim_billing_order_checkout($1)", [order.order_id]), {code:"42501"});
  const claim = () => one(service("select public.claim_billing_order_checkout($1) as claimed", [order.order_id]));
  assert.equal((await claim()).claimed, true);
  assert.equal((await claim()).claimed, false);
  await service("select public.attach_razorpay_order($1,'order_synthetic123')", [order.order_id]);
  assert.equal((await one(service("select public.fail_billing_order($1,'LATE_RETRY') as failed", [order.order_id]))).failed, false);
  await db.query("update public.billing_orders set expires_at=now()-interval '1 second' where id=$1", [order.order_id]);
  assert.equal((await create(30)).order_id, order.order_id, "provider-attached orders survive local expiry");
  const capture = (amount=19900) => one(service("select * from public.complete_billing_order('order_synthetic123','pay_synthetic123',$1,'INR')", [amount]));
  await assert.rejects(capture(9899), {code:"22023"});
  assert.equal((await capture()).paid_amount_inr, 199);
  assert.equal((await capture()).order_id, order.order_id);
  assert.equal((await db.query("select count(*)::int as n from public.site_publish_entitlements where payment_reference='pay_synthetic123'")).rows[0].n, 1);
  const firstPublication = (await db.query(
    "select s.published_version, count(p.publication_version)::int as publication_count from public.sites s left join public.site_publications p on p.site_id=s.id where s.id=$1 group by s.published_version",
    [site],
  )).rows[0];
  assert.equal(firstPublication.published_version, 1, "captured payment and first public publication commit together");
  assert.equal(firstPublication.publication_count, 1, "one captured payment creates exactly one immutable publication");
  const firstSource = (await db.query(
    "select entitlement_source from public.site_template_first_publications where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [owner],
  )).rows[0]?.entitlement_source;
  assert.equal(firstSource, "payment", "verified paid-first publication must record its source without creating a trial");
  assert.equal((await db.query(
    "select count(*)::int as n from public.site_template_trial_redemptions where owner_id=$1::uuid and template_id='tpl_biostudio_v1'",
    [owner],
  )).rows[0].n, 0, "paid-first publication must not silently consume the trial");
  assert.equal((await db.query(
    "select count(*)::int as n from pg_trigger where tgrelid='public.billing_orders'::regclass and tgname='billing_orders_publish_paid_site' and not tgisinternal",
  )).rows[0].n, 1, "billing capture must invoke publication inside the database transaction");
  const publicationRetry = await one(customer(
    "select * from public.publish_site_snapshot($1,0,0)",
    [site],
  ));
  assert.equal(publicationRetry.publication_version,1,
    "retrying a committed first publication with the old version token must return the existing snapshot");
  assert.equal((await db.query(
    "select count(*)::int as n from public.site_publications where site_id=$1",
    [site],
  )).rows[0].n,1,"same-revision publication retries must not append duplicate immutable snapshots");
  // A repeated webhook or status check must not publish a newer private edit.
  await customer(
    "select * from public.save_site_draft($1,0,(select jsonb_set(draft_content,'{site,title}',to_jsonb('Private edit'::text)) from public.sites where id=$1),2)",
    [site],
  );
  assert.equal((await one(db.query("select revision from public.sites where id=$1", [site]))).revision, 1);
  const replayPublication = await one(service("select * from public.publish_paid_site_snapshot($1)", [site]));
  assert.equal(replayPublication.disposition, "already_published", "verification must not publish a later private draft");
  assert.equal(replayPublication.publication_version, 1);
  assert.equal(replayPublication.source_draft_revision, 0);
  assert.equal((await one(db.query("select count(*)::int as n from public.site_publications where site_id=$1", [site]))).n, 1);
  // A failed attempt is retried on the same provider order; a second
  // unexpected capture is still recorded as a duplicate without extra access.
  const late = await create(90);
  await service("select public.claim_billing_order_checkout($1)", [late.order_id]);
  await service("select public.attach_razorpay_order($1,'order_latecapture1')", [late.order_id]);
  await db.query("update public.billing_orders set expires_at=now()-interval '1 second' where id=$1", [late.order_id]);
  const retryExpiry = await one(service(
    "select public.extend_billing_checkout_expiry($1,'order_latecapture1','attempted',1,true) as expires_at",
    [late.order_id],
  ));
  assert.ok(Date.parse(retryExpiry.expires_at)>Date.now());
  await assert.rejects(service(
    "select public.replace_failed_razorpay_billing_order($1,'order_latecapture1','attempted',1,true)",
    [late.order_id],
  ), {code:"42501"});
  const lateAmount = late.amount_due_inr * 100;
  const delayed = await one(service("select * from public.complete_billing_order('order_latecapture1','pay_latecapture1',$1,'INR')", [lateAmount]));
  assert.equal(delayed.disposition, "fulfilled");
  assert.equal((await one(db.query("select published_version from public.sites where id=$1", [site]))).published_version, 2,
    "a new purchase must still publish the saved revision atomically");
  assert.equal((await db.query("select razorpay_order_id from public.billing_orders where id=$1", [late.order_id])).rows[0].razorpay_order_id, "order_latecapture1");
  const duplicate = await one(service("select * from public.complete_billing_order('order_latecapture1','pay_latecapture2',$1,'INR')", [lateAmount]));
  assert.equal(duplicate.disposition, "duplicate_capture");
  const replay = await one(service("select * from public.complete_billing_order('order_latecapture1','pay_latecapture1',$1,'INR')", [lateAmount]));
  assert.equal(replay.disposition, "fulfilled");
  assert.equal((await db.query("select count(*)::int as n from public.site_publish_entitlements where payment_reference in ('pay_latecapture1','pay_latecapture2')")).rows[0].n, 1);
  assert.equal((await db.query("select count(*)::int as n from public.billing_payment_captures where billing_order_id=$1", [late.order_id])).rows[0].n, 2);

  await assert.rejects(customer("select * from public.request_billing_refund($1,$2,$3)", [order.order_id,"A valid customer refund reason","123"]), {code:"22023"});
  const refund = await one(customer("select * from public.request_billing_refund($1,$2,$3)", [order.order_id,"A valid customer refund reason","+91 9876543210"]));
  assert.equal(refund.status,"pending");
  const stored = (await db.query("select mobile_number,refund_window_eligible from public.billing_refund_requests where id=$1",[refund.refund_request_id])).rows[0];
  assert.deepEqual(stored,{mobile_number:"+919876543210",refund_window_eligible:true});
  await assert.rejects(customer("select public.review_billing_refund($1,'approved','Approved',$2)",[refund.refund_request_id,other]), {code:"42501"});
  await service("select public.review_billing_refund($1,'approved','Approved synthetic refund',$2)",[refund.refund_request_id,other]);
  await service("select public.complete_billing_refund($1,'rfnd_synthetic123',19900,$2)",[refund.refund_request_id,other]);
  await service("select public.complete_billing_refund($1,'rfnd_synthetic123',19900,$2)",[refund.refund_request_id,other]);
  assert.equal((await db.query("select count(*)::int as n from public.owner_audit_logs where target_id=$1",[refund.refund_request_id])).rows[0].n,2);
  assert.equal((await db.query("select status from public.billing_orders where id=$1",[order.order_id])).rows[0].status,"refunded");
  // A retry after a lost response must recover the same completed request,
  // even though the order is now refunded and the original request window passed.
  const recoveredRefund = await one(customer(
    "select * from public.request_billing_refund($1,$2,$3)",
    [order.order_id,"A different retry reason is ignored","+91 9876543210"],
  ));
  assert.deepEqual(recoveredRefund,{
    refund_request_id:refund.refund_request_id,
    status:"completed",
    amount_inr:refund.amount_inr,
  });
  assert.equal((await db.query("select count(*)::int as n from public.billing_refund_requests where billing_order_id=$1",[order.order_id])).rows[0].n,1,
    "refund retries must never create a second request for the same purchase");
  const lateCaptureAfterRefund = await one(service(
    "select * from public.complete_billing_order('order_synthetic123','pay_synthetic124',19900,'INR')",
  ));
  assert.equal(lateCaptureAfterRefund.disposition,"refund_review_required");
  assert.equal((await db.query(
    "select count(*)::int as n from public.site_publish_entitlements where payment_reference='pay_synthetic124'",
  )).rows[0].n,0,"a late capture after refund must never restore publishing entitlement");
  assert.equal((await db.query(
    "select disposition from public.billing_payment_captures where payment_id='pay_synthetic124'",
  )).rows[0].disposition,"refund_review_required");
  const renewal = await create(30);
  assert.equal(renewal.amount_due_inr,199,"catalogue price remains unchanged after refund");
  await service("select public.claim_billing_order_checkout($1)",[renewal.order_id]);
  await service("select public.attach_razorpay_order($1,'order_synthetic456')",[renewal.order_id]);
  await db.query("update public.billing_orders set expires_at=now()-interval '1 second' where id=$1",[renewal.order_id]);
  const renewedExpiry = await one(service(
    "select public.extend_billing_checkout_expiry($1,'order_synthetic456','created',0,true) as expires_at",
    [renewal.order_id],
  ));
  assert.ok(Date.parse(renewedExpiry.expires_at)>Date.now());
  assert.equal((await create(30)).order_id,renewal.order_id,"a provider-attached checkout is extended, not detached");
  await assert.rejects(service("select public.expire_unpaid_billing_order($1,'expired',true)",[renewal.order_id]), {code:"42501"});
  await service("select * from public.complete_billing_order('order_synthetic456','pay_synthetic456',19900,'INR')");
  await db.query("update public.billing_orders set paid_at=now()-interval '4 days' where id=$1",[renewal.order_id]);
  const lateRefundRequest=await one(customer(
    "select * from public.request_billing_refund($1,$2,$3)",
    [renewal.order_id,"Requesting an exceptional refund after the standard window","+919876543210"],
  ));
  assert.equal(lateRefundRequest.status,"pending");
  assert.equal((await db.query("select refund_window_eligible from public.billing_refund_requests where id=$1",[lateRefundRequest.refund_request_id])).rows[0].refund_window_eligible,false);
  await assert.rejects(service(
    "select public.review_billing_refund($1,'approved','',$2)",
    [lateRefundRequest.refund_request_id,other],
  ),{code:"22023"});
  await service(
    "select public.review_billing_refund($1,'approved','Exceptional approval: reviewed evidence and authorised by owner.',$2)",
    [lateRefundRequest.refund_request_id,other],
  );
  assert.equal((await db.query("select status,review_note from public.billing_refund_requests where id=$1",[lateRefundRequest.refund_request_id])).rows[0].status,"approved");

  // A full refund webhook can arrive before the capture webhook attaches the payment ID.
  const earlyRefundOrder=await create(90);
  await service("select public.claim_billing_order_checkout($1)",[earlyRefundOrder.order_id]);
  await service("select public.attach_razorpay_order($1,'order_earlyrefund123')",[earlyRefundOrder.order_id]);
  const earlyRefundAmount=earlyRefundOrder.amount_due_inr*100;
  const earlyRefund=await one(service(
    "select public.record_provider_refund_event($1,$2,$3,$4,'INR',false) as disposition",
    ["rfnd_earlyrefund123","pay_earlyrefund123","order_earlyrefund123",earlyRefundAmount],
  ));
  assert.equal(earlyRefund.disposition,"manual_review_required");
  const earlyRefundState=(await db.query(
    "select status,razorpay_payment_id from public.billing_orders where id=$1",
    [earlyRefundOrder.order_id],
  )).rows[0];
  assert.deepEqual(earlyRefundState,{status:"refunded",razorpay_payment_id:"pay_earlyrefund123"});
  const lateCaptureAfterEarlyRefund=await one(service(
    "select * from public.complete_billing_order('order_earlyrefund123','pay_earlyrefund123',$1,'INR')",
    [earlyRefundAmount],
  ));
  assert.equal(lateCaptureAfterEarlyRefund.disposition,"refund_review_required");
  assert.equal((await db.query(
    "select count(*)::int as n from public.site_publish_entitlements where payment_reference='pay_earlyrefund123'",
  )).rows[0].n,0);
  assert.equal((await db.query(
    "select disposition from public.billing_payment_captures where payment_id='pay_earlyrefund123'",
  )).rows[0].disposition,"refund_review_required");
  // An attached provider checkout keeps its offer reservation while safely retried.
  const offer = await one(service(
    "select public.grant_customer_plan_offer($1,NULL,'tpl_biostudio_v1',10,pg_catalog.now(),pg_catalog.now()+interval '1 day',1) as id",
    [owner],
  ));
  const reservedOfferOrder = await create(30);
  assert.equal(reservedOfferOrder.amount_due_inr,180);
  await service("select public.claim_billing_order_checkout($1)",[reservedOfferOrder.order_id]);
  await service("select public.attach_razorpay_order($1,'order_offerlate123')",[reservedOfferOrder.order_id]);
  await db.query("update public.billing_orders set expires_at=now()-interval '1 second' where id=$1",[reservedOfferOrder.order_id]);
  await service("select public.extend_billing_checkout_expiry($1,'order_offerlate123','created',0,true)",[reservedOfferOrder.order_id]);
  assert.equal((await db.query("select offer_reserved from public.billing_orders where id=$1",[reservedOfferOrder.order_id])).rows[0].offer_reserved,true);
  assert.deepEqual((await db.query(
    "select redeemed_count,reserved_count from public.customer_plan_offers where id=$1",[offer.id],
  )).rows[0],{redeemed_count:0,reserved_count:1});

  // Reuse a second distinct-template website on the same account; the
  // per-template site identity rule intentionally forbids another BioStudio.
  const secondSite = skillSite;
  const secondOfferOrder = await one(customer(
    "select * from public.create_billing_order($1,30,$2)",
    [secondSite,randomUUID()],
  ));
  assert.equal(secondOfferOrder.amount_due_inr,349,"a reserved personal offer cannot be promised twice");
  assert.equal((await db.query("select offer_reserved from public.billing_orders where id=$1",[secondOfferOrder.order_id])).rows[0].offer_reserved,false);

  const delayedOfferCapture = await one(service(
    "select * from public.complete_billing_order('order_offerlate123','pay_offerlate123',18000,'INR')",
  ));
  assert.equal(delayedOfferCapture.disposition,"fulfilled");
  const offerCountsAfterLateCapture = (await db.query(
    "select redeemed_count,reserved_count from public.customer_plan_offers where id=$1",
    [offer.id],
  )).rows[0];
  assert.deepEqual(offerCountsAfterLateCapture,{redeemed_count:1,reserved_count:0});
  await service("select public.fail_billing_order($1,'TEST_RELEASE')",[secondOfferOrder.order_id]);
  const offerCountsAfterSecondRelease = (await db.query(
    "select redeemed_count,reserved_count from public.customer_plan_offers where id=$1",
    [offer.id],
  )).rows[0];
  assert.deepEqual(offerCountsAfterSecondRelease,{redeemed_count:1,reserved_count:0});

  console.log("PASS full-migration launch pricing, tenant isolation, checkout lease, same-order retries, duplicate captures, refund-before-capture, entitlement protection, offer reservations and exceptional late requests and refund recovery");
} finally { await db.close(); }
