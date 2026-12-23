import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const roots = ["src", "scripts", "tests", "supabase", "public"];
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".css", ".sql"]);
const resolveExtensions = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css"];
const errors = [];
const warnings = [];
const files = [];

async function walk(relativeDirectory) {
  let entries;
  try { entries = await readdir(path.join(root, relativeDirectory), { withFileTypes: true }); }
  catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (["node_modules", ".next", "coverage", "dist", "build", ".git"].includes(entry.name)) continue;
    const relative = path.posix.join(relativeDirectory.replaceAll(path.sep, "/"), entry.name);
    if (entry.isDirectory()) await walk(relative);
    else if (entry.isFile()) files.push(relative);
  }
}

for (const directory of roots) await walk(directory);
const contents = new Map();
for (const file of files) {
  try { contents.set(file, await readFile(path.join(root, file), "utf8")); }
  catch (error) { errors.push("Cannot read " + file + ": " + error.message); }
}

const packageManifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const sourceCorpus = [...contents.values()].join("\n");
for (const dependency of Object.keys(packageManifest.dependencies ?? {})) {
  if (!sourceCorpus.includes(dependency)) {
    warnings.push("Potentially unused production dependency (review config and dynamic loading): " + dependency);
  }
}

function resolveLocalImport(importer, specifier) {
  if (specifier.startsWith("@/")) return resolveCandidate("src/" + specifier.slice(2));
  if (specifier.startsWith("~/")) return resolveCandidate("src/" + specifier.slice(2));
  if (specifier.startsWith(".")) return resolveCandidate(path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier)));
  return null;
}

function resolveCandidate(candidate) {
  const normalized = path.posix.normalize(candidate);
  const possibilities = [normalized];
  const extension = path.posix.extname(normalized);
  if (extension) {
    const stem = normalized.slice(0, -extension.length);
    if (extension === ".js") possibilities.push(stem + ".ts", stem + ".tsx", stem + ".jsx");
    if (extension === ".jsx") possibilities.push(stem + ".tsx");
  } else {
    for (const suffix of resolveExtensions) possibilities.push(normalized + suffix);
    for (const suffix of resolveExtensions) possibilities.push(path.posix.join(normalized, "index" + suffix));
  }
  return possibilities.find((candidatePath) => contents.has(candidatePath)) ?? null;
}

const inbound = new Map(files.map((file) => [file, new Set()]));
const importPatterns = [
  /\b(?:import|export)\s+(?:type\s+)?(?:[^"'();]*?\s+from\s*)?["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  /@import\s+["']([^"']+)["']/g,
];

for (const [file, source] of contents) {
  const seen = new Set();
  for (const pattern of importPatterns) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (seen.has(specifier)) continue;
      seen.add(specifier);
      const target = resolveLocalImport(file, specifier);
      if (target) inbound.get(target)?.add(file);
      else if (specifier.startsWith(".") || specifier.startsWith("@/") || specifier.startsWith("~/")) {
        errors.push("Missing local import target: " + file + " -> " + specifier);
      }
    }
  }
}

// Hosted migration ledger already records these legacy numeric IDs. Renaming them would replay applied DDL.
const legacyAppliedVersions = new Set(["20261222006000", "20261222007000", "20261222008000", "20261222009000", "20261222016000", "20261222017000", "20261222018000", "20261222019000", "20261222026000", "20261222028000", "20261222036000", "20261222037000", "20261222038000"]);
const migrationVersions = new Map();
for (const file of files.filter((item) => item.startsWith("supabase/migrations/") && item.endsWith(".sql"))) {
  const name = path.posix.basename(file);
  const match = /^(\d{14})_.+\.sql$/.exec(name);
  if (!match) {
    errors.push("Migration filename must start with a 14-digit version: " + file);
    continue;
  }
  const version = match[1];
  const year = Number(version.slice(0, 4));
  const month = Number(version.slice(4, 6));
  const day = Number(version.slice(6, 8));
  const hour = Number(version.slice(8, 10));
  const minute = Number(version.slice(10, 12));
  const second = Number(version.slice(12, 14));
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && hour < 24 && minute < 60 && second < 60;
  if (!valid) {
    if (legacyAppliedVersions.has(version)) warnings.push("Historical applied migration version (do not rename): " + file);
    else errors.push("Invalid migration timestamp: " + file);
  }
  const versions = migrationVersions.get(version) ?? [];
  versions.push(file);
  migrationVersions.set(version, versions);
}
for (const [version, paths] of migrationVersions) {
  if (paths.length > 1) errors.push("Duplicate migration version " + version + ": " + paths.join(", "));
}

const duplicateGroups = new Map();
for (const file of files.filter((item) => sourceExtensions.has(path.posix.extname(item)))) {
  const source = contents.get(file);
  if (source === undefined) continue;
  const digest = createHash("sha256").update(source).digest("hex");
  const group = duplicateGroups.get(digest) ?? [];
  group.push(file);
  duplicateGroups.set(digest, group);
}
for (const paths of duplicateGroups.values()) {
  if (paths.length > 1) warnings.push("Identical source files: " + paths.join(", "));
}

for (const file of files.filter((item) => item.startsWith("src/") && sourceExtensions.has(path.posix.extname(item)))) {
  if (file.startsWith("src/app/") || file === "src/proxy.ts" || file.endsWith(".d.ts")) continue;
  if ((inbound.get(file)?.size ?? 0) === 0) warnings.push("Potentially unreferenced source file (review dynamic loading and framework conventions): " + file);
}

const exportedNames = new Map();
for (const [file, source] of contents) {
  if (!file.startsWith("src/") || !sourceExtensions.has(path.posix.extname(file))) continue;
  const names = new Set();
  for (const match of source.matchAll(/\bexport\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) names.add(match[1]);
  for (const match of source.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const item of match[1].split(",")) {
      const parts = item.trim().split(/\s+as\s+/);
      const name = (parts[1] ?? parts[0]).trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  for (const name of names) exportedNames.set(file + "::" + name, { file, name });
}
for (const { file, name } of exportedNames.values()) {
  const expression = new RegExp("\\b" + name + "\\b");
  let referencedElsewhere = false;
  for (const [otherFile, source] of contents) {
    if (otherFile !== file && expression.test(source)) { referencedElsewhere = true; break; }
  }
  if (!referencedElsewhere) warnings.push("Potentially unused export (review dynamic access/public API): " + file + " :: " + name);
}

for (const error of errors) process.stderr.write("ERROR " + error + "\n");
for (const warning of warnings) process.stdout.write("REVIEW " + warning + "\n");
process.stdout.write("\nDead-code structural audit: " + errors.length + " error(s), " + warnings.length + " review candidate(s).\n");
if (errors.length) process.exitCode = 1;
