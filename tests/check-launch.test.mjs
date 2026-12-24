import test from "node:test";
import assert from "node:assert/strict";
import { compareLedger, gateExit, isolatedEnvironment, localEnvFiles, migrationVersions } from "../scripts/check-launch.mjs";

test("rejects duplicate, malformed, and missing migration versions", () => {
  assert.throws(() => migrationVersions([]));
  assert.throws(() => migrationVersions(["20261225101010_a.sql", "20261225101010_b.sql"]));
  assert.throws(() => migrationVersions(["migration.sql"]));
});
test("compares both migration directions and reports pending migrations", () => {
  assert.deepEqual(compareLedger(["20261225101010_a.sql", "20261225101011_b.sql"], [
    { version: "20261225101010" }, { version: "20261225101012" },
  ]), { pending: ["20261225101011_b.sql"], hostedOnly: ["20261225101012"], nameMismatches: [] });
  assert.throws(() => compareLedger(["20261225101010_a.sql"], [{ version: "no" }]));
});
test("a failure, skip, or dirty checkout cannot yield release readiness", () => {
  assert.equal(gateExit([{ status: "PASS" }], false), 0);
  assert.equal(gateExit([{ status: "SKIP" }], false), 2);
  assert.equal(gateExit([{ status: "FAIL" }, { status: "SKIP" }], false), 1);
  assert.equal(gateExit([{ status: "PASS" }], true), 2);
});
test("hosted credentials, hooks and dotenv files cannot be inherited", () => {
  const env = isolatedEnvironment({ PATH: "/bin", NEXT_PUBLIC_SUPABASE_URL: "https://prod.example",
    RAZORPAY_KEY_SECRET: "secret", SUPABASE_SERVICE_ROLE_KEY: "secret", NODE_OPTIONS: "--require dangerous" });
  assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
  assert.equal(env.RAZORPAY_KEY_SECRET, undefined);
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(env.NODE_OPTIONS, undefined);
  assert.equal(env.BILLING_LIVE_COMMERCIAL_APPROVED, "false");
  assert.deepEqual(localEnvFiles([".env.local", ".env.production", ".env.example", "package.json"]), [".env.local", ".env.production"]);
});
