import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup, owner, other } from "./rentals/database.mjs";
const db = await setup();
const one = async (sql, args=[]) => (await db.query(sql,args)).rows[0];
const role = async (name, id="") => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await db.exec("set role "+name);
};
const create = async (id, label) => {
  await role("authenticated",id);
  return (await one("select * from public.create_site_draft_idempotent($1,$2,'tpl_skillbridge_education_v1','1.1.1',2,$3)",[label,"classlink-"+label,randomUUID()])).id;
};
const change = (site, slug) => one("select * from public.change_site_public_link($1,$2)",[site,slug]);
const publicRead = (slug) => one("select site_id,public_slug from public.get_public_site_snapshot_by_identifier($1)",[slug]);
try {
  const a=await create(owner,"alpha");
  assert.equal((await change(a,"draft-first")).public_slug,"draft-first");
  assert.equal((await change(a,"alpha-academy")).public_slug,"alpha-academy");
  await role("anon");
  assert.equal(await publicRead("alpha-academy"),undefined);
  await role("authenticated",owner);
  await one("select * from public.publish_site_snapshot($1,0,null)",[a]);
  await db.exec("reset role");
  const before=await one("select id,slug,public_id,public_slug,published_version from public.sites where id=$1",[a]);
  assert.equal((await one("select count(*)::int as n from private.site_public_link_aliases where slug='draft-first'")).n,0);
  await role("authenticated",owner);
  assert.equal((await change(a,"Alpha-Academy")).public_slug,"alpha-academy");
  assert.equal((await change(a,"alpha-academy")).public_slug,"alpha-academy");
  assert.equal((await change(a,"alpha-courses")).public_slug,"alpha-courses");
  const overview=await one("select public.get_my_sites_overview() overview");
  assert.equal(overview.overview.sites[0].public_slug,"alpha-courses");
  await role("anon");
  for(const alias of [a,before.public_slug,"alpha-academy","alpha-courses"]){
    assert.deepEqual(await publicRead(alias),{site_id:a,public_slug:"alpha-courses"});
  }
  assert.ok((await db.query("select * from public.get_public_site_sitemap()")).rows.some(row=>row.site_id===a&&row.public_slug==="alpha-courses"));
  await assert.rejects(change(a,"anonymous"),/permission denied/);
  const b=await create(other,"beta");
  await one("select * from public.publish_site_snapshot($1,0,null)",[b]);
  await assert.rejects(change(a,"stolen-link"),/Website unavailable/);
  await assert.rejects(change(b,"alpha-academy"),/Address unavailable/);
  await assert.rejects(change(b,"alpha-courses"),/Address unavailable/);
  for(const slug of ["ab","a--b","foo-deadbeef","10000000-0000-4000-8000-000000000001","abc/def","x".repeat(49)]){
    await assert.rejects(change(b,slug),/Invalid website address/);
  }
  await db.exec("reset role");
  await db.query("insert into private.site_public_link_aliases(slug,site_id) values ('old-deleted-link',null)");
  await role("authenticated",other);
  await assert.rejects(change(b,"old-deleted-link"),/Address unavailable/);
  await assert.rejects(db.query("select * from private.site_public_link_aliases"),/permission denied/);
  assert.equal((await change(b,"beta-academy")).public_slug,"beta-academy");
  await db.exec("reset role");
  await db.query("insert into public.site_deletion_requests(site_id,owner_id,grace_until) values ($1,$2,now()+interval '30 days')",[b,other]);
  await role("authenticated",other);
  await assert.rejects(change(b,"beta-new"),/Restore your website/);
  await role("anon");
  assert.equal(await publicRead("beta-academy"),undefined);
  await role("authenticated",owner);
  for(const slug of ["alpha-classes","alpha-learning","alpha-school"])await change(a,slug);
  await assert.rejects(change(a,"alpha-sixth"),/limit reached/);
  assert.equal((await change(a,"alpha-academy")).public_slug,"alpha-academy");
  await db.exec("reset role");
  assert.deepEqual(await one("select id,slug,public_id,public_slug,published_version from public.sites where id=$1",[a]),before);
  await db.query("update public.site_publish_entitlements set starts_at=now()-interval '2 days',expires_at=now()-interval '1 day' where site_id=$1",[a]);
  await role("anon");
  for(const alias of [a,before.public_slug,"alpha-academy","alpha-courses"])assert.equal(await publicRead(alias),undefined);
  console.log("PASS editable links: owner permissions, uniqueness, reserved namespace, old links, sitemap, quota, unchanged site identity and expiry");
} finally { await db.close(); }
