import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { retireLegacyCreation, setup, owner as buyer, other as partner } from "./rentals/database.mjs";
// Exercise sites created before legacy templates left the gallery.
const db = await setup(undefined, { beforeRetirement: true });
const admin = randomUUID();
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const action = async (actor, op, id = null, value = "") =>
  (await one("select public.affiliate_action($1,$2,$3,$4) result",[actor,op,id,value])).result;
const read = async (actor = partner, owner = false) =>
  (await one("select public.affiliate_read($1,$2,0) result",[actor,owner])).result;
try {
  await db.query("insert into auth.users(id) values($1)",[admin]);
  for (const role of ["anon","authenticated"]) {
    for (const signature of ["affiliate_action(uuid,text,uuid,text)","affiliate_read(uuid,boolean,int)"]) {
      assert.equal((await one("select has_function_privilege($1,$2,'execute') ok",[role,"public."+signature])).ok,false);
    }
  }
  await db.exec("set role service_role");
  assert.equal(await action(partner,"join"),"joined");
  const {code} = await read();
  assert.match(code,/^[0-9a-f]{16}$/);
  await action(partner,"join");
  assert.equal((await read()).code,code);
  assert.equal(await action(partner,"accept",null,code),"self");
  assert.equal(await action(buyer,"accept",null,"garbage"),"invalid");
  assert.equal(await action(buyer,"accept",null,code),"accepted");
  await action(admin,"join");
  assert.equal(await action(buyer,"accept",null,(await read(admin)).code),"existing");
  assert.equal((await read(admin)).count,0);
  const ref=(await read()).rows[0].id;
  assert.equal(await action(partner,"request",ref,"partner@upi"),"stale");
  await db.exec("reset role;set request.jwt.claim.sub='"+buyer+"';set role authenticated");
  const site=(await one("select id from public.create_site_draft_idempotent('Test gym','test-gym','tpl_gym_membership_manager_v1','1.0.2',2,$1)",[randomUUID()])).id;
  await retireLegacyCreation(db);
  async function capture(mode, suffix="001") {
    await db.exec("set role authenticated");
    const order=await one("select * from public.create_billing_order($1,90,$2)",[site,randomUUID()]);
    await db.exec("set role service_role");
    const provider="order_"+mode+"affiliate"+suffix;
    const pay="pay_"+mode+"affiliate"+suffix;
    await one("select public.claim_billing_order_checkout($1)",[order.order_id]);
    await one("select public.attach_razorpay_order($1,$2)",[order.order_id,provider]);
    await db.query("update public.billing_payment_attempts set provider_mode=$1 where razorpay_order_id=$2",[mode,provider]);
    const fulfil=()=>one("select * from public.complete_billing_order($1,$2,49900,'INR')",[provider,pay]);
    assert.equal((await fulfil()).disposition,"fulfilled");
    await fulfil();
    return order.order_id;
  }
  const id=await capture("live");
  assert.equal((await read()).pending,24950);
  assert.equal((await read()).sales,1);
  assert.equal(await action(partner,"request",ref,"partner@upi"),"stale");
  await db.exec("update public.billing_payment_attempts set provider_mode='test'");
  assert.equal((await read()).pending,0);
  await db.exec("update public.billing_payment_attempts set provider_mode='unknown'");
  assert.equal((await read()).sales,0);
  await db.exec("update public.billing_payment_attempts set provider_mode='live';reset role;update private.affiliate_referrals set accepted_at=now()-interval '31 days'");
  assert.equal((await read()).rows[0].status,"expired");
  await db.exec("update private.affiliate_referrals set accepted_at=now()-interval '9 days';update public.billing_payment_captures set created_at=now()-interval '8 days';set role service_role");
  await capture("live","002");
  assert.equal((await read()).sales,1,"renewal earns no second commission");
  assert.equal((await read()).ready,24950);
  await db.query("insert into public.billing_refund_requests(billing_order_id,owner_id,amount_inr,reason,mobile_number) values($1,$2,499,'Customer refund request','9876543210')",[id,buyer]);
  assert.equal((await read()).ready,0);
  assert.equal(await action(partner,"request",ref,"partner@upi"),"stale");
  await db.exec("update public.billing_refund_requests set status='rejected'");
  assert.equal(await action(buyer,"request",ref,"buyer@upi"),"stale");
  assert.equal(await action(partner,"request",ref,"bad"),"upi");
  assert.equal(await action(partner,"request",ref,"partner@upi"),"saved");
  assert.equal(await action(partner,"request",ref,"other@upi"),"stale");
  assert.equal((await read()).rows[0].upi,null);
  const first=(await read(admin,true)).rows[0];
  assert.equal(first.upi,"partner@upi");
  assert.equal(await action(admin,"return",first.id,"Check your UPI ID"),"saved");
  assert.equal(await action(partner,"request",ref,"new@upi"),"saved");
  const second=(await read(admin,true)).rows[0];
  assert.equal(await action(admin,"reserve",first.id),"invalid");
  assert.equal(await action(admin,"reserve",second.id),"saved");
  assert.equal(await action(buyer,"reserve",second.id),"stale");
  assert.equal(await action(buyer,"paid",second.id,"123456789012"),"stale");
  assert.equal(await action(admin,"paid",second.id,"invalid"),"reference");
  assert.equal(await action(admin,"paid",second.id,"123456789012"),"saved");
  assert.equal(await action(admin,"paid",second.id,"123456789012"),"stale");
  assert.equal((await read()).paid,24950);
  await db.query("update public.billing_orders set status='refunded' where id=$1",[id]);
  assert.equal((await read()).pending,0,"a later paid renewal cannot replace a refund");
  assert.equal((await read(admin,true)).rows[0].status,"review");
  assert.equal((await read()).ready,0);
  console.log("PASS affiliate permissions, attribution, capture, replay, modes, expiry, refunds, UPI and reviewer locks");

  // A new customer accepts an invitation before checkout, starts a trial,
  // makes a Test purchase, then buys two different templates in Live mode.
  // Only their first verified Live purchase across the account earns commission.
  const secondBuyer = randomUUID();
  await db.exec("reset role");
  await db.query("insert into auth.users(id) values($1)", [secondBuyer]);
  await db.exec("set role service_role");
  assert.equal(await action(secondBuyer, "accept", null, (await read(admin)).code), "accepted");
  const authBuyer = async () => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [secondBuyer]);
    await db.exec("set role authenticated");
  };
  const create = async (slug, template, version) => {
    await authBuyer();
    return (await one("select id from public.create_site_draft_idempotent($1,$2,$3,$4,2,$5)", [
      slug, slug + "-" + randomUUID(), template, version, randomUUID(),
    ])).id;
  };
  const classlink = await create("classlink", "tpl_skillbridge_education_v1", "1.1.1");
  assert.equal(Number((await one("select * from public.publish_site_snapshot($1,0,null)", [classlink])).publication_version), 1);
  await db.exec("set role service_role");
  assert.equal((await read(admin)).sales, 0, "free trial must not earn commission");
  const invitation = await create("digital-invitation", "tpl_digital_invitation_v1", "1.0.0");
  const birthday = await create("birthday-surprise", "tpl_birthday_surprise_v1", "1.1.0");
  const catalogue = await create("product-catalogue", "tpl_product_catalogue_v1", "1.0.0");
  async function captureTemplate(siteId, days, price, mode) {
    await authBuyer();
    const order = await one("select * from public.create_billing_order($1,$2,$3)", [siteId, days, randomUUID()]);
    assert.equal(order.amount_due_inr, price);
    await db.exec("set role service_role");
    const suffix = randomUUID().replaceAll("-", "");
    const provider = "order_" + suffix;
    const payment = "pay_" + suffix;
    await one("select public.claim_billing_order_checkout($1)", [order.order_id]);
    await one("select public.attach_razorpay_order($1,$2)", [order.order_id, provider]);
    await db.query("update public.billing_payment_attempts set provider_mode=$1 where razorpay_order_id=$2", [mode, provider]);
    const fulfil = () => one("select * from public.complete_billing_order($1,$2,$3,'INR')", [provider, payment, price * 100]);
    assert.equal((await fulfil()).disposition, "fulfilled");
    await fulfil();
    return order.order_id;
  }
  await captureTemplate(invitation, 3, 79, "test");
  assert.equal((await read(admin)).sales, 0, "Test purchase must not earn commission");
  assert.equal((await read(admin)).pending, 0);
  const firstLive = await captureTemplate(birthday, 3, 29, "live");
  assert.equal((await read(admin)).sales, 1);
  assert.equal((await read(admin)).pending, 1450, "50% of the first Live payment, measured in paise");
  await captureTemplate(catalogue, 30, 299, "live");
  assert.equal((await read(admin)).sales, 1, "buying a different template cannot earn a second commission");
  assert.equal((await read(admin)).pending, 1450, "later purchases must not change the first commission");
  await db.query("update public.billing_orders set status='refunded' where id=$1", [firstLive]);
  assert.equal((await read(admin)).sales, 0);
  assert.equal((await read(admin)).pending, 0, "refund does not make a later template purchase commissionable");
  console.log("PASS account-wide first Live purchase across templates, free trial, Test capture and refund");
} finally { await db.close(); }
