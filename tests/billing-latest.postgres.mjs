// All committed migrations in a disposable PGlite database. Provider IDs below are synthetic.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup, owner, other } from "./rentals/database.mjs";
const db = await setup();
async function asRole(role, subject, query, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [subject ?? ""]);
  await db.exec("set role " + role);
  try { return await db.query(query, args); }
  finally { await db.exec("reset role"); }
}
const customer = (query, args) => asRole("authenticated", owner, query, args);
const service = (query, args) => asRole("service_role", null, query, args);
const one = async (result) => (await result).rows[0];
try {
  const site = (await one(customer("select id from public.create_site_draft_idempotent('Test studio','test-studio','tpl_biostudio_v1','1.1.0',2,$1)", [randomUUID()]))).id;
  const create = (days, key = randomUUID()) => one(customer("select * from public.create_billing_order($1,$2,$3)", [site, days, key]));
  const skillSite = (await one(customer(
    "select id from public.create_site_draft_idempotent('Test school','test-school','tpl_skillbridge_education_v1','1.1.0',2,$1)",
    [randomUUID()],
  ))).id;
  const launchPrices = await db.query(
    "select template_id,duration_days,price_inr from public.commercial_plan_catalog where is_active and template_id in ('tpl_biostudio_v1','tpl_skillbridge_education_v1') order by template_id,duration_days",
  );
  assert.equal(launchPrices.rows.length,10,"both launch templates must expose all five publishing durations");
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
  // A rotated provider order remains linked and can fulfil a delayed capture.
  const late = await create(90);
  await service("select public.claim_billing_order_checkout($1)", [late.order_id]);
  await service("select public.attach_razorpay_order($1,'order_latecapture1')", [late.order_id]);
  await db.query("update public.billing_orders set expires_at=now()-interval '1 second' where id=$1", [late.order_id]);
  await service("select public.replace_failed_razorpay_billing_order($1,'order_latecapture1','attempted',1,true)", [late.order_id]);
  await service("select public.claim_billing_order_checkout($1)", [late.order_id]);
  await service("select public.attach_razorpay_order($1,'order_latecapture2')", [late.order_id]);
  const lateAmount = late.amount_due_inr * 100;
  const delayed = await one(service("select * from public.complete_billing_order('order_latecapture1','pay_latecapture1',$1,'INR')", [lateAmount]));
  assert.equal(delayed.disposition, "fulfilled");
  assert.equal((await db.query("select razorpay_order_id from public.billing_orders where id=$1", [late.order_id])).rows[0].razorpay_order_id, "order_latecapture1");
  const duplicate = await one(service("select * from public.complete_billing_order('order_latecapture2','pay_latecapture2',$1,'INR')", [lateAmount]));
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
  await assert.rejects(service("select public.expire_unpaid_billing_order($1,'expired',false)",[renewal.order_id]), {code:"22023"});
  assert.equal((await one(service("select public.expire_unpaid_billing_order($1,'expired',true) as released",[renewal.order_id]))).released,true);
  const next = await create(30);
  assert.notEqual(next.order_id,renewal.order_id);
  await service("select public.claim_billing_order_checkout($1)",[next.order_id]);
  await service("select public.attach_razorpay_order($1,'order_synthetic789')",[next.order_id]);
  await service("select * from public.complete_billing_order('order_synthetic789','pay_synthetic789',19900,'INR')");
  await db.query("update public.billing_orders set paid_at=now()-interval '4 days' where id=$1",[next.order_id]);
  await assert.rejects(customer("select * from public.request_billing_refund($1,$2,$3)",[next.order_id,"A valid customer refund reason","+919876543210"]), {code:"P0001"});
  // A delayed capture after offer release must not decrement another order's reservation.
  const offer = await one(service(
    "select public.grant_customer_plan_offer($1,NULL,'tpl_biostudio_v1',10,pg_catalog.now(),pg_catalog.now()+interval '1 day',1) as id",
    [owner],
  ));
  const releasedOfferOrder = await create(30);
  assert.equal(releasedOfferOrder.amount_due_inr,180);
  await service("select public.claim_billing_order_checkout($1)",[releasedOfferOrder.order_id]);
  await service("select public.attach_razorpay_order($1,'order_offerlate123')",[releasedOfferOrder.order_id]);
  await service("select public.expire_unpaid_billing_order($1,'expired',true)",[releasedOfferOrder.order_id]);
  const secondSite = (await one(customer(
    "select id from public.create_site_draft_idempotent('Test studio two','test-studio-two','tpl_biostudio_v1','1.1.0',2,$1)",
    [randomUUID()],
  ))).id;
  const secondOfferOrder = await one(customer(
    "select * from public.create_billing_order($1,30,$2)",
    [secondSite,randomUUID()],
  ));
  assert.equal(secondOfferOrder.amount_due_inr,180);
  assert.equal((await db.query("select offer_reserved from public.billing_orders where id=$1",[secondOfferOrder.order_id])).rows[0].offer_reserved,true);
  const delayedOfferCapture = await one(service(
    "select * from public.complete_billing_order('order_offerlate123','pay_offerlate123',18000,'INR')",
  ));
  assert.equal(delayedOfferCapture.disposition,"fulfilled");
  const offerCountsAfterLateCapture = (await db.query(
    "select redeemed_count,reserved_count from public.customer_plan_offers where id=$1",
    [offer.id],
  )).rows[0];
  assert.deepEqual(offerCountsAfterLateCapture,{redeemed_count:1,reserved_count:1});
  await service("select public.fail_billing_order($1,'TEST_RELEASE')",[secondOfferOrder.order_id]);
  const offerCountsAfterSecondRelease = (await db.query(
    "select redeemed_count,reserved_count from public.customer_plan_offers where id=$1",
    [offer.id],
  )).rows[0];
  assert.deepEqual(offerCountsAfterSecondRelease,{redeemed_count:1,reserved_count:0});

  console.log("PASS full-migration launch pricing, tenant isolation, checkout lease, delayed capture, replay, audited refund, expiry reconciliation and 3-day refund cutoff");
} finally { await db.close(); }
