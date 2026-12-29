import { createHash } from "node:crypto";
import { readdir, readFile, lstat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import ts from "typescript";

const root = process.cwd();
const requiredRoots = ["src", "scripts", "tests", "supabase", "public", ".github", "."];
const ignoredDirectories = new Set(["node_modules", ".git", ".next", ".next-template-preview", ".next-rental-test", "coverage", "dist", "build", "out", ".vercel"]);
const textExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".json", ".css", ".scss", ".sql", ".yml", ".yaml", ".mjs", ".cjs", ".md", ".html"]);
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"]);
const binaryExtensions = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico", ".svg", ".woff", ".woff2", ".ttf", ".otf"]);
const errors = [];
const warnings = [];
const files = [];
const contents = new Map();
const absolute = (file) => path.resolve(root, file);
const relative = (file) => path.relative(root, file).split(path.sep).join("/");
const report = { generatedAt: new Date().toISOString(), errors, warnings, filesScanned: 0, sourceFilesScanned: 0, duplicateGroups: [], dependencyCandidates: [], unreachableCandidates: [], dynamicImports: [] };

async function walk(directory) {
  const full = absolute(directory);
  let entries;
  try { entries = await readdir(full, { withFileTypes: true }); }
  catch (error) {
    if (error?.code === "ENOENT" && requiredRoots.includes(directory) && directory !== ".") {
      errors.push("Required scan directory is missing: " + directory);
      return;
    }
    if (error?.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.name === "." || entry.name === "..") continue;
    const file = path.posix.join(directory.replaceAll(path.sep, "/"), entry.name);
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) await walk(file);
      continue;
    }
    if (entry.isSymbolicLink()) {
      let target;
      try { target = await lstat(absolute(file)); } catch { target = null; }
      warnings.push("Symbolic link not traversed (review target explicitly): " + file + (target ? "" : " [unresolved]"));
      continue;
    }
    if (entry.isFile()) files.push(file);
  }
}

await walk(".");
for (const file of files) {
  const extension = path.posix.extname(file).toLowerCase();
  if (!textExtensions.has(extension)) continue;
  try { contents.set(file, await readFile(absolute(file), "utf8")); }
  catch (error) { errors.push("Cannot read text file " + file + ": " + error.message); }
}
report.filesScanned = files.length;
report.sourceFilesScanned = files.filter((file) => sourceExtensions.has(path.posix.extname(file).toLowerCase())).length;

const manifestText = contents.get("package.json");
if (!manifestText) errors.push("Required package.json is missing or unreadable.");
let manifest = {};
try { manifest = JSON.parse(manifestText ?? "{}"); } catch (error) { errors.push("Invalid package.json: " + error.message); }
const tsconfigText = contents.get("tsconfig.json");
let compilerOptions = { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true, jsx: ts.JsxEmit.Preserve };
if (tsconfigText) {
  try {
    const config = ts.parseConfigFileTextToJson(absolute("tsconfig.json"), tsconfigText);
    if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
    compilerOptions = { ...compilerOptions, ...ts.convertCompilerOptionsFromJson(config.config.compilerOptions ?? {}, root).options };
  } catch (error) { errors.push("Cannot interpret tsconfig.json: " + error.message); }
}

const graph = new Map();
const productionImports = new Set();
const developmentImports = new Set();
const scriptImports = new Set();
const dynamicImports = [];
const sourceFiles = files.filter((file) => sourceExtensions.has(path.posix.extname(file).toLowerCase()) && contents.has(file));
const sourceSet = new Set(sourceFiles);
const fileSet = new Set(files);
for (const file of sourceFiles) {
  const source = contents.get(file);
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : file.endsWith(".jsx") ? ts.ScriptKind.JSX : file.endsWith(".js") || file.endsWith(".mjs") || file.endsWith(".cjs") ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const edges = new Set();
  const addSpecifier = (specifier) => {
    if (/\.(css|scss)$/.test(specifier)) {
      const candidate = specifier.startsWith("@/") ? path.posix.join("src", specifier.slice(2)) : path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
      if (!fileSet.has(candidate)) errors.push("Unresolved stylesheet import: " + file + " -> " + specifier);
      return;
    }
    const resolved = ts.resolveModuleName(specifier, absolute(file), compilerOptions, ts.sys).resolvedModule?.resolvedFileName;
    if (!resolved) {
      if (specifier.startsWith(".") || specifier.startsWith("@/")) errors.push("Unresolved local module: " + file + " -> " + specifier);
      return;
    }
    const target = relative(resolved);
    if (sourceSet.has(target)) edges.add(target);
  };
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) addSpecifier(node.moduleSpecifier.text);
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        if (node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0])) addSpecifier(node.arguments[0].text);
        else dynamicImports.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, expression: node.getText(sf).slice(0, 180) });
      } else if (node.expression.kind === ts.SyntaxKind.Identifier && node.expression.text === "require" && node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0])) {
        addSpecifier(node.arguments[0].text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  graph.set(file, edges);
  const bucket = file.startsWith("tests/") || file.includes(".test.") || file.includes(".spec.") ? developmentImports : file.startsWith("scripts/") || file.startsWith(".github/") ? scriptImports : productionImports;
  for (const edge of edges) bucket.add(edge);
  const moduleRefs = [];
  const collectRefs = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) moduleRefs.push(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) moduleRefs.push(node.arguments[0].text);
    ts.forEachChild(node, collectRefs);
  };
  collectRefs(sf);
  for (const specifier of moduleRefs) {
    const packageName = specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];
    if (packageName && !specifier.startsWith(".") && !specifier.startsWith("/") && !specifier.startsWith("@/")) bucket.add("pkg:" + packageName);
  }
}

for (const [label, deps, used] of [
  ["production", manifest.dependencies ?? {}, productionImports],
  ["development", manifest.devDependencies ?? {}, new Set([...developmentImports, ...scriptImports])],
]) {
  for (const name of Object.keys(deps)) {
    if (label === "production" && ["next", "react", "react-dom"].includes(name)) continue;
    if (!used.has("pkg:" + name)) {
      const item = { dependency: name, scope: label };
      report.dependencyCandidates.push(item);
      warnings.push("Potentially unused " + label + " dependency (review config, CLI, postinstall and dynamic usage): " + name);
    }
  }
}

const entryPattern = /(^|\/)(page|layout|route|template|default|loading|error|not-found|global-error|middleware|robots|sitemap|manifest|opengraph-image|twitter-image|icon|apple-icon)\.(tsx?|jsx?|mjs|js)$/;
const entryPoints = sourceFiles.filter((file) => file.startsWith("src/app/") && entryPattern.test(file));
for (const file of ["src/proxy.ts", "src/middleware.ts"]) if (sourceSet.has(file)) entryPoints.push(file);
for (const file of ["next.config.ts", "next.config.js", "next.config.mjs", "eslint.config.mjs", "postcss.config.mjs", "vitest.config.ts"]) if (sourceSet.has(file)) entryPoints.push(file);
for (const file of sourceFiles.filter((item) => item.startsWith("scripts/") || item.startsWith("tests/") || /\.(test|spec)\.[jt]sx?$/.test(item))) entryPoints.push(file);
const reachable = new Set();
const visitReachable = (file) => {
  if (reachable.has(file)) return;
  reachable.add(file);
  for (const target of graph.get(file) ?? []) visitReachable(target);
};
for (const entry of entryPoints) visitReachable(entry);
for (const file of sourceFiles.filter((item) => item.startsWith("src/"))) {
  if (file.endsWith(".d.ts")) continue;
  if (!reachable.has(file)) {
    report.unreachableCandidates.push(file);
    warnings.push("Unreachable source candidate (verify dynamic registries, framework conventions and external consumers): " + file);
  }
}
report.dynamicImports = dynamicImports;
for (const item of dynamicImports) warnings.push("Computed dynamic import requires manual registry review: " + item.file + ":" + item.line);

// Check CSS imports and local asset URLs separately; TypeScript does not resolve stylesheets.
for (const [file, source] of contents) {
  if (!/\.(css|scss)$/.test(file)) continue;
  const refs = [...source.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']\s*\)?/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(data:|https?:|#|\/\/)/i.test(ref)) continue;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), ref.split(/[?#]/)[0]));
    if (!fileSet.has(target)) errors.push("Missing local CSS import: " + file + " -> " + ref);
  }
}

const normalizedGroups = new Map();
for (const file of sourceFiles) {
  const source = contents.get(file);
  const normalized = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/\s+/g, " ").trim();
  if (normalized.length < 100) continue;
  const digest = createHash("sha256").update(normalized).digest("hex");
  const group = normalizedGroups.get(digest) ?? [];
  group.push(file);
  normalizedGroups.set(digest, group);
}
for (const group of normalizedGroups.values()) if (group.length > 1) {
  report.duplicateGroups.push({ kind: "normalized-source", files: group });
  warnings.push("Potential normalized duplicate source: " + group.join(", "));
}
const binaryGroups = new Map();
for (const file of files.filter((item) => binaryExtensions.has(path.posix.extname(item).toLowerCase()))) {
  try {
    const digest = createHash("sha256").update(await readFile(absolute(file))).digest("hex");
    const group = binaryGroups.get(digest) ?? [];
    group.push(file);
    binaryGroups.set(digest, group);
  } catch (error) { errors.push("Cannot hash asset " + file + ": " + error.message); }
}
for (const group of binaryGroups.values()) if (group.length > 1) {
  report.duplicateGroups.push({ kind: "identical-binary", files: group });
  warnings.push("Identical binary assets: " + group.join(", "));
}

// Applied historical versions are immutable: never rename or delete these migration files.
const legacyAppliedVersions = new Set(["20261222006000", "20261222007000", "20261222008000", "20261222009000", "20261222016000", "20261222017000", "20261222018000", "20261222019000", "20261222026000", "20261222028000", "20261222036000", "20261222037000", "20261222038000"]);
const migrationVersions = new Map();
for (const file of files.filter((item) => item.startsWith("supabase/migrations/") && item.endsWith(".sql"))) {
  const match = /^(\d{14})_.+\.sql$/.exec(path.posix.basename(file));
  if (!match) { errors.push("Migration filename must start with a 14-digit version: " + file); continue; }
  const version = match[1];
  const [year, month, day, hour, minute, second] = [version.slice(0,4), version.slice(4,6), version.slice(6,8), version.slice(8,10), version.slice(10,12), version.slice(12,14)].map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && hour < 24 && minute < 60 && second < 60;
  if (!valid) {
    if (legacyAppliedVersions.has(version)) warnings.push("Historical applied migration version (do not rename): " + file);
    else errors.push("Invalid migration timestamp: " + file);
  }
  const group = migrationVersions.get(version) ?? [];
  group.push(file);
  migrationVersions.set(version, group);
}
for (const [version, group] of migrationVersions) if (group.length > 1) errors.push("Duplicate migration version " + version + ": " + group.join(", "));

for (const file of files.filter((item) => item.endsWith(".json") && contents.has(item))) {
  try { JSON.parse(contents.get(file)); } catch (error) { errors.push("Invalid JSON " + file + ": " + error.message); }
}
const jsonFlag = process.argv.indexOf("--json");
if (jsonFlag !== -1) {
  const output = process.argv[jsonFlag + 1] && !process.argv[jsonFlag + 1].startsWith("--") ? process.argv[jsonFlag + 1] : "dead-code-report.json";
  const serialized = JSON.stringify(report, null, 2) + "\n";
  await (await import("node:fs/promises")).writeFile(absolute(output), serialized);
  process.stdout.write("Machine-readable report written to " + output + "\n");
}
for (const error of errors) process.stderr.write("ERROR " + error + "\n");
for (const warning of warnings) process.stdout.write("REVIEW " + warning + "\n");
process.stdout.write("\nDead-code structural audit: " + errors.length + " error(s), " + warnings.length + " review candidate(s); " + report.filesScanned + " files scanned.\n");
if (errors.length) process.exitCode = 1;
