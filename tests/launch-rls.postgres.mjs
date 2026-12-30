import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { retireLegacyCreation, setup, owner } from "./rentals/database.mjs";
const db = await setup(undefined, { beforeRetirement: true });
try {
  // Match the additional GoTrue columns used by the shared native SQL fixture.
  await db.exec("ALTER TABLE auth.users ADD COLUMN aud text, ADD COLUMN role text, ADD COLUMN email text, ADD COLUMN raw_app_meta_data jsonb, ADD COLUMN raw_user_meta_data jsonb");
  await db.exec(readFileSync(new URL("../supabase/tests/launch-rls.sql", import.meta.url), "utf8"));
  // Compare the fresh database's immutable contracts with the actual packages,
  // not with a second hand-written copy of their current version numbers.
  const packageDirectory = new URL("../src/features/templates/packages/", import.meta.url);
  for (const slug of readdirSync(packageDirectory)) {
    const directory = new URL(slug + "/v1/", packageDirectory);
    const schema = JSON.parse(readFileSync(new URL("source-schema.json", directory), "utf8"));
    const starter = JSON.parse(readFileSync(new URL("default-document.json", directory), "utf8"));
    const { rows: [registry] } = await db.query(
      "select template_version,content_schema_version,publication_status,default_document from public.site_template_registry where template_id=$1",
      [schema.packageId],
    );
    assert.ok(registry, slug + ": missing catalogue registry");
    assert.equal(registry.template_version, schema.packageVersion, slug + ": catalogue version");
    assert.equal(registry.content_schema_version, schema.documentSchemaVersion, slug + ": schema version");
    assert.deepEqual(registry.default_document, starter, slug + ": starter document");
    const { rows: [record] } = await db.query(
      "select validation_schema from public.site_template_schema_registry where template_id=$1 and template_version=$2 and content_schema_version=$3",
      [schema.packageId, schema.packageVersion, schema.documentSchemaVersion],
    );
    assert.ok(record, slug + ": missing immutable schema");
    const project = (sections) => sections.map(({ type, required, singleton, propsSchema }) =>
      ({ type, required: required ?? false, singleton: singleton ?? false, propsSchema }));
    assert.deepEqual(project(record.validation_schema.sections), project(schema.sections), slug + ": persisted section contract");
    assert.equal(record.validation_schema.registration.maxFields ?? 8, schema.registration.maxFields ?? 8, slug + ": registration field limit");
    if (registry.publication_status !== "published") continue;
    const user = (await db.query("insert into auth.users(id) values(gen_random_uuid()) returning id")).rows[0].id;
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
    await db.exec("set role authenticated");
    try {
      const { rows: [site] } = await db.query(
        "select id from public.create_site_draft_idempotent($1,$2,$3,$4,$5,gen_random_uuid())",
        ["Synthetic " + slug, "test-" + slug, schema.packageId, schema.packageVersion, schema.documentSchemaVersion],
      );
      const { rows: [initial] } = await db.query("select revision,draft_content from public.sites where id=$1", [site.id]);
      assert.deepEqual(initial.draft_content, starter, slug + ": created starter");
      const edited = structuredClone(initial.draft_content);
      edited.site.title = "Edited " + slug;
      const saved = await db.query("select * from public.save_site_draft($1,$2,$3,$4)", [
        site.id, initial.revision, JSON.stringify(edited), schema.documentSchemaVersion,
      ]);
      assert.equal(saved.rows.length, 1, slug + ": successful save");
      const { rows: [reopened] } = await db.query("select revision,draft_content from public.sites where id=$1", [site.id]);
      assert.equal(Number(reopened.revision), Number(initial.revision) + 1, slug + ": incremented revision");
      assert.deepEqual(reopened.draft_content, edited, slug + ": reopened edited draft");
      console.log("PASS fresh create, save and reopen: " + slug);
    } finally {
      await db.exec("reset role");
    }
  }
  const legacyId = "10000000-0000-4000-8000-000000000099";
  const current = (await db.query("select default_document from public.site_template_registry where template_id='tpl_biostudio_v1'")).rows[0].default_document;
  await db.query("insert into public.sites(id,user_id,name,slug,template_id,template_version,content_schema_version,draft_content,revision) values($1,$2,'Old draft','old-draft','tpl_biostudio_v1','1.0.0',1,$3,0)", [legacyId, owner, JSON.stringify(current)]);
  await retireLegacyCreation(db);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
  await db.exec("set role authenticated");
  const result = await db.query("select * from public.save_site_draft($1,0,$2,2)", [legacyId, JSON.stringify(current)]);
  assert.equal(result.rows.length, 1);
  await db.exec("reset role");
  const upgraded = (await db.query("select template_version,content_schema_version from public.sites where id=$1", [legacyId])).rows[0];
  assert.deepEqual(upgraded, { template_version: "1.1.1", content_schema_version: 2 });
  console.log("PASS all migrations, launch RLS SQL and guarded legacy draft upgrade in disposable PGlite");
} finally { await db.close(); }
