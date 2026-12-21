// Disposable PGlite coverage for template resource and rolling 30-day limits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const root=new URL("../supabase/migrations/",import.meta.url);
const planMigration=readFileSync(new URL("20261222005000_commercial_plan_catalog.sql",root),"utf8");
const storageMigration=readFileSync(new URL("20261222007000_enforce_storage_quotas.sql",root),"utf8");
const resourceMigration=readFileSync(new URL("20261222009000_enforce_template_resource_limits.sql",root),"utf8");
const db=await PGlite.create({dataDir:"memory://"});
const owner="10000000-0000-4000-8000-000000000001";
const bio="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const skill="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const rent="cccccccc-cccc-4ccc-8ccc-cccccccccccc";

async function asRole(role,sql,params=[]){
 await db.exec("SET ROLE "+role);
 try{return await db.query(sql,params);}finally{await db.exec("RESET ROLE");}
}
function items(count,prefix){return Array.from({length:count},(_,i)=>({id:prefix+i}));}
async function rejected(label,sql,params,marker){
 let error;try{await db.query(sql,params);}catch(cause){error=cause;}
 assert.ok(error && error.code==="P0001" && String(error.message).includes(marker),label);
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
 CREATE TABLE public.site_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   site_id uuid NOT NULL,template_id text NOT NULL,snapshot jsonb NOT NULL);
 CREATE TABLE public.site_enquiries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   site_id uuid NOT NULL,owner_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE rental.resources(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site uuid NOT NULL,kind text NOT NULL);
 CREATE TABLE rental.trips(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),site uuid NOT NULL,created timestamptz NOT NULL DEFAULT now());
 GRANT USAGE ON SCHEMA auth,public,rental TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 `);
 await db.exec(planMigration);await db.exec(storageMigration);await db.exec(resourceMigration);
 await db.query("INSERT INTO auth.users(id) VALUES($1::uuid)",[owner]);
 await db.query("INSERT INTO public.sites(id,user_id,template_id) VALUES($1::uuid,$4::uuid,'tpl_biostudio_v1'),($2::uuid,$4::uuid,'tpl_skillbridge_education_v1'),($3::uuid,$4::uuid,'tpl_rentanything_auto_v1')",
 [bio,skill,rent,owner]);

 const grant=async(site,template,duration,amount,ref)=>asRole("service_role",
  "SELECT * FROM public.grant_site_publish_plan_entitlement($1::uuid,$2::uuid,$3,$4,$5,$6)",
  [site,owner,ref,template,duration,amount]);
 await grant(bio,"tpl_biostudio_v1",30,199,"bio-plan-payment");
 await grant(skill,"tpl_skillbridge_education_v1",30,349,"skill-plan-payment");
 await grant(rent,"tpl_rentanything_auto_v1",30,599,"rent-plan-payment");

 const bioSnapshot={sections:[
  {type:"products",props:{items:items(30,"p")}},
  {type:"services",props:{items:items(20,"s")}}
 ]};
 await db.query("INSERT INTO public.site_publications(site_id,template_id,snapshot) VALUES($1::uuid,'tpl_biostudio_v1',$2::jsonb)",[bio,JSON.stringify(bioSnapshot)]);
 const tooManyBio={sections:[{type:"products",props:{items:items(30,"p")}},{type:"services",props:{items:items(21,"s")}}]};
 await rejected("BioStudio must enforce 50 combined products/services",
  "INSERT INTO public.site_publications(site_id,template_id,snapshot) VALUES($1::uuid,'tpl_biostudio_v1',$2::jsonb)",
  [bio,JSON.stringify(tooManyBio)],"PLAN_PRODUCT_SERVICE_LIMIT_EXCEEDED");

 const skillSnapshot={sections:[
  {type:"services",props:{items:items(30,"c")}},
  {type:"portfolio",props:{items:items(20,"f")}}
 ]};
 await db.query("INSERT INTO public.site_publications(site_id,template_id,snapshot) VALUES($1::uuid,'tpl_skillbridge_education_v1',$2::jsonb)",[skill,JSON.stringify(skillSnapshot)]);
 const tooManyCourses={sections:[{type:"services",props:{items:items(31,"c")}}]};
 await rejected("SkillBridge must enforce 30 courses",
  "INSERT INTO public.site_publications(site_id,template_id,snapshot) VALUES($1::uuid,'tpl_skillbridge_education_v1',$2::jsonb)",
  [skill,JSON.stringify(tooManyCourses)],"PLAN_COURSE_LIMIT_EXCEEDED");
 const tooManyFaculty={sections:[{type:"portfolio",props:{items:items(21,"f")}}]};
 await rejected("SkillBridge must enforce 20 faculty",
  "INSERT INTO public.site_publications(site_id,template_id,snapshot) VALUES($1::uuid,'tpl_skillbridge_education_v1',$2::jsonb)",
  [skill,JSON.stringify(tooManyFaculty)],"PLAN_FACULTY_LIMIT_EXCEEDED");

 await db.query("INSERT INTO rental.resources(site,kind) SELECT $1::uuid,'Car' FROM pg_catalog.generate_series(1,30)",[rent]);
 await rejected("RentAnything must enforce 30 vehicles",
  "INSERT INTO rental.resources(site,kind) VALUES($1::uuid,'Car')",[rent],"RENTAL_RESOURCE_LIMIT_EXCEEDED");
 await db.query("INSERT INTO rental.resources(site,kind) SELECT $1::uuid,'Driver' FROM pg_catalog.generate_series(1,20)",[rent]);
 await rejected("RentAnything must enforce 20 drivers",
  "INSERT INTO rental.resources(site,kind) VALUES($1::uuid,'Driver')",[rent],"RENTAL_RESOURCE_LIMIT_EXCEEDED");

 await db.query("INSERT INTO public.site_enquiries(site_id,owner_id) SELECT $1::uuid,$2::uuid FROM pg_catalog.generate_series(1,500)",[skill,owner]);
 await rejected("SkillBridge must enforce 500 enquiries per rolling 30 days",
  "INSERT INTO public.site_enquiries(site_id,owner_id) VALUES($1::uuid,$2::uuid)",[skill,owner],"SITE_ENQUIRY_LIMIT_EXCEEDED");

 await db.query("INSERT INTO public.site_enquiries(site_id,owner_id) SELECT $1::uuid,$2::uuid FROM pg_catalog.generate_series(1,1000)",[rent,owner]);
 await rejected("RentAnything must enforce 1,000 enquiries per rolling 30 days",
  "INSERT INTO public.site_enquiries(site_id,owner_id) VALUES($1::uuid,$2::uuid)",[rent,owner],"SITE_ENQUIRY_LIMIT_EXCEEDED");

 await db.query("INSERT INTO rental.trips(site) SELECT $1::uuid FROM pg_catalog.generate_series(1,300)",[rent]);
 await rejected("RentAnything must enforce 300 booking requests per rolling 30 days",
  "INSERT INTO rental.trips(site) VALUES($1::uuid)",[rent],"RENTAL_BOOKING_LIMIT_EXCEEDED");

 console.log("PASS BioStudio, SkillBridge and RentAnything commercial resource limits");
}finally{await db.close();}
