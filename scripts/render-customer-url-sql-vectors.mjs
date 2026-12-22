import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixturePath = resolve(root, "tests/fixtures/customer-url-v1.json");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));

if (fixture.contract !== "bringmyweb.customer-url" || fixture.version !== 1 || !Array.isArray(fixture.accepted)) {
  throw new Error("Unsupported customer URL contract fixture.");
}

const sqlString = (value) => "'" + String(value).replace(/'/g, "''") + "'";
const rows = fixture.accepted.map((vector, index) =>
  "    (" + (index + 1) + ", " + sqlString(vector.name) + ", " +
  sqlString(vector.value) + ", " + (vector.valid ? "true" : "false") + ")"
);

process.stdout.write([
  "-- Generated from tests/fixtures/customer-url-v1.json; do not hand-edit vectors.",
  "DO $customer_url_contract$",
  "DECLARE",
  "  mismatches text;",
  "BEGIN",
  "  SELECT string_agg(v.name, ', ' ORDER BY v.ordinal)",
  "  INTO mismatches",
  "  FROM (VALUES",
  rows.join(",\n"),
  "  ) AS v(ordinal, name, value, expected)",
  "  WHERE public.is_safe_customer_url(v.value) IS DISTINCT FROM v.expected;",
  "  IF mismatches IS NOT NULL THEN",
  "    RAISE EXCEPTION 'Customer URL contract v1 mismatches: %', mismatches;",
  "  END IF;",
  "END",
  "$customer_url_contract$;",
  ""
].join("\n"));
