// Offline preview only. The hosted migration ledger remains authoritative.
import { execFileSync } from "node:child_process";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const base = "origin/editing-plus-web-betterment";
const dir = "supabase/migrations";
const versions = new Set();
const filenames = git("ls-tree", "-r", "--name-only", "HEAD", "--", dir).split("\n");
for (const name of filenames) {
  const version = /^supabase\/migrations\/(\d{14})_.*\.sql$/.exec(name)?.[1];
  if (!version || versions.has(version)) throw Error("Invalid or duplicate version in " + name);
  versions.add(version);
}
const changes = git("diff", "--no-renames", "--name-status", base, "HEAD", "--", dir);
console.log("Comparing committed files", git("rev-parse", "--short", base), "→", git("rev-parse", "--short", "HEAD"));
console.log(changes || "No migration file changes.");
if (changes && changes.split("\n").some(line => !line.startsWith("A\t"))) {
  throw Error("Published migrations changed. Restore them and use an additional migration.");
}
console.log("Check each version against production history before applying. Skip versions already recorded.");
