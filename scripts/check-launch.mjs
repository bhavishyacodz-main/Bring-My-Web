import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function migrationVersions(files) {
  const versions = new Map();
  for (const file of files.filter((name) => name.endsWith(".sql")).sort()) {
    const match = /^(\d{14})_[a-z0-9_]+\.sql$/.exec(file);
    if (!match || versions.has(match[1])) throw Error("Invalid or duplicate migration filename: " + file);
    versions.set(match[1], file);
  }
  if (!versions.size) throw Error("No migrations found");
  return versions;
}

export function compareLedger(files, ledger) {
  const local = migrationVersions(files);
  if (!Array.isArray(ledger) || ledger.some((row) => !/^\d{14}$/.test(row.version))) {
    throw Error("Expected a read-only migration ledger array with 14-digit versions");
  }
  const remote = new Set(ledger.map((row) => row.version));
  if (remote.size !== ledger.length) throw Error("Duplicate hosted migration version");
  return {
    pending: [...local].filter(([version]) => !remote.has(version)).map(([, filename]) => filename),
    hostedOnly: [...remote].filter((version) => !local.has(version)),
    nameMismatches: ledger.filter((row) => local.has(row.version) && typeof row.name === "string" &&
      row.name.replace(new RegExp("^" + row.version + "_"), "") !== local.get(row.version).slice(15, -4)).map((row) => row.version),
  };
}

export function gateExit(results, dirty) {
  if (results.some((row) => row.status === "FAIL")) return 1;
  return dirty || results.some((row) => row.status === "SKIP") ? 2 : 0;
}

// Never inherit secrets, hosted URLs, database URLs, or arbitrary NODE_OPTIONS.
// Next can also load .env files, so refuse them before starting any child.
export function isolatedEnvironment(source = process.env) {
  const safe = {};
  for (const key of ["PATH", "HOME", "USERPROFILE", "SystemRoot", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "TERM", "ANDROID_ROOT", "ANDROID_DATA", "PREFIX", "PLAYWRIGHT_BROWSERS_PATH", "LOCAL_CHROMIUM"]) {
    if (source[key] !== undefined) safe[key] = source[key];
  }
  return { ...safe, CI: "1", NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_launch_fixture",
    APP_URL: "http://localhost:3000", RAZORPAY_MODE: "test",
    BILLING_LIVE_COMMERCIAL_APPROVED: "false", BMW_RUN_BROWSER: "0", BMW_RUN_INTEGRATION: "0",
    BMW_CHECK_ALL_CORE_ONLY: "1" };
}

export function localEnvFiles(names) {
  return names.filter((name) => /^\.env(?:\..+)?$/.test(name) && name !== ".env.example");
}

export function main(args = process.argv.slice(2)) {
  const flags = new Set(args);
  const ledgerArg = args.find((arg) => arg.startsWith("--ledger="));
  const signoffArg = args.find((arg) => arg.startsWith("--signoff="));
  if (args.some((arg) => arg !== "--local" && arg !== "--termux" && !arg.startsWith("--ledger=") && !arg.startsWith("--signoff="))) {
    throw Error("Usage: npm run check:launch -- [--local] [--termux] [--ledger=path] [--signoff=path]");
  }
  const initial = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  const sha = initial.status === 0 ? initial.stdout.trim() : null;
  const state = spawnSync("git", ["status", "--porcelain"], { encoding: "utf8" });
  const dirty = !sha || state.status !== 0 || Boolean(state.stdout.trim());
  const started = new Date().toISOString();
  const directory = resolve("launch-evidence", started.replace(/[:.]/g, "-"));
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const results = [];
  const env = isolatedEnvironment();
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const android = process.platform === "android" || flags.has("--termux");
  function record(name, status, detail, extra = {}) {
    results.push({ name, status, detail, ...extra });
    console.log(status + " " + name + " — " + detail);
  }
  function run(name, command, commandArgs, { timeout = 30 * 60_000, skipCode, childEnv = env } = {}) {
    const begin = Date.now();
    const result = spawnSync(command, commandArgs, { env: childEnv, encoding: "utf8", timeout,
      maxBuffer: 32 * 1024 * 1024, shell: false });
    const file = String(results.length + 1).padStart(2, "0") + ".log";
    writeFileSync(resolve(directory, file), [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n"), { mode: 0o600 });
    const status = result.status === skipCode && skipCode !== undefined ? "SKIP" :
      result.status === 0 && !result.error ? "PASS" : "FAIL";
    record(name, status, status === "SKIP" ? "Unsupported or unavailable prerequisite" :
      result.error?.message ?? ("exit " + result.status), { log: file, durationMs: Date.now() - begin, exitCode: result.status });
    return status;
  }
  try {
    const unsafe = localEnvFiles(readdirSync("."));
    if (unsafe.length) {
      record("Isolation preflight", "FAIL", "Move local environment files out of this disposable checkout: " + unsafe.join(", "));
    } else {
      record("Isolation preflight", "PASS", "Allowlisted child environment; no local .env files");
      const files = readdirSync("supabase/migrations");
      try {
        const versions = migrationVersions(files);
        for (const file of versions.values()) {
          if (!readFileSync(resolve("supabase/migrations", file), "utf8").trim()) throw Error("Empty migration: " + file);
        }
        record("Migration inventory", "PASS", versions.size + " unique, ordered, nonempty SQL files");
        if (!ledgerArg) record("Hosted migration parity", "SKIP", "Supply a current read-only ledger JSON with --ledger=path");
        else {
          const input = JSON.parse(readFileSync(ledgerArg.slice(9), "utf8"));
          const diff = compareLedger(files, input.migrations ?? input);
          record("Hosted migration parity", diff.pending.length || diff.hostedOnly.length || diff.nameMismatches.length ? "FAIL" : "PASS",
            JSON.stringify(diff));
        }
      } catch (error) { record("Migration inventory / ledger", "FAIL", error.message); }
      run("Launch gate contract tests", process.execPath, ["--test", "tests/check-launch.test.mjs"]);
      run("Core quality, PGlite migration and commercial contracts", npm, ["run", "check:all"]);
      run("Full migration launch RLS (PGlite)", process.execPath, ["tests/launch-rls.postgres.mjs"]);
      run("Payment failure and recovery simulation", npm, ["test", "--",
        "tests/billing-orders-route.test.ts", "tests/billing-webhook-route.test.ts",
        "tests/billing-order-verification-route.test.ts", "tests/billing-reconciliation-route.test.ts",
        "tests/billing-refunds-route.test.ts", "tests/razorpay.test.ts"]);
      run("Runtime dependency vulnerability audit", npm, ["audit", "--omit=dev", "--audit-level=high"], { timeout: 120_000 });
      if (android) {
        record("Docker PostgreSQL fresh migration and RLS", "SKIP", "Termux/Android: run on desktop/server Docker");
        record("Local Supabase and authenticated Playwright journeys", "SKIP", "Termux/Android: run on desktop/server Docker");
        record("Playwright public previews", "SKIP", "Termux/Android: browser unsupported");
      } else {
        run("Docker PostgreSQL fresh migration and RLS", process.execPath, ["scripts/check-launch-docker.mjs"], { skipCode: 78 });
        const browser = spawnSync(process.execPath, ["--input-type=module", "-e",
          "import { chromium } from '@playwright/test'; import { existsSync } from 'node:fs'; process.exit(existsSync(process.env.LOCAL_CHROMIUM || chromium.executablePath()) ? 0 : 78)"], { env, encoding: "utf8" });
        const browserAvailable = browser.status === 0;
        if (flags.has("--local") && browserAvailable) {
          run("Local Supabase and authenticated Playwright journeys", process.execPath, ["scripts/check-launch-supabase.mjs"], { skipCode: 78, timeout: 60 * 60_000 });
        } else record("Local Supabase and authenticated Playwright journeys", "SKIP", browserAvailable ? "Use --local for disposable Docker, Supabase and browser acceptance" : "Install Playwright Chromium or set LOCAL_CHROMIUM");
        if (!browserAvailable) record("Playwright public previews", "SKIP", "Install Playwright Chromium or set LOCAL_CHROMIUM");
        else run("Playwright public previews", process.execPath, ["tests/template-previews.browser.mjs"]);
      }
    }
  } catch (error) {
    record("Launch runner", "FAIL", error.message);
  }
  // External checks cannot be established by mocked, local or database tests.
  const requiredSignoffs = ["oauth", "backupRestore", "hosting", "policies", "testModePayments", "customerJourneys", "securityReview"];
  if (!signoffArg) {
    record("External commercial sign-off", "SKIP", "Owner must separately verify OAuth, restore, hosting, policies, Test Mode payments, customer journeys and security per release runbook");
  } else {
    try {
      const signoff = JSON.parse(readFileSync(signoffArg.slice(10), "utf8"));
      if (!sha || signoff.sha !== sha || !signoff.approvedBy || requiredSignoffs.some((key) =>
        typeof signoff.evidence?.[key] !== "string" || !signoff.evidence[key].trim())) {
        throw Error("Sign-off must identify exact commit SHA, approver and evidence references for every required item");
      }
      record("External commercial sign-off", "PASS", "Owner-supplied evidence references present (not independently verified by this runner)");
    } catch (error) { record("External commercial sign-off", "FAIL", error.message); }
  }
  const counts = Object.fromEntries(["PASS", "FAIL", "SKIP"].map((status) => [status, results.filter((row) => row.status === status).length]));
  const code = gateExit(results, dirty);
  writeFileSync(resolve(directory, "report.json"), JSON.stringify({
    sha, dirty, started, finished: new Date().toISOString(), platform: process.platform,
    node: process.version, counts, exitCode: code, launchReady: code === 0, results,
  }, null, 2) + "\n", { mode: 0o600 });
  console.log(JSON.stringify(counts), "SHA:", sha ?? "unavailable", "dirty:", dirty, "Evidence:", directory);
  return code;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main();
