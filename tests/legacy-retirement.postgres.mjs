import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup, owner, other, retireLegacyCreation } from "./rentals/database.mjs";
const db = await setup(undefined, { beforeRetirement: true });
const create = async (slug, template, version, request = randomUUID()) =>
  (await db.query("select id from public.create_site_draft_idempotent($1,$1,$2,$3,2,$4)", [slug, template, version, request])).rows[0].id;
const asUser = id => db.exec("reset role; set request.jwt.claim.sub='" + id + "'; set role authenticated");
const legacy = [["studio","tpl_biostudio_v1","1.1.1"],["gym","tpl_gym_membership_manager_v1","1.0.2"],["academy","tpl_skillbridge_education_v1","1.1.1"]];
try {
  await asUser(owner);
  const saved = [];
  for (const args of legacy) {
    const key = randomUUID();
    saved.push([args,key,await create(...args,key)]);
  }
  await retireLegacyCreation(db);
  await asUser(other);
  for (const args of legacy) await assert.rejects(create(...args), /not approved for customer creation/);
  await asUser(owner);
  for (const [args,key,id] of saved) assert.equal(await create(...args,key),id);
  const id = await create("classlink-sunrise",legacy[2][1],"1.1.1");
  assert.ok(id);
  assert.equal((await db.query("select count(*)::int n from public.sites")).rows[0].n,4);
  console.log("Legacy drafts preserved, new legacy creations denied, ClassLink created.");
} finally { await db.close(); }
