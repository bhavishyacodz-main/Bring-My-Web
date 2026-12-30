import assert from "node:assert/strict";

export async function checkClassLinkPreview(page, origin) {
  const response = await page.goto(origin + "/templates/classlink", { waitUntil: "domcontentloaded" });
  assert.equal(response?.status(), 200);
  await page.getByRole("heading", { name: "ClassLink", exact: true }).waitFor();
  await page.locator(".cl-site").waitFor();
  const mobile = page.getByRole("button", { name: "Mobile", exact: true });
  await mobile.click();
  await page.waitForFunction(() => document.querySelector(".customer-template-preview-document")?.offsetWidth === 390);
  assert.equal(await mobile.getAttribute("aria-pressed"), "true");
  const form = page.locator(".cl-site form");
  await form.getByLabel("Your name").fill("Example Visitor");
  await form.getByLabel("Phone number").fill("9000000000");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Test enquiry" }).click();
  await form.getByText("Preview only. No enquiry was sent.").waitFor();
  await page.getByRole("button", { name: "Auto", exact: true }).click();
}
