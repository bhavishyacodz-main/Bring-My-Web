import { setup, owner, other } from "./rentals/database.mjs";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const db = await setup();
const row = async (sql, ...args) =>
  (await db.query("select * from public." + sql, args)).rows[0];
const auth = (id) =>
  db.exec(
    "reset role;set request.jwt.claim.sub='" + id + "';set role authenticated",
  );
try {
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from public.studio_designs"),/permission denied/);
  await db.exec("reset role;set role service_role");
  await db.query("insert into public.studio_designs(slug,package,created_by) values ('test','{}',$1),('test','{}',$1)",[owner]);
  await assert.rejects(db.query("update public.studio_designs set listed=true"),/permission denied/);
  await db.exec("reset role");
  for (const d of JSON.parse(
    readFileSync("src/features/templates/instant/designs.json", "utf8"),
  )) {
    const template = "tpl_" + d.slug.replaceAll("-", "_") + "_v1";
    const user = randomUUID();
    await db.exec("reset role;insert into auth.users values ('" + user + "')");
    await auth(user);
    const create = () =>
      row(
        "create_site_draft_idempotent('Test',$1,$2,$3,2,$4)",
        "test-" + randomUUID(),
        template,
        d.slug === "birthday-surprise" ? "1.1.0" : "1.0.0",
        randomUUID(),
      );
    const { id } = await create();
    if (d.multiple) assert.notEqual((await create()).id, id);
    let revision = 0;
    if (d.slug === "birthday-surprise") {
      const old = await row("sites where id=$1",id);
      const draft = old.draft_content;
      Object.assign(draft.sections[0].props,{heading:"Happy Birthday!",body:"A letter",birthdayTheme:"midnight-gold",birthdayRecipient:"Ira",birthdayMemories:[{id:"m1",assetId:"",caption:"A memory"}],birthdayNotes:[{id:"n1",front:"Reveal",back:"A message"}]});
      const invalid = structuredClone(draft); invalid.sections[0].props.birthdayTheme="unknown";
      await assert.rejects(row("save_site_draft($1,0,$2,2)",id,JSON.stringify(invalid)),/schema/);
      const foreign = structuredClone(draft); foreign.sections[0].props.birthdayMemories[0].assetId=randomUUID();
      await assert.rejects(row("save_site_draft($1,0,$2,2)",id,JSON.stringify(foreign)),/media/);
      revision = Number((await row("save_site_draft($1,0,$2,2)",id,JSON.stringify(draft))).revision);
      assert.equal(revision,1);
    }
    if(d.slug==="smart-registration"){
      const draft=(await row("sites where id=$1",id)).draft_content;
      draft.metadata.studio={version:2,layout:{tag:"section",children:[{tag:"h1",text:"Custom title"},{tag:"registration"}]},theme:"forest",questions:[{label:"College",type:"text",required:true}]};
      revision=Number((await row("save_site_draft($1,0,$2,2)",id,JSON.stringify(draft))).revision);
      assert.equal((await row("sites where id=$1",id)).draft_content.metadata.studio.theme,"forest");
    }
    const starterFile = d.slug === "interactive-resume" ? "resume" : d.slug === "product-catalogue" ? "menu" : null;
    if(starterFile){
      const draft=(await row("sites where id=$1",id)).draft_content;
      const spec=JSON.parse(readFileSync("src/features/designs/"+starterFile+".json","utf8"));
      draft.metadata.studio=spec;
      const [heading,subtitle,body,details,extra]=spec.content;
      Object.assign(draft.sections[0].props,{heading,subtitle,body,details,extra,contact:spec.menu?"919999999999":""});
      revision=Number((await row("save_site_draft($1,0,$2,2)",id,JSON.stringify(draft))).revision);
      assert.equal(revision,1);
    }
    const reserved = "journey-" + d.slug;
    assert.equal((await row("change_site_public_link($1,$2)", id, reserved)).public_slug,reserved);
    await db.exec("reset role;set role anon");
    assert.equal(await row("get_public_site_snapshot_by_identifier($1)",reserved),undefined);
    await auth(user);
    const rights = await row("get_my_site_publication_entitlement($1)", id);
    assert.equal(rights.trial_eligible, d.trial);
    const publish = () => row("publish_site_snapshot($1,$2,null)", id, revision);
    if (!d.trial) {
      await assert.rejects(publish(), /PUBLISH_ENTITLEMENT_REQUIRED/);
      const [days, price] = d.plans[0];
      const order = await row(
        "create_billing_order($1,$2,$3)",
        id,
        days,
        randomUUID(),
      );
      assert.equal(order.amount_due_inr, price);
      await db.exec("reset role");
      const suffix = randomUUID().replaceAll("-", "");
      await db.exec("set role service_role");
      await row("claim_billing_order_checkout($1)", order.order_id);
      await row(
        "attach_razorpay_order($1,$2)",
        order.order_id,
        "order_" + suffix,
      );
      const capture = await row(
        "complete_billing_order($1,$2,$3,'INR')",
        "order_" + suffix,
        "pay_" + suffix,
        price * 100,
      );
      assert.equal(capture.disposition, "fulfilled");
      await db.exec("reset role");
      const ent = await row("site_publish_entitlements where site_id=$1", id);
      assert.equal(
        Number((await row("sites where id=$1", id)).published_version),
        1,
      );
      assert.equal(
        +new Date(ent.expires_at) - new Date(ent.starts_at),
        days * 86400000,
      );
      if(d.slug==="smart-registration"){
        const published=await row("site_publications where site_id=$1 and publication_version=1",id);
        assert.equal(published.snapshot.metadata.studio.layout.children[0].text,"Custom title");
      }
      if (d.slug === "birthday-surprise") {
        const snapshot=await row("site_publications where site_id=$1 and publication_version=1",id);
        assert.equal(snapshot.snapshot.sections[0].props.birthdayTheme,"midnight-gold");
        assert.equal(snapshot.snapshot.sections[0].props.birthdayNotes[0].back,"A message");
        const seven=await row("commercial_plan_catalog where template_id=$1 and duration_days=7",template);
        assert.equal(seven.price_inr,59);
      }
      await auth(user);
    }
    if (d.trial) assert.equal(Number((await publish()).publication_version), 1);
    if(starterFile){
      await db.exec("reset role");
      const published=(await row("site_publications where site_id=$1 and publication_version=1",id)).snapshot;
      assert.equal(published.metadata.studio.base,d.slug);
      await auth(user);
    }
    if (d.inbox) {
      await db.exec("reset role;set role anon");
      assert.equal(
        (
          await row(
            "submit_public_site_enquiry($1,'Visitor','','9876543210','Yes',true,'',$2)",
            id,
            randomUUID(),
          )
        ).submit_public_site_enquiry,
        true,
      );
    }
    // Exercise the actual owner alias RPC after the free trial or simulated
    // captured payment, and preserve the original publication and access gates.
    await auth(user);
    const firstAlias = "journey-" + d.slug;
    const secondAlias = "published-" + d.slug;
    assert.equal((await row("change_site_public_link($1,$2)",id,firstAlias)).public_slug,firstAlias);
    assert.equal((await row("change_site_public_link($1,$2)",id,secondAlias)).public_slug,secondAlias);
    await db.exec("reset role;set role anon");
    for (const identifier of [id,firstAlias,secondAlias]) {
      const snapshot=await row("get_public_site_snapshot_by_identifier($1)",identifier);
      assert.equal(snapshot.site_id,id);
      assert.equal(snapshot.public_slug,secondAlias);
      assert.equal(Number(snapshot.publication_version),1);
    }
    await auth(other);
    await assert.rejects(row("change_site_public_link($1,$2)",id,"foreign-journey"),/Website unavailable/);
    assert.equal(
      await row("get_my_site_publication_entitlement($1)", id),
      undefined,
    );
    assert.equal(await row("site_enquiries where site_id=$1", id), undefined);
    console.log("PASS", d.name);
  }
  await auth(owner);
} catch (e) {
  console.error(e.message, e.where, e.detail);
  process.exitCode = 1;
} finally {
  await db.close();
}
