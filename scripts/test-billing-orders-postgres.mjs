// Disposable PGlite coverage for billing orders, personalized discounts and payment fulfilment.
import assert from "node:assert/strict";
import { retireLegacyCreation, setup, owner, other } from "../tests/rentals/database.mjs";
const db=await setup(undefined, { beforeRetirement: true });
const requestOne="20000000-0000-4000-8000-000000000001";
const requestTwo="20000000-0000-4000-8000-000000000002";
async function asRole(role,userId,sql,params=[]){
 if(userId)await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)",[userId]);
 await db.exec("SET ROLE "+role);try{return await db.query(sql,params);}finally{await db.exec("RESET ROLE");}
}
try{
 const site=(await asRole("authenticated",owner,
  "SELECT id FROM public.create_site_draft_idempotent('Billing Test','billing-test','tpl_biostudio_v1','1.1.1',2,gen_random_uuid())")).rows[0].id;
 await retireLegacyCreation(db);
 const offer=await asRole("service_role",null,
  "SELECT public.grant_customer_plan_offer($1::uuid,NULL,'tpl_skillbridge_education_v1',90,now(),now()+interval '1 hour',1) AS id",[owner]);
 const offerId=offer.rows[0].id;

 const first=await asRole("authenticated",owner,
  "SELECT * FROM public.create_billing_order($1::uuid,30,$2::uuid)",[site,requestOne]);
 assert.equal(first.rows[0].base_price_inr,199);
 assert.equal(first.rows[0].discount_percent,0,"launch checkout must not apply a personal offer for another template");
 assert.equal(first.rows[0].amount_due_inr,199,"checkout must snapshot the active catalogue price");
 assert.equal((await db.query("SELECT offer_id FROM public.billing_orders WHERE id=$1::uuid",[first.rows[0].order_id])).rows[0].offer_id,null,"ineligible offers must not attach to the checkout");
 const duplicate=await asRole("authenticated",owner,
  "SELECT * FROM public.create_billing_order($1::uuid,30,$2::uuid)",[site,requestOne]);
 assert.equal(first.rows[0].order_id,duplicate.rows[0].order_id,"same request key must be idempotent");
 const pending=await asRole("authenticated",owner,
  "SELECT * FROM public.create_billing_order($1::uuid,30,$2::uuid)",[site,requestTwo]);
 assert.equal(first.rows[0].order_id,pending.rows[0].order_id,"one pending checkout per website must be reused");
 const reserved=await db.query("SELECT reserved_count,redeemed_count FROM public.customer_plan_offers WHERE id=$1::uuid",[offerId]);
 assert.equal(reserved.rows[0].reserved_count,0,"launch checkout must not reserve an unused personalized offer");

 let differentDuration;
 try{await asRole("authenticated",owner,"SELECT * FROM public.create_billing_order($1::uuid,90,$2::uuid)",[site,"20000000-0000-4000-8000-000000000003"]);}catch(e){differentDuration=e;}
 assert.ok(differentDuration?.code==="P0001","a second pending duration must not create another charge");

 let directAttach;
 try{await asRole("authenticated",owner,"SELECT public.attach_razorpay_order($1::uuid,$2)",[first.rows[0].order_id,"order_1234567890abcdef"]);}catch(e){directAttach=e;}
 assert.ok(directAttach,"customers must not attach arbitrary Razorpay order IDs");

 await asRole("service_role",null,"SELECT public.claim_billing_order_checkout($1::uuid)",[first.rows[0].order_id]);
 await asRole("service_role",null,"SELECT public.attach_razorpay_order($1::uuid,$2)",[first.rows[0].order_id,"order_1234567890abcdef"]);
 let mismatch;
 try{await asRole("service_role",null,"SELECT * FROM public.complete_billing_order($1,$2,$3,'INR')",
  ["order_1234567890abcdef","pay_1234567890abcdef",19999]);}catch(e){mismatch=e;}
 assert.ok(mismatch?.code==="22023","captured amount must match the server-created order");

 // Catalogue edits after checkout must not change the purchased snapshot.
 await db.query("UPDATE public.commercial_plan_catalog SET price_inr=999,storage_mb=999 WHERE template_id='tpl_biostudio_v1' AND duration_days=30");
 const completed=await asRole("service_role",null,
  "SELECT * FROM public.complete_billing_order($1,$2,$3,'INR')",
  ["order_1234567890abcdef","pay_1234567890abcdef",19900]);
 assert.equal(completed.rows[0].paid_amount_inr,199);
 const entitlement=await db.query(
  "SELECT source,price_paid_inr,storage_limit_mb,plan_duration_days FROM public.site_publish_entitlements WHERE payment_reference='pay_1234567890abcdef'");
 assert.equal(entitlement.rows.length,1);
 assert.equal(entitlement.rows[0].source,"payment");
 assert.equal(entitlement.rows[0].price_paid_inr,199);
 assert.equal(entitlement.rows[0].storage_limit_mb,100,"purchased storage snapshot must survive catalogue edits");
 assert.equal(entitlement.rows[0].plan_duration_days,30);

 const replay=await asRole("service_role",null,
  "SELECT * FROM public.complete_billing_order($1,$2,$3,'INR')",
  ["order_1234567890abcdef","pay_1234567890abcdef",19900]);
 assert.equal(replay.rows[0].order_id,completed.rows[0].order_id,"duplicate webhook fulfilment must be idempotent");
 const offerState=await db.query("SELECT reserved_count,redeemed_count FROM public.customer_plan_offers WHERE id=$1::uuid",[offerId]);
 assert.equal(offerState.rows[0].reserved_count,0);
 assert.equal(offerState.rows[0].redeemed_count,0,"unused personalized offer must remain unredeemed");

 const refund=await asRole("authenticated",owner,
  "SELECT * FROM public.request_billing_refund($1::uuid,$2,$3)",
  [completed.rows[0].order_id,"The website did not meet the agreed publishing requirements.","+919876543210"]);
 assert.equal(refund.rows[0].status,"pending");
 await asRole("service_role",null,
  "SELECT public.review_billing_refund($1::uuid,'approved',$2,$3)",
  [refund.rows[0].refund_request_id,"Approved for manual Test Mode refund processing.",other]);
 await asRole("service_role",null,
  "SELECT public.complete_billing_refund($1::uuid,$2,$3,$4)",
  [refund.rows[0].refund_request_id,"rfnd_1234567890abcdef",19900,other]);
 const refunded=await db.query(
  "SELECT status FROM public.billing_orders WHERE id=$1::uuid",[completed.rows[0].order_id]);
 assert.equal(refunded.rows[0].status,"refunded");
 const expired=await db.query(
  "SELECT expires_at<=now() AS expired FROM public.site_publish_entitlements WHERE payment_reference='pay_1234567890abcdef'");
 assert.equal(expired.rows[0].expired,true,"completed full refund must end the refunded publishing entitlement");
 await asRole("service_role",null,
  "SELECT public.complete_billing_refund($1::uuid,$2,$3,$4)",
  [refund.rows[0].refund_request_id,"rfnd_1234567890abcdef",19900,other]);
 assert.equal((await db.query("SELECT status FROM public.billing_orders WHERE id=$1",[completed.rows[0].order_id])).rows[0].status,"refunded","refund fulfilment must be idempotent");

 const retryOrder=await asRole("authenticated",owner,
  "SELECT * FROM public.create_billing_order($1::uuid,30,$2::uuid)",[site,"20000000-0000-4000-8000-000000000003"]);
 const retryOrderId=retryOrder.rows[0].order_id;
 await asRole("service_role",null,"SELECT public.claim_billing_order_checkout($1::uuid)",[retryOrderId]);
 await asRole("service_role",null,
  "SELECT public.attach_razorpay_order($1::uuid,$2)",[retryOrderId,"order_abcdef1234567890"]);
 await db.query("UPDATE public.billing_orders SET expires_at=now()-interval '1 minute' WHERE id=$1::uuid",[retryOrderId]);
 const replacement=await asRole("service_role",null,
  "SELECT public.extend_billing_checkout_expiry($1::uuid,$2,'attempted',1,true) AS expires_at",
  [retryOrderId,"order_abcdef1234567890"]);
 assert.ok(Date.parse(replacement.rows[0].expires_at)>Date.now(),"verified failed checkout rotation must issue a fresh local expiry");
 const rotated=await db.query("SELECT razorpay_order_id,expires_at>now() AS fresh FROM public.billing_orders WHERE id=$1::uuid",[retryOrderId]);
 assert.equal(rotated.rows[0].razorpay_order_id,"order_abcdef1234567890","retry must retain the provider order to avoid another charge");
 assert.equal(rotated.rows[0].fresh,true);

 console.log("PASS billing orders, offers, payment fulfilment, refunds and safe Razorpay retry reuse");
}finally{await db.close();}
