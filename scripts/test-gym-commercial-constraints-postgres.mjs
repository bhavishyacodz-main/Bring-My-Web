// Exercise the actual commercial snapshot constraints from the Gym in-app alignment migration.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  new URL("../supabase/migrations/20261223210000_align_gym_commercial_enquiry_constraints.sql", import.meta.url),
  "utf8",
);
const readinessStart = migration.indexOf("CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status()");
assert.ok(readinessStart > 0, "commercial readiness wrapper must follow the snapshot constraints");
const constraintMigration = migration.slice(0, readinessStart);
const db = await PGlite.create({ dataDir: "memory://" });

try {
  await db.exec(`
    CREATE TABLE public.billing_orders (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      storage_limit_mb integer NOT NULL,
      traffic_gb_per_30_days integer NOT NULL,
      enquiries_per_30_days integer,
      enquiries_mode text NOT NULL,
      support_tier text NOT NULL,
      CONSTRAINT billing_orders_plan_snapshot_check CHECK (
        storage_limit_mb > 0
        AND traffic_gb_per_30_days > 0
        AND enquiries_mode IN ('limited','whatsapp-based')
        AND support_tier IN ('standard','priority')
      )
    );

    CREATE TABLE public.site_publish_entitlements (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      source text NOT NULL,
      plan_template_id text,
      plan_duration_days integer,
      price_paid_inr integer,
      storage_limit_mb integer,
      traffic_gb_per_30_days integer,
      products_or_services_limit integer,
      courses_limit integer,
      faculty_limit integer,
      vehicles_limit integer,
      drivers_limit integer,
      enquiries_per_30_days integer,
      enquiries_mode text,
      booking_requests_per_30_days integer,
      support_tier text,
      CONSTRAINT site_publish_entitlements_commercial_snapshot_check CHECK (
        (source='complimentary' AND enquiries_mode IS NULL)
        OR (source='payment' AND enquiries_mode IN ('limited','whatsapp-based'))
      )
    );
  `);

  await db.exec(constraintMigration);

  await db.query(
    "INSERT INTO public.billing_orders(storage_limit_mb,traffic_gb_per_30_days,enquiries_per_30_days,enquiries_mode,support_tier) VALUES (100,5,NULL,'in-app','standard')",
  );
  await db.query(
    "INSERT INTO public.billing_orders(storage_limit_mb,traffic_gb_per_30_days,enquiries_per_30_days,enquiries_mode,support_tier) VALUES (100,5,500,'limited','standard')",
  );
  await db.query(
    "INSERT INTO public.billing_orders(storage_limit_mb,traffic_gb_per_30_days,enquiries_per_30_days,enquiries_mode,support_tier) VALUES (100,5,NULL,'whatsapp-based','standard')",
  );
  await assert.rejects(
    () => db.query("INSERT INTO public.billing_orders(storage_limit_mb,traffic_gb_per_30_days,enquiries_per_30_days,enquiries_mode,support_tier) VALUES (100,5,10,'in-app','standard')"),
    /check constraint/i, "in-app enquiries must not carry a monthly cap",
  );

  await db.query(`
    INSERT INTO public.site_publish_entitlements(
      source,plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb,
      traffic_gb_per_30_days,products_or_services_limit,enquiries_per_30_days,
      enquiries_mode,booking_requests_per_30_days,support_tier
    ) VALUES (
      'payment','tpl_gym_membership_manager_v1',30,299,100,5,50,NULL,
      'in-app',NULL,'standard'
    )
  `);
  await db.query(`
    INSERT INTO public.site_publish_entitlements(
      source,plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb,
      traffic_gb_per_30_days,enquiries_per_30_days,enquiries_mode,support_tier
    ) VALUES (
      'payment','tpl_biostudio_v1',30,299,100,5,500,'limited','standard'
    )
  `);
  await db.query(`
    INSERT INTO public.site_publish_entitlements(source)
    VALUES ('complimentary')
  `);
  await assert.rejects(
    () => db.query(`
      INSERT INTO public.site_publish_entitlements(
        source,plan_template_id,plan_duration_days,price_paid_inr,storage_limit_mb,
        traffic_gb_per_30_days,products_or_services_limit,enquiries_per_30_days,
        enquiries_mode,support_tier
      ) VALUES (
        'payment','tpl_gym_membership_manager_v1',30,299,100,5,50,10,
        'in-app','standard'
      )
    `),
    /check constraint/i, "in-app entitlement snapshots must not carry a monthly cap",
  );

  const orders = await db.query("SELECT count(*)::integer AS count FROM public.billing_orders");
  const entitlements = await db.query("SELECT count(*)::integer AS count FROM public.site_publish_entitlements");
  assert.equal(orders.rows[0].count, 3);
  assert.equal(entitlements.rows[0].count, 3);
  console.log("PASS Gym in-app, limited and complimentary commercial snapshot constraints");
} finally {
  await db.close();
}
