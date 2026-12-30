import assert from "node:assert/strict";
import { setup } from "./rentals/database.mjs";

const db = await setup(undefined, { empty: true });
try {
  for (const table of ["auth.users", "public.sites", "public.site_publish_account_overrides",
    "public.billing_orders", "public.billing_payment_captures", "public.site_enquiries",
    "private.affiliate_ledger", "storage.objects"]) {
    assert.equal((await db.query("select count(*)::int as n from " + table)).rows[0].n, 0, table);
  }
  const { rows } = await db.query(`
    select count(*)::int as plans from public.commercial_plan_catalog p
    join public.site_template_registry t using (template_id)
    join public.site_template_schema_registry s using (template_id,template_version,content_schema_version)
    where t.template_id='tpl_skillbridge_education_v1' and t.publication_status='published' and p.is_active
  `);
  assert.ok(rows[0].plans > 0, "No ClassLink plans on fresh install");
  console.log("PASS empty staging bootstrap with ClassLink plans and no customer data");
} finally {
  await db.close();
}
