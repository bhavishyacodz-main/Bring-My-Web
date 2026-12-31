import {expect,it} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";

it("permits named forms only for eligible published sites and preserves idempotency",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated;
 create table public.sites(id uuid primary key,user_id uuid,published_version int,entitled bool,deleted bool);
 create table public.site_publications(site_id uuid,publication_version int,template_id text,snapshot jsonb);
 create table public.site_enquiries(site_id uuid,owner_id uuid,name text,email text,phone text,message text,consent_at timestamptz,submission_id uuid,created_at timestamptz default now());
 create unique index on public.site_enquiries(site_id,submission_id) where submission_id is not null;
 create function public.is_site_publication_entitled(uuid) returns boolean language sql as 'select entitled from public.sites where id=$1';
 create function public.is_site_deletion_pending(uuid) returns boolean language sql as 'select deleted from public.sites where id=$1';
 create function public.normalize_site_enquiry_phone(text) returns text language sql as 'select $1';`);
 const text=readFileSync(new URL("../supabase/migrations/20261225160000_site_enquiry_workflow_and_idempotent_intake.sql",import.meta.url),"utf8");
 const start=text.indexOf("CREATE OR REPLACE FUNCTION public.submit_public_site_enquiry(");
 const end=text.indexOf("\n$$;",start)+4;
 await db.exec(text.slice(start,end).replace("v_template_id NOT IN (","v_template_id NOT IN ('tpl_digital_invitation_v1','tpl_smart_registration_v1',"));
 await db.exec("revoke all on function public.submit_public_site_enquiry(uuid,text,text,text,text,boolean,text,uuid) from public;grant execute on function public.submit_public_site_enquiry(uuid,text,text,text,text,boolean,text,uuid) to anon;");
 await db.exec(readFileSync(new URL("../supabase/migrations/20261231202229_modular_studio_forms.sql",import.meta.url),"utf8"));
 const ids=[1,2,3,4].map(i=>`10000000-0000-4000-8000-00000000000${i}`);
 for(const [i,id] of ids.entries()){
  await db.query("insert into public.sites values ($1,$1,1,$2,false)",[id,i!==2]);
  await db.query("insert into public.site_publications values ($1,1,$2,$3::jsonb)",[id,i===3?"tpl_smart_registration_v1":"tpl_product_catalogue_v1",JSON.stringify(i===1||i===3?{}:{metadata:{studio:{forms:[{id:"cake"}]}}})]);
 }
 await db.exec("set role anon");
 const send=async(id:string,message:string)=>(await db.query("select public.submit_public_site_enquiry($1,'Visitor','','9876543210',$2,true,'','20000000-0000-4000-8000-000000000001') as ok",[id,message])).rows;
 expect(await send(ids[0],"[Form: cake] Cake inquiry")).toEqual([{ok:true}]);
 expect(await send(ids[0],"[Form: cake] Cake inquiry")).toEqual([{ok:true}]);
 expect(await send(ids[0],"[Form: unknown] Cake inquiry")).toEqual([{ok:false}]);
 expect(await send(ids[1],"[Form: cake] Cake inquiry")).toEqual([{ok:false}]);
 expect(await send(ids[2],"[Form: cake] Cake inquiry")).toEqual([{ok:false}]);
 expect(await send(ids[3],"Legacy inquiry")).toEqual([{ok:true}]);
 await db.exec("reset role");
 expect((await db.query("select count(*)::int as count from public.site_enquiries")).rows).toEqual([{count:2}]);
 }finally{await db.close();}
},20000);
