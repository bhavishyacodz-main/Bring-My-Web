import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// This is a conservative lexical gate, not a SQL parser or a substitute for
// migration review, fresh replay, RLS tests, and backup/restore verification.
const forbidden = /^\s*(?:DROP\s+(?:TABLE|COLUMN|SCHEMA)\b|TRUNCATE\b)|^\s*ALTER\s+TABLE\b[^;]*\bDROP\s+COLUMN\b/im;
const replacement = /^\s*DROP\s+(?:FUNCTION|POLICY)\b/im;
const sha256 = (sql) => createHash("sha256").update(sql).digest("hex");

export function inspectMigrationHistory(migrations, baseline) {
  const errors = [];
  const entries = Object.entries(migrations);
  if (!entries.length) errors.push("No migrations found");
  for (const [file, expectedHash] of Object.entries(baseline)) {
    if (!Object.hasOwn(migrations, file) || sha256(migrations[file]) !== expectedHash) {
      errors.push(`${file}: historical replacement migration is missing or altered`);
    }
  }
  for (const [file, sql] of entries) {
    if (!sql.trim()) errors.push(`${file}: empty migration`);
    if (forbidden.test(sql)) errors.push(`${file}: destructive table, column, schema or truncate statement requires separate review`);
    if (replacement.test(sql) && !Object.hasOwn(baseline, file)) {
      errors.push(`${file}: unreviewed function or policy replacement`);
    }
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = "supabase/migrations";
  const migrations = Object.fromEntries(readdirSync(directory).filter((file) => file.endsWith(".sql"))
    .map((file) => [file, readFileSync(`${directory}/${file}`, "utf8")]));
  const baseline = JSON.parse(readFileSync("supabase/tests/historical-policy-function-replacements.json", "utf8"));
  const errors = inspectMigrationHistory(migrations, baseline);
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`Verified ${Object.keys(migrations).length} migrations and ${Object.keys(baseline).length} immutable historical replacements`);
  }
}
