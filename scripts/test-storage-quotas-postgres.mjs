// Disposable PGlite tests for free-account and paid website storage quotas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const planMigration=readFileSync(new URL("../supabase/migrations/20261222005000_commercial_plan_catalog.sql",import.meta.url),"utf8");
const quotaMigration=readFileSync(new URL("../supabase/migrations/20261222007000_enforce_storage_quotas.sql",import.meta.url),"utf8");
const db=await PGlite.create({dataDir:"memory://"});
const owner="10000000-0000-4000-8000-000000000001", otherOwner="20000000-0000-4000-8000-000000000002";
const siteA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",siteB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",otherSite="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MiB=1024*1024;
async function asRole(role,userId,sql,params=[]){
 if(userId) await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)",[userId]);
 await db.exec("SET ROLE "+role);try{return await db.query(sql,params);}finally{await db.exec("RESET ROLE");}
}
async function seedAsset(site,who,bytes,index){
 const id="30000000-0000-4000-8000-"+String(index).padStart(12,"0");
 await db.query("INSERT INTO public.site_assets(id,site_id,owner_id,bucket_id,object_path,mime_type,byte_size) VALUES($1::uuid,$2::uuid,$3::uuid,'site-media',$4,'image/webp',$5)",
 [id,site,who,site+"/"+id+"/image.webp",bytes]);
}
try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.sites(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),template_id text NOT NULL);
 CREATE TABLE public.site_assets(id uuid PRIMARY KEY,site_id uuid NOT NULL REFERENCES public.sites(id),owner_id uuid NOT NULL REFERENCES auth.users(id),
 bucket_id text NOT NULL,object_path text NOT NULL,mime_type text NOT NULL,byte_size bigint NOT NULL,alt_text text,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE public.site_publish_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site_id uuid NOT NULL REFERENCES public.sites(id),
 owner_id uuid NOT NULL REFERENCES auth.users(id),source text NOT NULL CHECK(source IN('complimentary','payment')),
 payment_reference text,starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE UNIQUE INDEX site_publish_entitlements_payment_reference_unique ON public.site_publish_entitlements(payment_reference) WHERE payment_reference IS NOT NULL;
 CREATE FUNCTION public.grant_site_publish_entitlement(uuid,uuid,text,integer) RETURNS void LANGUAGE sql AS $f$ SELECT NULL::void $f$;
 GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 GRANT SELECT ON public.sites TO authenticated;
 `);
 await db.exec(planMigration);await db.exec(quotaMigration);
 await db.query("INSERT INTO auth.users(id) VALUES($1::uuid),($2::uuid)",[owner,otherOwner]);
 await db.query("INSERT INTO public.sites(id,user_id,template_id) VALUES($1::uuid,$2::uuid,'tpl_biostudio_v1'),($3::uuid,$2::uuid,'tpl_biostudio_v1'),($4::uuid,$5::uuid,'tpl_biostudio_v1')",
 [siteA,owner,siteB,otherSite,otherOwner]);
 for(let i=0;i<16;i++) await seedAsset(siteA,owner,3*MiB,i+1);
 await seedAsset(siteA,owner,MiB,17);
 const exact=await asRole("authenticated",owner,"SELECT * FROM public.create_site_asset_metadata($1::uuid,$2::uuid,$3,'image/webp',$4,'one MiB')",
 ["40000000-0000-4000-8000-000000000001",siteB,siteB+"/40000000-0000-4000-8000-000000000001/image.webp",MiB]);
 assert.equal(exact.rows.length,1,"free account can use exactly 50 MiB across drafts");
 let freeFailure;try{await asRole("authenticated",owner,"SELECT * FROM public.create_site_asset_metadata($1::uuid,$2::uuid,$3,'image/webp',1,'one byte')",
 ["40000000-0000-4000-8000-000000000002",siteB,siteB+"/40000000-0000-4000-8000-000000000002/image.webp"]);}catch(e){freeFailure=e;}
 assert.ok(freeFailure?.code==="P0001"&&freeFailure.message.includes("FREE_ACCOUNT_STORAGE_LIMIT_EXCEEDED"),"free account cannot exceed 50 MiB");
 const paid=await asRole("service_role",null,"SELECT * FROM public.grant_site_publish_plan_entitlement($1::uuid,$2::uuid,$3,$4,$5,$6)",
 [siteA,owner,"razorpay-payment-001","tpl_biostudio_v1",30,199]);
 const retry=await asRole("service_role",null,"SELECT * FROM public.grant_site_publish_plan_entitlement($1::uuid,$2::uuid,$3,$4,$5,$6)",
 [siteA,owner,"razorpay-payment-001","tpl_biostudio_v1",30,199]);
 assert.equal(paid.rows[0].entitlement_id,retry.rows[0].entitlement_id,"payment retry is idempotent");
 for(let i=0;i<17;i++){
  const asset="50000000-0000-4000-8000-"+String(i+1).padStart(12,"0");
  await asRole("authenticated",owner,"SELECT * FROM public.create_site_asset_metadata($1::uuid,$2::uuid,$3,'image/webp',$4,'three MiB')",
  [asset,siteA,siteA+"/"+asset+"/image.webp",3*MiB]);
 }
 let paidFailure;try{await asRole("authenticated",owner,"SELECT * FROM public.create_site_asset_metadata($1::uuid,$2::uuid,$3,'image/webp',1,'one byte')",
 ["60000000-0000-4000-8000-000000000001",siteA,siteA+"/60000000-0000-4000-8000-000000000001/image.webp"]);}catch(e){paidFailure=e;}
 assert.ok(paidFailure?.code==="P0001"&&paidFailure.message.includes("SITE_STORAGE_LIMIT_EXCEEDED"),"paid site cannot exceed 100 MiB");
 const paidUsage=await asRole("authenticated",owner,"SELECT * FROM public.get_site_storage_usage($1::uuid)",[siteA]);
 assert.equal(Number(paidUsage.rows[0].used_bytes),100*MiB);assert.equal(Number(paidUsage.rows[0].limit_bytes),100*MiB);
 assert.equal(paidUsage.rows[0].scope,"website");
 const freeUsage=await asRole("authenticated",owner,"SELECT * FROM public.get_site_storage_usage($1::uuid)",[siteB]);
 assert.equal(Number(freeUsage.rows[0].used_bytes),MiB);assert.equal(Number(freeUsage.rows[0].limit_bytes),50*MiB);
 assert.equal(freeUsage.rows[0].scope,"account");
 let foreignFailure;try{await asRole("authenticated",otherOwner,"SELECT * FROM public.get_site_storage_usage($1::uuid)",[siteA]);}catch(e){foreignFailure=e;}
 assert.ok(foreignFailure,"storage usage cannot disclose another customer's site");
 console.log("PASS free-account aggregate storage, paid per-site storage and idempotent plan grants");
}finally{await db.close();}
