import test from "node:test";
import assert from "node:assert/strict";
import { assertLoopbackHttpUrl, assertLocalBrowserMutationSafety, isLocalAuthIntegrationSupported } from "./local-test-safety.mjs";
import { EventEmitter } from "node:events";
import { trackChildProcessSpawnError } from "./child-process-startup.mjs";

test("accepts localhost and explicit loopback IPv4/IPv6 HTTP endpoints", () => {
  assert.equal(assertLoopbackHttpUrl("http://localhost:3000", "APP_URL").hostname, "localhost");
  assert.equal(assertLoopbackHttpUrl("http://127.0.0.1:54321", "Supabase URL").hostname, "127.0.0.1");
  assert.equal(assertLoopbackHttpUrl("http://[::1]:54324", "MAILPIT_URL").hostname, "[::1]");
});

test("rejects hosted endpoints and non-local URL variants", () => {
  for (const value of [
    "https://project.supabase.co",
    "http://192.168.1.20:54321",
    "http://127.0.0.1.evil.example:54321",
    "http://localhost.attacker.example:3000",
    "https://localhost:3000",
    "http://user:secret@localhost:3000",
    "http://localhost:3000/unexpected",
    "http://localhost:3000/?target=remote",
    "http://localhost:3000/#remote",
  ]) {
    assert.throws(() => assertLoopbackHttpUrl(value, "test endpoint"), /local HTTP|loopback|credentials|path|query|fragment/);
  }
});


test("local authenticated integration is gated to supported desktop/server platforms", () => {
  assert.equal(isLocalAuthIntegrationSupported("android"), false);
  assert.equal(isLocalAuthIntegrationSupported("linux"), true);
  assert.equal(isLocalAuthIntegrationSupported("darwin"), true);
  assert.equal(isLocalAuthIntegrationSupported("win32"), true);
  assert.equal(isLocalAuthIntegrationSupported("freebsd"), false);
});

test("authenticated browser mutations require explicit opt-in and a loopback Supabase URL", () => {
  assert.throws(() => assertLocalBrowserMutationSafety({
    supabaseUrl: "http://127.0.0.1:54321",
    allowMutations: "0",
  }), /BROWSER_TEST_ALLOW_LOCAL_MUTATIONS/);
  assert.throws(() => assertLocalBrowserMutationSafety({
    supabaseUrl: "https://project.supabase.co",
    allowMutations: "1",
  }), /local HTTP|loopback/);
  assert.equal(assertLocalBrowserMutationSafety({
    supabaseUrl: "http://127.0.0.1:54321",
    allowMutations: "1",
  }).hostname, "127.0.0.1");
});

test("captures child-process spawn errors so browser startup fails promptly", () => {
  const child = new EventEmitter();
  const getSpawnError = trackChildProcessSpawnError(child);
  assert.equal(getSpawnError(), null);
  const spawnError = Object.assign(new Error("spawn node ENOENT"), { code: "ENOENT" });
  child.emit("error", spawnError);
  assert.equal(getSpawnError(), spawnError);
  assert.equal(getSpawnError().code, "ENOENT");
});

test("does not report a spawn failure when the child emits no error", () => {
  const child = new EventEmitter();
  const getSpawnError = trackChildProcessSpawnError(child);
  child.emit("spawn");
  assert.equal(getSpawnError(), null);
});
