import assert from "node:assert/strict";
import { setup, owner } from "./rentals/database.mjs";
const db = await setup();
try {
  await db.exec("alter table auth.users add column if not exists email text");
  await db.query(
    "update auth.users set email='sample@example.test' where id=$1",
    [owner],
  );
  const read = async (term = "", filter = "all", page = 0) =>
    (
      await db.query("select public.owner_operations($1,$2,$3) as result", [
        term,
        filter,
        page,
      ])
    ).rows[0].result;
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(read(), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec(
    "set request.jwt.claim.sub='" + owner + "';set role authenticated",
  );
  const site = (
    await db.query(
      "select id from public.create_site_draft_idempotent('Sunrise Academy','classlink-sunrise','tpl_skillbridge_education_v1','1.1.1',2,gen_random_uuid())",
    )
  ).rows[0].id;
  await db.exec("reset role;set role service_role");
  assert.equal((await read("SAMPLE@example.test")).rows[0].id, site);
  assert.equal((await read("sunrise")).total, 1);
  assert.equal((await read("%")).total, 0);
  assert.equal((await read("", "all", 1)).rows.length, 0);
  assert.equal((await read()).gross, 0);
  assert.equal((await read("", "paid")).total, 0);
  await db.query(
    "select * from public.owner_grant_customer_complimentary_trial($1,$1,$2,'Approved disposable owner test')",
    [owner, site],
  );
  const row = (await read(site, "expiring")).rows[0];
  assert.equal(row.customer, owner);
  assert.equal("draft_content" in row, false);
  console.log(
    "PASS owner privacy, search, paging, expiring access and revenue baseline",
  );
} finally {
  await db.close();
}
