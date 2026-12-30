// Only synthetic sessions. A loopback Supabase HTTP stand-in forwards rental calls to disposable SQL.
import { createServer } from "node:http";
import { chromium } from "@playwright/test";
import { setup, provision, owner, rpc } from "./database.mjs";
import assert from "node:assert/strict";
const port = Number(process.argv[2] || 3745);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const origin = "http://127.0.0.1:" + port;
// Exercise sites created before legacy templates left the gallery.
const db = await setup(undefined, { beforeRetirement: true });
// RentAnything is paused for launch; enable it only inside this disposable
// browser-test database, matching the PostgreSQL operations contract.
await db.query("update public.site_template_registry set publication_status='published' where template_id='tpl_rentanything_auto_v1'");
await db.query("update public.commercial_plan_catalog set is_active=true where template_id='tpl_rentanything_auto_v1'");
const id = await provision(db);
const user = {
  id: owner,
  email: "test@example.invalid",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
};
const exp = Math.floor(Date.now() / 1000) + 3600;
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const access_token =
  encode({ alg: "HS256", typ: "JWT" }) +
  "." +
  encode({ sub: owner, role: "authenticated", exp }) +
  ".c3ludGhldGlj";
const session = {
  access_token,
  user,
  expires_at: exp,
  expires_in: 3600,
  token_type: "bearer",
  refresh_token: "synthetic",
};
let queue = Promise.resolve();
const server = createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", origin);
  res.setHeader(
    "access-control-allow-headers",
    req.headers["access-control-request-headers"] || "authorization,apikey,content-type",
  );
  res.setHeader("access-control-allow-methods", "POST,GET,OPTIONS");
  res.setHeader("content-type", "application/json");
  if (req.method === "OPTIONS") {
    res.end();
    return;
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const data = JSON.parse(raw || "{}");
  const path = req.url.split("?")[0];
  const signed = req.headers.authorization === "Bearer " + access_token;
  const handle = async () => {
    if (path === "/auth/v1/user" && signed) return user;
    if (path === "/rest/v1/sites" && signed)
      return (await db.query("select * from public.sites where id=$1", [id])).rows;
    if (path === "/rest/v1/rpc/get_public_site_snapshot")
      return (await db.query("select * from public.get_public_site_snapshot($1)", [data.p_site_id])).rows;
    if (path === "/rest/v1/rpc/rental_command")
      return rpc(db, data.p_site, data.p_action, data.p_data, data.p_token, signed ? owner : null);
    throw Error("Unknown fixture endpoint " + path);
  };
  const current = queue.then(handle);
  queue = current.then(
    () => {},
    () => {},
  );
  try {
    res.end(JSON.stringify(await current));
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ message: e.message, code: e.code }));
  }
});
await new Promise((r) => server.listen(54321, "127.0.0.1", r));
const browser = await chromium.launch({ executablePath: process.env.LOCAL_CHROMIUM || undefined });
const errors = [];
const mobile = await browser.newPage({ viewport: { width: 360, height: 800 } });
const desktop = await browser.newPage({ viewport: { width: 1366, height: 900 } });
for (const page of [mobile, desktop]) {
  page.setDefaultTimeout(25000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort(),
  );
}
const button = (p, name) => p.getByRole("button", { name, exact: true }).click();
const visible = (p, s) => p.getByText(s, { exact: true }).first().waitFor();
try {
  await desktop
    .context()
    .addCookies([{ name: "sb-127-auth-token", value: "base64-" + encode(session), url: origin }]);
  await desktop.goto(origin + "/dashboard/sites/" + id + "/fleet", { timeout: 90000 });
  await button(desktop, "Fleet");
  await desktop.getByText("+ Add car", { exact: true }).click();
  await desktop.getByLabel("Model and specification").fill("Creta");
  await desktop.getByLabel("Registration / fleet ID").fill("A");
  await button(desktop, "Add car");
  await visible(desktop, "Creta · A");
  await mobile.goto(origin + "/s/" + id, { timeout: 90000 });
  const when = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10) + "T09:00";
  await mobile.locator("[name=pickup]").fill(when(2));
  await mobile.locator("[name=dropoff]").fill(when(5));
  await button(mobile, "Check availability");
  await button(mobile, "Choose Creta");
  await mobile.getByLabel("Full name").fill("Synthetic Guest");
  await mobile.getByLabel("Mobile number").fill("9000000001");
  await mobile.getByRole("checkbox").check();
  await button(mobile, "Request booking");
  await visible(mobile, "Requested");
  await mobile.reload();
  await button(mobile, "My trips");
  await visible(mobile, "Requested");
  await desktop.reload();
  await visible(desktop, "Requested");
  await desktop.getByLabel("Pickup details and conditions").fill("Meet at the desk");
  await button(desktop, "Send 30-minute offer");
  await visible(desktop, "Offered");
  await button(mobile, "Refresh");
  await button(mobile, "Accept offer and terms");
  await visible(mobile, "Accepted");
  assert.equal(await mobile.locator('a[href^="upi:"]').count(), 0);
  await mobile.getByLabel("Transaction reference").fill("TEST123456");
  await button(mobile, "Report payment for review");
  await visible(mobile, "Review");
  await button(desktop, "Refresh");
  await visible(desktop, "Review");
  await desktop.getByText("Verify receipt · ₹12,497").click();
  await desktop.getByLabel("Credit received (₹)").fill("12497");
  await desktop.getByLabel("Transaction reference").fill("TEST123456");
  await desktop.getByRole("checkbox").check();
  await button(desktop, "Record verified credit");
  await visible(desktop, "Confirmed");
  await button(mobile, "Refresh");
  await visible(mobile, "Confirmed");
  for (const page of [mobile, desktop])
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
  console.log(
    "PASS published mobile request, reload, owner fleet, offer, guest acceptance, manual verification, responsive widths",
  );
} catch (e) {
  for (const p of [desktop, mobile])
    console.error(p.url(), (await p.locator("body").innerText()).slice(0, 600));
  throw e;
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  await db.close();
}
