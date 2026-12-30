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
  for (const d of JSON.parse(
    readFileSync("src/features/templates/instant/designs.json", "utf8"),
  )) {
    const template = "tpl_" + d.slug.replaceAll("-", "_") + "_v1";
    const user = randomUUID();
    await db.exec("reset role;insert into auth.users values ('" + user + "')");
    await auth(user);
    const create = () =>
      row(
        "create_site_draft_idempotent('Test',$1,$2,'1.0.0',2,$3)",
        "test-" + randomUUID(),
        template,
        randomUUID(),
      );
    const { id } = await create();
    if (d.multiple) assert.notEqual((await create()).id, id);
    const rights = await row("get_my_site_publication_entitlement($1)", id);
    assert.equal(rights.trial_eligible, d.trial);
    const publish = () => row("publish_site_snapshot($1,0,null)", id);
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
      await auth(user);
    }
    if (d.trial) assert.equal(Number((await publish()).publication_version), 1);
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
    await auth(other);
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
