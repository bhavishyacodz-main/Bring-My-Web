import { spawn } from "node:child_process";

const results = [];
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

async function run(name, command, args, { skipCode } = {}) {
  process.stdout.write("\n=== " + name + " ===\n");
  const result = await new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit", env: process.env, shell: false });
    child.once("error", (error) => resolve({ code: 1, error }));
    child.once("close", (code, signal) => resolve({ code: code ?? 1, signal }));
  });
  const skipped = Number.isInteger(skipCode) && result.code === skipCode;
  const status = skipped ? "SKIP" : result.code === 0 ? "PASS" : "FAIL";
  results.push({ name, status, ...(skipped ? { reason: "The integration script exited with its documented unsupported-environment code." } : {}), code: result.code, ...(result.signal ? { signal: result.signal } : {}), ...(result.error ? { error: result.error } : {}) });
  process.stdout.write(status + " " + name + (skipped ? " — unsupported environment" : "") + "\n");
}

function skip(name, reason) {
  results.push({ name, status: "SKIP", reason });
  process.stdout.write("SKIP " + name + " — " + reason + "\n");
}

const core = [
  ["TypeScript", npm, ["run", "typecheck"]],
  ["Unit and component tests", npm, ["test"]],
  ["ESLint", npm, ["run", "lint"]],
  ["Dead-code and migration structural audit", npm, ["run", "check:dead-code"]],
  ["Local test safety", npm, ["run", "test:local-safety"]],
  ["Next WASM patch contract", npm, ["run", "test:next-wasm-code-frame-patch"]],
  ["Next WASM code-frame check", npm, ["run", "test:next-wasm-code-frame"]],
  ["Integration/browser script syntax", process.execPath, ["--check", "tests/local-auth.integration.mjs"]],
  ["Local media script syntax", process.execPath, ["--check", "tests/local-media.integration.mjs"]],
  ["Browser preview script syntax", process.execPath, ["--check", "tests/template-previews.browser.mjs"]],
  ["Rental browser script syntax", process.execPath, ["--check", "tests/rentals/preview.browser.mjs"]],
  ["Rental operations browser script syntax", process.execPath, ["--check", "tests/rentals/operations.browser.mjs"]],
  ["Consolidated runner syntax", process.execPath, ["--check", "scripts/check-all.mjs"]],
  ["Pre-paint theme bootstrap syntax", process.execPath, ["--check", "public/theme-bootstrap.js"]],
  ["Enquiry contract script syntax", process.execPath, ["--check", "scripts/test-site-enquiries-postgres.mjs"]],
  ["Site creation idempotency script syntax", process.execPath, ["--check", "scripts/test-site-creation-idempotency-postgres.mjs"]],
  ["Template schema PostgreSQL contract", process.execPath, ["scripts/test-template-schema-postgres.mjs"]],
  ["Customer URL PostgreSQL contract", process.execPath, ["scripts/test-customer-url-postgres.mjs"]],
  ["Site asset PostgreSQL contract", process.execPath, ["scripts/test-site-assets-postgres.mjs"]],
  ["Site publication PostgreSQL contract", process.execPath, ["scripts/test-site-publications-postgres.mjs"]],
  ["Media lifecycle PostgreSQL contract", process.execPath, ["scripts/test-site-media-lifecycle-postgres.mjs"]],
  ["SkillBridge enquiry PostgreSQL contract", process.execPath, ["scripts/test-site-enquiries-postgres.mjs"]],
  ["Site creation idempotency PostgreSQL contract", process.execPath, ["scripts/test-site-creation-idempotency-postgres.mjs"]],
  ["Free template-scoped draft creation PostgreSQL contract", process.execPath, ["scripts/test-free-account-draft-cap-postgres.mjs"]],
  ["Storage quotas PostgreSQL contract", process.execPath, ["scripts/test-storage-quotas-postgres.mjs"]],
  ["Commercial resource limits PostgreSQL contract", process.execPath, ["scripts/test-commercial-resource-limits-postgres.mjs"]],
  ["Billing orders PostgreSQL contract", process.execPath, ["scripts/test-billing-orders-postgres.mjs"]],
  ["Gym commercial constraints PostgreSQL contract", process.execPath, ["scripts/test-gym-commercial-constraints-postgres.mjs"]],
  ["Gym dashboard PostgreSQL contract", process.execPath, ["scripts/test-gym-dashboard-postgres.mjs"]],
  ["Gym member update PostgreSQL contract", process.execPath, ["scripts/test-gym-member-update-postgres.mjs"]],
  ["Gym owner access PostgreSQL contract", process.execPath, ["scripts/test-gym-owner-access-postgres.mjs"]],
  ["Gym pending payment PostgreSQL contract", process.execPath, ["scripts/test-gym-pending-payment-postgres.mjs"]],
  ["Gym payment search PostgreSQL contract", process.execPath, ["scripts/test-gym-payment-search-postgres.mjs"]],
  ["Gym payment request-key index PostgreSQL contract", process.execPath, ["scripts/test-gym-payment-request-key-index-postgres.mjs"]],
  ["Gym communication log guard PostgreSQL contract", process.execPath, ["scripts/test-gym-communication-log-guard-postgres.mjs"]],
  ["Gym communication tenant FK PostgreSQL contract", process.execPath, ["scripts/test-gym-communication-tenant-fk-postgres.mjs"]],
  ["Profile identity PostgreSQL contract", process.execPath, ["scripts/test-profile-identity-postgres.mjs"]],
  ["Private schema isolation PostgreSQL contract", process.execPath, ["scripts/test-private-schema-isolation-postgres.mjs"]],
  ["My Sites overview PostgreSQL contract", process.execPath, ["scripts/test-my-sites-overview-postgres.mjs"]],
  ["Google-only signup policy PostgreSQL contract", process.execPath, ["scripts/test-google-only-signup-postgres.mjs"]],
  ["Paused-template public read/write PostgreSQL contract", process.execPath, ["scripts/test-paused-template-public-reads-postgres.mjs"]],
  ["Latest billing full-migration PostgreSQL contract", process.execPath, ["tests/billing-latest.postgres.mjs"]],
  ["Per-template free-trial PostgreSQL contract", process.execPath, ["tests/per-template-trials.postgres.mjs"]],
  ["Rental availability PostgreSQL contract", process.execPath, ["tests/rentals/availability.postgres.mjs"]],
  ["Rental operations PostgreSQL contract", process.execPath, ["tests/rentals/operations.postgres.mjs"]],
  ["Production build", npm, ["run", "build"]],
  ["Performance architecture and bundle budgets", npm, ["run", "check:performance"]],
];

for (const [name, command, args] of core) await run(name, command, args);

if (process.env.BMW_CHECK_ALL_CORE_ONLY === "1") {
  // check:launch reports each optional integration separately.
} else if (process.env.BMW_RUN_BROWSER === "1") {
  await run("Template preview browser acceptance", process.execPath, ["tests/template-previews.browser.mjs"]);
  const baseUrl = process.env.BMW_BROWSER_BASE_URL;
  if (!baseUrl) {
    skip("Rental preview browser acceptance", "Set BMW_BROWSER_BASE_URL to an already-running local Next.js server.");
    skip("Rental operations browser acceptance", "Set BMW_BROWSER_BASE_URL to an already-running local Next.js server.");
  } else {
    let parsed;
    try { parsed = new URL(baseUrl); } catch { parsed = null; }
    if (!parsed || !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || parsed.protocol !== "http:") {
      skip("Rental preview browser acceptance", "BMW_BROWSER_BASE_URL must be an http loopback URL.");
      skip("Rental operations browser acceptance", "BMW_BROWSER_BASE_URL must be an http loopback URL.");
    } else {
      const port = String(parsed.port || 80);
      await run("Rental preview browser acceptance", process.execPath, ["tests/rentals/preview.browser.mjs", port]);
      await run("Rental operations browser acceptance", process.execPath, ["tests/rentals/operations.browser.mjs"]);
    }
  }
} else {
  skip("Browser acceptance suite", "Set BMW_RUN_BROWSER=1; rental browser checks also require BMW_BROWSER_BASE_URL.");
}

if (process.env.BMW_CHECK_ALL_CORE_ONLY === "1") {
  // check:launch reports local integration separately.
} else if (process.env.BMW_RUN_INTEGRATION === "1") {
  await run("Local authentication and media integration", npm, ["run", "test:local-auth"], {
    skipCode: 78,
  });
} else {
  skip("Local authentication and media integration", "Set BMW_RUN_INTEGRATION=1 with a disposable local Supabase stack.");
}

process.stdout.write("\n=== Consolidated quality summary ===\n");
for (const result of results) process.stdout.write(result.status + "  " + result.name + (result.reason ? " — " + result.reason : "") + "\n");
const failures = results.filter((result) => result.status === "FAIL");
const skipped = results.filter((result) => result.status === "SKIP");
process.stdout.write("\n" + results.filter((result) => result.status === "PASS").length + " PASS · " + failures.length + " FAIL · " + skipped.length + " SKIP\n");
if (failures.length) process.exitCode = 1;
