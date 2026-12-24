import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setup, owner } from "./rentals/database.mjs";
const db = await setup();
try {
  // Match the additional GoTrue columns used by the shared native SQL fixture.
  await db.exec("ALTER TABLE auth.users ADD COLUMN aud text, ADD COLUMN role text, ADD COLUMN email text, ADD COLUMN raw_app_meta_data jsonb, ADD COLUMN raw_user_meta_data jsonb");
  await db.exec(readFileSync(new URL("../supabase/tests/launch-rls.sql", import.meta.url), "utf8"));
  const legacyId = "10000000-0000-4000-8000-000000000099";
  const current = (await db.query("select default_document from public.site_template_registry where template_id='tpl_biostudio_v1'")).rows[0].default_document;
  await db.query("insert into public.sites(id,user_id,name,slug,template_id,template_version,content_schema_version,draft_content,revision) values($1,$2,'Old draft','old-draft','tpl_biostudio_v1','1.0.0',1,$3,0)", [legacyId, owner, JSON.stringify(current)]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
  await db.exec("set role authenticated");
  const result = await db.query("select * from public.save_site_draft($1,0,$2,2)", [legacyId, JSON.stringify(current)]);
  assert.equal(result.rows.length, 1);
  await db.exec("reset role");
  const upgraded = (await db.query("select template_version,content_schema_version from public.sites where id=$1", [legacyId])).rows[0];
  assert.deepEqual(upgraded, { template_version: "1.1.1", content_schema_version: 2 });
  console.log("PASS all migrations, launch RLS SQL and guarded legacy draft upgrade in disposable PGlite");
} finally { await db.close(); }
