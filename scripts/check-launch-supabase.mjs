import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { isolatedEnvironment, localEnvFiles } from "./check-launch.mjs";
import { readdirSync } from "node:fs";
import { assertLoopbackHttpUrl } from "../tests/local-test-safety.mjs";

const env = isolatedEnvironment();
const cli = resolve("node_modules", ".bin", process.platform === "win32" ? "supabase.cmd" : "supabase");
const run = (command, args, options = {}) => spawnSync(command, args, { env, encoding: "utf8",
  timeout: 25 * 60_000, maxBuffer: 32 * 1024 * 1024, ...options });
const docker = (args, options) => run("docker", args, options);
if (!existsSync(cli) || docker(["info", "--format", "{{.ServerVersion}}"]).status !== 0) {
  console.log("SKIP: local Supabase CLI or Docker unavailable");
  process.exit(78);
}
const context = docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
if (context.status !== 0 || !/^(unix:\/\/|npipe:\/\/)/.test(context.stdout.trim())) {
  throw Error("Refusing a non-local or unverified Docker endpoint");
}
if (localEnvFiles(readdirSync(".")).length) throw Error("Use a clean checkout without .env files");
// Never use the repository's linked metadata or existing Supabase instance.
const id = "bmw-launch-" + randomUUID();
const work = mkdtempSync(join(tmpdir(), "bmw-launch-"));
const project = join(work, "supabase");
mkdirSync(project);
cpSync("supabase/migrations", join(project, "migrations"), { recursive: true });
const config = readFileSync("supabase/config.jsonc", "utf8").replace(
  /"project_id"\s*:\s*"bringmyweb-local"/, JSON.stringify("project_id") + ": " + JSON.stringify(id));
if (!config.includes(id)) throw Error("Unexpected local Supabase project configuration");
writeFileSync(join(project, "config.jsonc"), config);
const sb = (args, options) => run(cli, ["--workdir", work, ...args], options);
function assertSuccess(result, label, showOutput = true) {
  if (showOutput) {
    if (result.stdout) console.log(result.stdout);
    if (result.stderr) console.error(result.stderr);
  }
  if (result.status !== 0) throw Error(label + " failed (exit " + result.status + ")");
}
function parseStatus(text) {
  const entries = Object.fromEntries(text.split(/\r?\n/).flatMap((line) => {
    const m = /^([A-Z_]+)=(?:"([^"]*)"|([^\s]*))$/.exec(line.trim());
    return m ? [[m[1], m[2] ?? m[3]]] : [];
  }));
  return entries;
}
let app;
let attempted = false;
try {
  // Check default ports before starting; do not reset or stop an existing stack.
  for (const port of [3000, 54321, 54322, 54323, 54324, 54325, 54327, 54328, 54329]) {
    await new Promise((ok, reject) => {
      const listener = createServer();
      listener.once("error", () => reject(Error("Local port " + port + " is occupied; stop your other local stack first")));
      listener.listen(port, "127.0.0.1", () => listener.close(ok));
    });
  }
  assertSuccess(sb(["config", "validate"]), "Supabase config validation", false);
  attempted = true;
  assertSuccess(sb(["start"]), "Supabase start", false);
  const reset = sb(["db", "reset", "--no-seed"]);
  assertSuccess(reset, "Fresh Supabase migration replay", false);
  console.log("PASS local Supabase fresh migration replay");
  const container = "supabase_db_" + id;
  assertSuccess(docker(["exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: readFileSync("supabase/tests/launch-rls.sql", "utf8") }), "Supabase RLS");
  const status = sb(["status", "-o", "env", "--override-name", "api.url=API_URL",
    "--override-name", "auth.publishable_key=PUBLISHABLE_KEY",
    "--override-name", "auth.service_role_key=SERVICE_ROLE_KEY", "--override-name", "mailpit.url=MAILPIT_URL"]);
  assertSuccess(status, "Supabase local status", false);
  const keys = parseStatus(status.stdout);
  const api = keys.API_URL;
  const mail = keys.MAILPIT_URL ?? keys.INBUCKET_URL;
  assertLoopbackHttpUrl(api, "Local Supabase");
  assertLoopbackHttpUrl(mail, "Local Mailpit");
  if (!keys.PUBLISHABLE_KEY?.startsWith("sb_publishable_") || !keys.SERVICE_ROLE_KEY) throw Error("Local Supabase status did not provide expected ephemeral keys");
  const local = { ...env, NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: keys.PUBLISHABLE_KEY,
    SUPABASE_SERVICE_ROLE_KEY: keys.SERVICE_ROLE_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY: keys.SERVICE_ROLE_KEY,
    APP_URL: "http://localhost:3000", MAILPIT_URL: mail, BROWSER_TEST_ALLOW_LOCAL_MUTATIONS: "1" };
  // Suppress raw CLI status and application output that may include local keys.
  assertSuccess(run(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack"], { env: local }), "Local application build", false);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", "3000"],
    { env: local, stdio: "ignore" });
  let spawnError;
  app.on("error", (error) => { spawnError = error; });
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (spawnError || app.exitCode !== null) throw Error("Local app exited before readiness");
    try {
      if ((await fetch(local.APP_URL, { signal: AbortSignal.timeout(2000), redirect: "manual" })).status === 200) { ready = true; break; }
    } catch { /* wait for server */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!ready) throw Error("Local application did not become ready");
  const auth = run(process.execPath, ["tests/local-auth.integration.mjs"], { env: local });
  // Redact exact ephemeral keys before storing integration output.
  for (const key of [keys.PUBLISHABLE_KEY, keys.SERVICE_ROLE_KEY]) {
    auth.stdout = auth.stdout?.replaceAll(key, "[redacted]");
    auth.stderr = auth.stderr?.replaceAll(key, "[redacted]");
  }
  assertSuccess(auth, "Authenticated Auth/Storage/Playwright acceptance");
  assertSuccess(sb(["db", "advisors", "--type", "all", "--fail-on", "error"]), "Local database advisor execution");
} finally {
  if (app && app.exitCode === null) {
    app.kill("SIGTERM");
    await Promise.race([new Promise((done) => app.once("exit", done)), new Promise((done) => setTimeout(done, 5000))]);
    if (app.exitCode === null && app.signalCode === null) app.kill("SIGKILL");
  }
  try {
    if (attempted) assertSuccess(sb(["stop", "--project-id", id, "--no-backup"]), "Disposable Supabase cleanup", false);
  } finally { rmSync(work, { recursive: true, force: true }); }
}
