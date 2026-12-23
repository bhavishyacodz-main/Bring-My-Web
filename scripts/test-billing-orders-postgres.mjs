// Disposable PGlite coverage for billing orders, personalized discounts and payment fulfilment.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const migrationRoot=new URL("../supabase/migrations/",import.meta.url);
const migrations=[
 "20261222005000_commercial_plan_catalog.sql",
 "20261222007000_enforce_storage_quotas.sql",
 "20261222009000_enforce_template_resource_limits.sql",
 "20261222010000_billing_orders_and_offers.sql",
 "20261222011000_billing_refunds.sql",
 "20261222027000_return_offer_id_from_billing_order.sql",
].map((name)=>readFileSync(new URL(name,migrationRoot),"utf8"));
const db=await PGlite.create({dataDir:"memory://"});
const owner="10000000-0000-4000-8000-000000000001";
const site="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const requestOne="20000000-0000-4000-8000-000000000001";
const requestTwo="20000000-0000-4000-8000-000000000002";
async function asRole(role,userId,sql,params=[]){
 if(userId)await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)",[userId]);
 await db.exec("SET ROLE "+role);try{return await db.query(sql,params);}finally{await db.exec("RESET ROLE");}
}
try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA rental;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$
  SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.sites(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),template_id text NOT NULL);
 CREATE TABLE public.site_assets(id uuid PRIMARY KEY,site_id uuid NOT NULL REFERENCES public.sites(id),
  owner_id uuid NOT NULL REFERENCES auth.users(id),bucket_id text NOT NULL,object_path text NOT NULL,
  mime_type text NOT NULL,byte_size bigint NOT NULL,alt_text text,created_at timestamptz DEFAULT now());
 CREATE TABLE public.site_publish_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id),owner_id uuid NOT NULL REFERENCES auth.users(id),
  source text NOT NULL CHECK(source IN('complimentary','payment')),payment_reference text,
  starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,created_at timestamptz DEFAULT now());
 CREATE UNIQUE INDEX site_publish_entitlements_payment_reference_unique
  ON public.site_publish_entitlements(payment_reference) WHERE payment_reference IS NOT NULL;
 CREATE FUNCTION public.grant_site_publish_entitlement(uuid,uuid,text,integer)
  RETURNS void LANGUAGE sql AS $f$ SELECT NULL::void $f$;
 CREATE TABLE public.site_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid,template_id text,snapshot jsonb);
 CREATE TABLE public.site_enquiries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid,owner_id uuid,created_at timestamptz DEFAULT now());
 CREATE INDEX site_enquiries_site_created_idx ON public.site_enquiries(site_id,created_at DESC);
 CREATE TABLE rental.resources(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site uuid,kind text);
 CREATE TABLE rental.trips(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site uuid,created timestamptz DEFAULT now());
 GRANT USAGE ON SCHEMA auth,public,rental TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 `);
 for(const migration of migrations)await db.exec(migration);
 await db.exec("ALTER TABLE public.billing_orders ADD COLUMN checkout_claimed_until timestamptz");
 const retryMigration=readFileSync(new URL("20261222026000_rotate_expired_failed_razorpay_orders.sql",migrationRoot),"utf8");
 await db.exec(retryMigration);
 await db.query("INSERT INTO auth.users(id) VALUES($1::uuid)",[owner]);
 await db.query("INSERT INTO public.sites(id,user_id,template_id) VALUES($1::uuid,$2::uuid,'tpl_biostudio_v1')",[site,owner]);
 const offer=await asRole("service_role",null,
  "SELECT public.grant_customer_plan_offer($1::uuid,NULL,'tpl_biostudio_v1',90,now(),now()+interval '1 hour',1) AS id",[owner]);
 const offerId=offer.rows[0].id;

 const first=await asRole("authenticated",owner,
  "SELECT * FROM public.create_billing_order($1::uuid,30,$2::uuid)",[site,requestOne]);
 assert.equal(first.rows[0].base_price_inr,199);
 assert.equal(first.rows[0].discount_percent,0,"launch checkout must not apply an unapproved personalized discount");
 assert.equal(first.rows[0].amount_due_inr,199,"checkout must snapshot the active catalogue price");
 assert.equal((await db.query("SELECT offer_id FROM public.billing_orders WHERE id=$1::uuid",[first.rows[0].order_id])).rows[0].offer_id,null,"offers are not automatically attached under the launch pricing policy");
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
  "SELECT * FROM public.request_billing_refund($1::uuid,$2)",
  [completed.rows[0].order_id,"The website did not meet the agreed publishing requirements."]);
 assert.equal(refund.rows[0].status,"pending");
 await asRole("service_role",null,
  "SELECT public.review_billing_refund($1::uuid,'approved',$2)",
  [refund.rows[0].refund_request_id,"Approved for manual Test Mode refund processing."]);
 await asRole("service_role",null,
  "SELECT public.complete_billing_refund($1::uuid,$2,$3)",
  [refund.rows[0].refund_request_id,"rfnd_1234567890abcdef",19900]);
 const refunded=await db.query(
  "SELECT status FROM public.billing_orders WHERE id=$1::uuid",[completed.rows[0].order_id]);
 assert.equal(refunded.rows[0].status,"refunded");
 const expired=await db.query(
  "SELECT expires_at<=now() AS expired FROM public.site_publish_entitlements WHERE payment_reference='pay_1234567890abcdef'");
 assert.equal(expired.rows[0].expired,true,"completed full refund must end the refunded publishing entitlement");
 const refundReplay=await asRole("service_role",null,
  "SELECT public.complete_billing_refund($1::uuid,$2,$3)",
  [refund.rows[0].refund_request_id,"rfnd_1234567890abcdef",19900]);
 assert.equal(refundReplay.rows[0].complete_billing_refund,true,"refund fulfilment must be idempotent");

 const retryOrder=await asRole("authenticated",owner,
  "SELECT * FROM public.create_billing_order($1::uuid,30,$2::uuid)",[site,"20000000-0000-4000-8000-000000000003"]);
 const retryOrderId=retryOrder.rows[0].order_id;
 await asRole("service_role",null,
  "SELECT public.attach_razorpay_order($1::uuid,$2)",[retryOrderId,"order_abcdef1234567890"]);
 await db.query("UPDATE public.billing_orders SET expires_at=now()-interval '1 minute' WHERE id=$1::uuid",[retryOrderId]);
 const replacement=await asRole("service_role",null,
  "SELECT public.replace_failed_razorpay_billing_order($1::uuid,$2,'attempted',1,true) AS expires_at",
  [retryOrderId,"order_abcdef1234567890"]);
 assert.ok(Date.parse(replacement.rows[0].expires_at)>Date.now(),"verified failed checkout rotation must issue a fresh local expiry");
 const rotated=await db.query("SELECT razorpay_order_id,expires_at>now() AS fresh FROM public.billing_orders WHERE id=$1::uuid",[retryOrderId]);
 assert.equal(rotated.rows[0].razorpay_order_id,null,"old provider order must be detached before a retry");
 assert.equal(rotated.rows[0].fresh,true);

 console.log("PASS billing orders, offers, payment fulfilment, refunds and safe Razorpay retry rotation");
}finally{await db.close();}
