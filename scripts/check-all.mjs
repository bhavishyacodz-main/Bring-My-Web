import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const results = [];\nconst checkStartedAt = new Date().toISOString();
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const configuredTimeout = Number(process.env.BMW_CHECK_TIMEOUT_MS);
const defaultTimeoutMs = Number.isSafeInteger(configuredTimeout) && configuredTimeout >= 1_000 && configuredTimeout <= 3_600_000 ? configuredTimeout : 10 * 60_000;

async function run(name, command, args, { skipCode, timeoutMs = defaultTimeoutMs } = {}) {
  process.stdout.write("\\n=== " + name + " ===\\n");
  const startedAt = Date.now();
  const result = await new Promise((resolveResult) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: process.env,
      shell: false,
      detached: process.platform !== "win32",
    });
    let settled = false;
    let timedOut = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveResult({ ...value, timedOut });
    };
    const terminate = (signal) => {
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch { /* The child may already have exited. */ }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate("SIGTERM");
      setTimeout(() => terminate("SIGKILL"), 5_000).unref?.();
    }, timeoutMs);
    child.once("error", (error) => finish({ code: 1, error }));
    child.once("close", (code, signal) => finish({ code: code ?? 1, signal }));
  });
  const durationMs = Date.now() - startedAt;
  const skipped = Number.isInteger(skipCode) && result.code === skipCode;
  const status = skipped ? "SKIP" : result.code === 0 && !result.timedOut ? "PASS" : "FAIL";
  results.push({
    name, status, durationMs, timeoutMs,
    ...(result.timedOut ? { reason: "Execution deadline exceeded." } : {}),
    ...(skipped ? { reason: "The integration script exited with its documented unsupported-environment code." } : {}),
    code: result.code,
    ...(result.signal ? { signal: result.signal } : {}),
    ...(result.error ? { error: result.error.message } : {}),
  });
  process.stdout.write(status + " " + name + (result.timedOut ? " — timed out after " + timeoutMs + " ms" : skipped ? " — unsupported environment" : "") + " (" + durationMs + " ms)\\n");
}
