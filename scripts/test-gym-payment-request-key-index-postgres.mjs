// Disposable PGlite contract for the Gym payment request-key owner FK index.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261225188000_gym_payment_request_keys_owner_fk_index.sql", import.meta.url), "utf8");
const db = await PGlite.create({ dataDir: "memory://" });

try {
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.gym_payment_request_keys (
      site_id uuid NOT NULL,
      owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      fingerprint text NOT NULL,
      idempotency_key uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (site_id, owner_id, fingerprint),
      UNIQUE (site_id, owner_id, idempotency_key)
    );
  `);
  await db.exec(migration);
  const indexes = await db.query("SELECT indexname, indexdef FROM pg_catalog.pg_indexes WHERE schemaname='public' AND tablename='gym_payment_request_keys' ORDER BY indexname");
  const ownerIndex = indexes.rows.find((row) => row.indexname === "gym_payment_request_keys_owner_id_fk_idx");
  assert.ok(ownerIndex, "the owner foreign key must have a dedicated supporting index");
  assert.match(ownerIndex.indexdef, /USING btree \(owner_id\)/i);
  await db.exec(migration);
  const afterRepeat = await db.query("SELECT count(*)::integer AS count FROM pg_catalog.pg_indexes WHERE schemaname='public' AND tablename='gym_payment_request_keys' AND indexname='gym_payment_request_keys_owner_id_fk_idx'");
  assert.equal(afterRepeat.rows[0].count, 1, "migration replay must remain idempotent");
  console.log("PASS Gym payment request-key owner FK index and idempotent replay");
} finally {
  await db.close();
}
