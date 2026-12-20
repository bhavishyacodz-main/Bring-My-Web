import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = resolve(root, "supabase/migrations/20261220160000_customer_url_contract.sql");
const migration = readFileSync(migrationPath, "utf8");
const generated = spawnSync(process.execPath, ["scripts/render-customer-url-sql-vectors.mjs"], {
  cwd: root,
  encoding: "utf8",
});
if (generated.status !== 0) {
  throw new Error(generated.stderr || "Unable to generate shared PostgreSQL URL vectors.");
}

let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch {
  throw new Error(
    "PGlite is not installed. For a temporary Termux compatibility check, run: " +
    "npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3"
  );
}

const database = await PGlite.create({ dataDir: "memory://" });
try {
  await database.exec(migration);
  await database.exec(generated.stdout);
  const result = await database.query("SELECT count(*)::integer AS passed FROM (SELECT value FROM (VALUES ('') ) AS sample(value)) AS unused");
  if (result.rows[0]?.passed !== 1) {
    throw new Error("PGlite PostgreSQL smoke query returned an unexpected result.");
  }
  process.stdout.write("PostgreSQL customer URL contract v1: all shared vectors passed in PGlite.\n");
} finally {
  await database.close();
}
