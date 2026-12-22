import assert from "node:assert/strict";

export function assertLoopbackHttpUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(label + " must be a valid local HTTP URL");
  }
  assert.equal(url.protocol, "http:", label + " must use local HTTP");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    label + " must resolve only to localhost or a loopback IP");
  assert.equal(url.username, "", label + " must not contain credentials");
  assert.equal(url.password, "", label + " must not contain credentials");
  assert.equal(url.pathname, "/", label + " must not contain a path");
  assert.equal(url.search, "", label + " must not contain query parameters");
  assert.equal(url.hash, "", label + " must not contain a fragment");
  return url;
}


export function isLocalAuthIntegrationSupported(platform = process.platform) {
  return ["linux", "darwin", "win32"].includes(platform);
}

export function assertLocalBrowserMutationSafety({ supabaseUrl, allowMutations }) {
  assert.equal(allowMutations, "1",
    "Authenticated browser tests write drafts and media. Set BROWSER_TEST_ALLOW_LOCAL_MUTATIONS=1 only for a disposable local test site.");
  return assertLoopbackHttpUrl(supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL");
}
