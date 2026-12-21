// Run against a local development server, e.g. node tests/rentals/preview.browser.mjs 3000
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const port = Number(process.argv[2] ?? 3000);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const origin = "http://127.0.0.1:" + port;
const browser = await chromium.launch({ executablePath: process.env.LOCAL_CHROMIUM || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("request", (r) => {
    if (r.url().includes("/api/") || r.url().includes("supabase.co")) errs.push(r.method() + " " + r.url());
  });
  page.setDefaultTimeout(10000);
  const resp = await page.goto(origin + "/dev/template-previews/rent-anything-auto", { timeout: 90000 });
  assert.equal(resp.status(), 200);
  const demo = page.locator(".bmw-editor-canvas .ra").first();
  const click = (name) => demo.getByRole("button", { name, exact: true }).click();
  const see = async (t) => demo.getByText(t, { exact: false }).first().waitFor({ state: "visible" });
  await see("₹12,497");
  await page.locator("#bmw-field-businessName").fill("River Cars");
  await see("River Cars");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await see("Narmada Drive");
  await click("Request Hyundai Creta");
  await click("Fleet Studio");
  await click("Phone · Creta");
  await click("Reserve & send offer");
  await see("Offer declined");
  await click("Clear phone blocks");
  await click("Reserve & send offer");
  await click("My trips");
  await click("Accept & simulate payment");
  await click("Fleet Studio");
  await click("Verify sample receipt");
  await demo.getByRole("checkbox").check();
  await click("Simulate pickup");
  await see("₹3,800 to refund");
  await click("Finish inspection");
  await click("Record sample settlement");
  await see("₹3,800 · settled");
  await click("Reset demo");
  await demo.getByLabel("Service").selectOption("Local");
  await see("Driver unavailable");
  await demo.getByRole("button", { name: /^Try / }).first().click();
  await demo.getByLabel("Destination").fill("Airport");
  await click("Get quote for Maruti Swift");
  await click("Fleet Studio");
  await click("Reserve & send offer");
  await see("Driver 01 · Fuel");
  await click("Advance 30 min");
  await see("Hold released");
  await click("Reset demo");
  for (const mode of ["Tablet", "Mobile"]) {
    await page.getByRole("button", { name: mode, exact: true }).first().click();
    await see("₹12,497");
    assert(await demo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  }
  assert.deepEqual(errs, []);
  const gallery = await page.goto(origin + "/templates/rent-anything-auto");
  const hidden = process.env.NEXT_PUBLIC_RENTAL_PILOT === "false";
  assert.equal(gallery.status(), hidden ? 404 : 200);
  if (!hidden) {
    assert.match(await page.locator("h1").first().innerText(), /RentAnything/);
    await page.locator(".customer-template-create").waitFor();
  }
  console.log(
    "PASS rental editor, offline collision, return, driver hold, responsive frame and configured customer catalogue visibility",
  );
} finally {
  await browser.close();
}
