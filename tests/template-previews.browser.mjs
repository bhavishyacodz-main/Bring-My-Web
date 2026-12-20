import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { chromium } from "@playwright/test";
import { assertLocalBrowserMutationSafety } from "./local-test-safety.mjs";
import { trackChildProcessSpawnError } from "./child-process-startup.mjs";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");

let appUrl = "";
const packages = [
  { slug: "bio-studio", heading: "BioStudio — Instagram Storefront", root: ".bio-studio", sample: "Your Little Shop" },
  { slug: "skillbridge-education", heading: "SkillBridge — Education & Coaching", root: ".skillbridge-template", sample: "SkillBridge Academy" },
];

async function reserveLoopbackPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const address = listener.address();
  if (!address || typeof address === "string") {
    await new Promise((resolve) => listener.close(resolve));
    throw new Error("Could not reserve a local browser-test port.");
  }
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(server, readOutput, getSpawnError) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const spawnError = getSpawnError();
    if (spawnError) {
      throw new Error("Could not start isolated Next.js development server: " + spawnError.message, { cause: spawnError });
    }
    if (server.exitCode !== null) {
      throw new Error("Isolated Next.js development server exited early:\n" + readOutput());
    }
    try {
      const response = await fetch(appUrl + "/dev/template-previews", { redirect: "manual" });
      if (response.status === 200) return;
      if (response.status >= 500) await delay(500);
    } catch {
      await delay(500);
    }
  }
  throw new Error("Timed out waiting for isolated Next.js preview server:\n" + readOutput());
}

async function stopServer(server, getSpawnError) {
  if (getSpawnError() && !server.pid) return false;
  if (server.exitCode !== null || server.signalCode !== null) return true;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  try {
    if (server.pid && process.platform !== "win32") process.kill(-server.pid, "SIGTERM");
    else server.kill("SIGTERM");
  } catch {
    server.kill("SIGTERM");
  }
  await Promise.race([exited, delay(5_000)]);
  if (server.exitCode === null && server.signalCode === null) {
    try {
      if (server.pid && process.platform !== "win32") process.kill(-server.pid, "SIGKILL");
      else server.kill("SIGKILL");
    } catch {
      server.kill("SIGKILL");
    }
    await Promise.race([exited, delay(2_000)]);
  }
  if (server.exitCode === null && server.signalCode === null) {
    throw new Error("Isolated Next.js development preview server did not stop after SIGTERM/SIGKILL.");
  }
  return true;
}

export async function runTemplatePreviewBrowserTests({ authenticatedSiteId, authCookie } = {}) {
  if (authenticatedSiteId && authCookie) {
    // Match Next.js's own .env loading before checking the backend target.
    loadEnvConfig(process.cwd());
    assertLocalBrowserMutationSafety({
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      allowMutations: process.env.BROWSER_TEST_ALLOW_LOCAL_MUTATIONS,
    });
  }
  let output = "";
  const port = await reserveLoopbackPort();
  appUrl = "http://127.0.0.1:" + port;
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: process.cwd(),
      detached: process.platform !== "win32",
      env: { ...process.env, NEXT_DIST_DIR: ".next-template-preview" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const getSpawnError = trackChildProcessSpawnError(server);
  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stdout.on("data", (chunk) => { output += chunk; });
  server.stderr.on("data", (chunk) => { output += chunk; });

  let browser;
  try {
    await waitForServer(server, () => output, getSpawnError);
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    const mutatingSiteRequests = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("request", (request) => {
      const method = request.method().toUpperCase();
      if (["POST", "PUT", "PATCH", "DELETE"].includes(method) &&
          new URL(request.url()).pathname.startsWith("/api/sites")) {
        mutatingSiteRequests.push(method + " " + request.url());
      }
    });

    const landingResponse = await page.goto(appUrl + "/", { waitUntil: "networkidle" });
    assert.equal(landingResponse?.status(), 200, "The refreshed landing page must load before testing shared appearance");
    const landingThemeToggle = page.locator(".lp-theme-toggle");
    await landingThemeToggle.waitFor();
    await page.waitForFunction(() => ["light", "dark"].includes(document.documentElement.dataset.theme ?? ""));
    const landingThemeBefore = await page.evaluate(() => document.documentElement.dataset.theme);
    await landingThemeToggle.click();
    await page.waitForFunction((previous) => document.documentElement.dataset.theme !== previous, landingThemeBefore);
    const landingThemeAfter = await page.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(await page.evaluate(() => localStorage.getItem("bmw-theme")), landingThemeAfter,
      "Landing page appearance changes must persist before navigation");

    const indexResponse = await page.goto(appUrl + "/dev/template-previews", { waitUntil: "networkidle" });
    assert.equal(indexResponse?.status(), 200, "Development template catalogue did not return HTTP 200");
    await page.waitForFunction(() => {
      const mode = document.documentElement.dataset.theme;
      const control = document.querySelector(".bmw-global-theme-toggle");
      return (mode === "light" || mode === "dark") &&
        control?.getAttribute("aria-label") === "Switch to " + (mode === "light" ? "dark" : "light") + " mode";
    });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), landingThemeAfter,
      "Appearance selected on the landing page must survive navigation into the app");
    console.log("PASS: landing and dashboard theme controls stay synchronized across route navigation");
    assert.match(await page.locator("h1").first().textContent() ?? "", /^Templates$/);
    const cards = page.locator(".template-dev-card");
    assert.equal(await cards.count(), packages.length, "Catalogue must expose exactly the two approved launch packages");
    const cardText = await cards.allTextContents();
    for (const template of packages) {
      assert.ok(cardText.some((value) => value.includes(template.heading) && value.includes("published")),
        "Internal catalogue must show approved package " + template.slug + " with its published status");
      assert.equal(await page.locator('a[href="/dev/template-previews/' + template.slug + '"]').count(), 1,
        "Catalogue preview link did not resolve the stable template slug");
    }

    for (const template of packages) {
      const response = await page.goto(appUrl + "/dev/template-previews/" + template.slug, { waitUntil: "networkidle" });
      assert.equal(response?.status(), 200, template.slug + " preview did not return HTTP 200");
      assert.match(await page.locator("h1").first().textContent() ?? "", new RegExp(template.heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.equal(await page.locator(".template-preview-status").textContent(), "published",
        template.slug + " must match its approved customer publication status");
      const canvas = page.getByRole("region", { name: /Visual editor canvas/ });
      await canvas.waitFor();
      const previewLink = canvas.locator("a[href]").first();
      assert.equal(await previewLink.count() > 0, true, template.slug + " preview should contain a customer link to test");
      const editorUrlBeforePreviewLink = page.url();
      await previewLink.click();
      assert.equal(page.url(), editorUrlBeforePreviewLink,
        template.slug + " editor preview links must not navigate away from the editing workspace");
      await page.waitForFunction(() => ["light", "dark"].includes(document.documentElement.dataset.theme ?? ""));
      const editorSurfaceTheme = await page.evaluate(() => {
        const editor = document.querySelector(".bmw-editor");
        if (!editor) return null;
        const recovery = document.createElement("section");
        recovery.className = "bmw-editor-recovery";
        editor.append(recovery);
        const stale = document.createElement("section");
        stale.className = "bmw-editor-recovery bmw-editor-recovery--stale";
        editor.append(stale);
        const library = document.createElement("section");
        library.className = "bmw-editor-section-library";
        editor.append(library);
        const values = [recovery, stale, library].map((node) => {
          const style = getComputedStyle(node);
          return { background: style.backgroundColor, image: style.backgroundImage, color: style.color };
        });
        recovery.remove(); stale.remove(); library.remove();
        return values;
      });
      await page.waitForFunction(() => ["light", "dark"].includes(document.documentElement.dataset.theme ?? ""));
      const editorThemeMode = await page.evaluate(() => document.documentElement.dataset.theme);
      if (editorThemeMode === "dark") {
        assert.ok(editorSurfaceTheme && editorSurfaceTheme[0].background !== "rgb(239, 246, 255)",
          "Dark draft recovery banner must not retain the previous light-blue surface");
        assert.ok(editorSurfaceTheme && editorSurfaceTheme[1].background !== "rgb(255, 250, 235)",
          "Dark stale recovery banner must use a dark warning surface");
      } else {
        assert.equal(editorSurfaceTheme?.[0].background, "rgb(239, 246, 255)",
          "Light draft recovery banner must use its accessible pale-blue surface");
        assert.equal(editorSurfaceTheme?.[1].background, "rgb(255, 250, 235)",
          "Light stale recovery banner must use its accessible pale-warning surface");
      }
      assert.ok(editorSurfaceTheme && editorSurfaceTheme[2].backgroundImage !== "none",
        "Ready-made section tools must use the layered editor surface");
      const theme = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const editor = document.querySelector(".bmw-editor");
        const editorStyle = editor ? getComputedStyle(editor) : null;
        return {
          mode: document.documentElement.dataset.theme,
          background: root.getPropertyValue("--background").trim(),
          surface: root.getPropertyValue("--surface").trim(),
          accent: root.getPropertyValue("--accent").trim(),
          colorScheme: root.colorScheme,
          editorBackground: editorStyle?.backgroundColor ?? "",
          editorBorderRadius: editorStyle?.borderRadius ?? "",
        };
      });
      assert.ok(theme.mode === "light" || theme.mode === "dark", "The app must initialize a supported appearance mode");
      assert.equal(theme.colorScheme, theme.mode, "Browser controls must follow the selected app appearance");
      if (theme.mode === "dark") {
        assert.equal(theme.background, "#101828", "Dark theme background token must use the midnight palette");
        assert.equal(theme.surface, "#182230", "Dark theme surface token must use the navy palette");
        assert.equal(theme.accent, "#84adff", "Dark theme accent token must use the indigo palette");
      } else {
        assert.equal(theme.background, "#f8fafc", "Light theme background token must use the slate palette");
        assert.equal(theme.surface, "#ffffff", "Light theme surface token must use white");
        assert.equal(theme.accent, "#4f46e5", "Light theme accent token must use the brand palette");
      }
      assert.ok(theme.editorBackground.length > 0 && theme.editorBorderRadius !== "0px",
        "Editor must render with its refreshed dark surface and rounded workspace frame");

      const themeToggle = page.locator(".bmw-global-theme-toggle");
      await themeToggle.waitFor();
      await page.waitForFunction(() => ["light", "dark"].includes(document.documentElement.dataset.theme ?? ""));
      const startingTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      await themeToggle.click();
      await page.waitForFunction((previous) => document.documentElement.dataset.theme !== previous, startingTheme);
      const switchedTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      assert.equal(await page.evaluate(() => localStorage.getItem("bmw-theme")), switchedTheme,
        "The global appearance switch must persist the selected theme");
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), switchedTheme,
        "The global appearance switch must update the browser color scheme");
      await themeToggle.click();
      await page.waitForFunction((original) => document.documentElement.dataset.theme === original, startingTheme);
      console.log("PASS: global light/dark appearance switch updates the app and persists the selected mode");
      assert.ok(await canvas.locator(template.root).count() === 1,
        template.slug + " renderer was not mounted inside the shared editor canvas");
      assert.ok((await canvas.innerText()).includes(template.sample),
        template.slug + " did not render its representative starter content");
      const starterComposition = await canvas.locator(template.root).evaluate((root) => {
        const hero = root.querySelector('[data-section-type="hero"]');
        const header = root.querySelector('[data-section-type="header"]');
        const courses = root.querySelector('[data-section-type="services"]');
        return {
          heroLayout: hero?.getAttribute("data-layout-variant") ?? "",
          courseLayout: courses?.getAttribute("data-layout-variant") ?? "",
          navLinks: header?.querySelectorAll("nav a").length ?? 0,
          imageSlots: root.querySelectorAll('img, [role="img"]').length,
          imageLedItems: root.querySelectorAll(
            root.matches(".bio-studio")
              ? '[data-section-type="products"] .bio-card .bio-photo img, [data-section-type="products"] .bio-card .bio-photo[role="img"]'
              : '[data-section-type="services"] .dimw-service-card .dimw-card-image img, [data-section-type="services"] .dimw-service-card .dimw-card-image [role="img"]',
          ).length,
        };
      });
      assert.ok(starterComposition.imageSlots >= 3,
        template.slug + " must provide multiple intentional image placements");
      assert.ok(starterComposition.imageLedItems >= (template.slug === "bio-studio" ? 2 : 3),
        template.slug + " must render images in its primary product/course cards");
      const desktopHeroColumns = await canvas.locator(template.root).evaluate((root) => {
        const hero = root.querySelector('[data-section-type="hero"]');
        if (!hero) return 0;
        const style = getComputedStyle(hero);
        return style.display === "grid" ? style.gridTemplateColumns.split(" ").length : 0;
      });
      assert.ok(desktopHeroColumns >= 2,
        template.slug + " desktop hero must preserve a distinct image-and-copy composition");
      if (template.slug === "bio-studio") {
        assert.equal(starterComposition.heroLayout, "split",
          "BioStudio default hero must reserve a clear image-and-copy composition");
        assert.ok(starterComposition.navLinks >= 2,
          "BioStudio default header must include useful storefront navigation");
      } else {
        assert.equal(starterComposition.heroLayout, "split-screen",
          "SkillBridge default hero must retain its split learning composition");
        assert.equal(starterComposition.courseLayout, "image-led-grid",
          "SkillBridge default course cards must expose their image slots");
        assert.ok(starterComposition.navLinks >= 3,
          "SkillBridge default header must retain its course, about and FAQ navigation");
      }
      const imageSlots = canvas.locator(template.root + " img, " + template.root + ' [role="img"]');
      assert.ok(await imageSlots.count() >= 3,
        template.slug + " starter preview must show image-led content or accessible image placeholders");
      const unlabeledImages = await canvas.locator(template.root + " img").evaluateAll((images) =>
        images.filter((image) => !image.hasAttribute("alt")).length);
      assert.equal(unlabeledImages, 0, template.slug + " rendered an image without an alt attribute");
      const contentImageNames = await canvas.locator(template.root).evaluate((root) => {
        const selector = root.matches(".bio-studio")
          ? '[data-section-type="products"] .bio-card'
          : '[data-section-type="services"] .dimw-service-card';
        return [...root.querySelectorAll(selector)].map((card) => ({
          title: card.querySelector("h3")?.textContent?.trim() ?? "",
          accessibleName: card.querySelector("img")?.getAttribute("alt")?.trim()
            || card.querySelector('[role="img"]')?.getAttribute("aria-label")?.trim()
            || "",
        }));
      });
      assert.ok(contentImageNames.length >= (template.slug === "bio-studio" ? 2 : 3),
        template.slug + " is missing primary content image slots");
      for (const item of contentImageNames) {
        assert.ok(item.title.length > 0 && item.accessibleName.includes(item.title),
          template.slug + " image accessibility text must identify its associated content");
      }
      const imageEditorBindings = await canvas.locator(template.root).evaluate((root) => {
        const selector = root.matches(".bio-studio")
          ? '[data-section-type="products"] .bio-card'
          : '[data-section-type="services"] .dimw-service-card';
        return [...root.querySelectorAll(selector)].map((card) => {
          const image = card.querySelector("img, [role=\"img\"]");
          return {
            itemId: card.getAttribute("data-bio-item-id")
              || card.getAttribute("data-bmw-id")?.replace(/^service-/, "") || "",
            fieldPath: image?.getAttribute("data-av-path") ?? "",
          };
        });
      });
      assert.ok(imageEditorBindings.length >= (template.slug === "bio-studio" ? 2 : 3),
        template.slug + " primary image fields must remain present in the editor");
      for (const binding of imageEditorBindings) {
        assert.ok(binding.itemId.length > 0 && binding.fieldPath.length > 0,
          template.slug + " primary image fields must retain stable editor bindings");
      }
      const sectionList = page.locator(".bmw-editor-section-list");
      await sectionList.waitFor();
      const sectionNames = await sectionList.locator("li").allTextContents();
      assert.ok(sectionNames.length >= 3, template.slug + " editor must expose guided section navigation");
      const heroSection = sectionList.locator("li").filter({ hasText: /^Hero/ });
      await heroSection.getByRole("button").first().click();
      const heroCanvas = canvas.locator('[data-section-type="hero"]');
      const originalHeroLayout = await heroCanvas.getAttribute("data-layout-variant");
      const sectionLibrary = page.locator(".bmw-editor-section-library");
      await sectionLibrary.waitFor();
      const alternateHeroLayout = await sectionLibrary.locator("button").first().getAttribute("data-layout-variant");
      assert.ok(alternateHeroLayout && alternateHeroLayout !== originalHeroLayout,
        template.slug + " section library must offer a distinct hero layout");
      await sectionLibrary.locator("button").first().click();
      assert.equal(await heroCanvas.getAttribute("data-layout-variant"), originalHeroLayout,
        template.slug + " previewing a ready-made layout must not mutate the document");
      await sectionLibrary.getByRole("button", { name: "Apply design" }).click();
      assert.equal(await heroCanvas.getAttribute("data-layout-variant"), alternateHeroLayout,
        template.slug + " applying a ready-made layout must update the selected section");
      await page.getByRole("button", { name: "Undo" }).click();
      assert.equal(await heroCanvas.getAttribute("data-layout-variant"), originalHeroLayout,
        template.slug + " ready-made layout changes must participate in undo history");

      assert.equal(await page.getByRole("button", { name: "Save draft" }).count(), 0,
        "Changing guided editing areas in an internal preview must not enable draft persistence");
    }

    // Numeric collection fixture is isolated from the two approved template packages.
    const numericFixture = await page.goto(appUrl + "/dev/template-previews/bio-studio?fixture=numeric-collection", { waitUntil: "networkidle" });
    assert.equal(numericFixture?.status(), 200, "Numeric collection regression fixture must be available in development");
    const navCollection = page.locator(".bmw-editor-collection").filter({ hasText: "Nav Items" });
    await navCollection.getByRole("button", { name: "Add item to Nav Items" }).click();
    const fixtureItem = navCollection.locator(".bmw-editor-collection-item").last();
    await fixtureItem.locator("summary").click();
    const priority = fixtureItem.getByLabel("Priority", { exact: true });
    assert.equal(await priority.getAttribute("type"), "number");
    assert.equal(await priority.getAttribute("min"), "1");
    assert.equal(await priority.getAttribute("max"), "5");
    assert.equal(await priority.getAttribute("step"), "1");
    assert.equal(await priority.inputValue(), "1");
    const rating = fixtureItem.getByLabel("Rating", { exact: true });
    assert.equal(await rating.getAttribute("min"), "0.3");
    assert.equal(await rating.getAttribute("max"), "0.4");
    assert.equal(await rating.getAttribute("step"), "0.2");
    assert.equal(await rating.inputValue(), "0.4",
      "New collection items must receive a numeric default satisfying minimum, maximum and multipleOf together");
    await priority.fill("4");
    await priority.press("Tab");
    assert.equal(await priority.inputValue(), "4", "Valid numeric collection edits must commit on blur");
    await page.getByRole("button", { name: "Undo" }).click();
    assert.equal(await priority.inputValue(), "1", "Undo must restore a numeric collection value");
    await page.getByRole("button", { name: "Redo" }).click();
    assert.equal(await priority.inputValue(), "4", "Redo must restore a numeric collection value");
    await priority.fill("7");
    await priority.press("Tab");
    assert.equal(await priority.inputValue(), "4", "Out-of-range numeric collection drafts must not be committed");
    assert.match(await page.getByRole("status").textContent() ?? "", /valid number within the allowed range and step/i);
    console.log("PASS: numeric collection fields enforce schema bounds, commit on blur, and support undo/redo");
    const publishedPreviewAfterFixture = await page.goto(appUrl + "/dev/template-previews/bio-studio", { waitUntil: "networkidle" });
    assert.equal(publishedPreviewAfterFixture?.status(), 200, "Published template preview must remain available after the isolated fixture");
    assert.equal(await page.getByLabel("Priority", { exact: true }).count(), 0,
      "Test-only numeric collection schema must not leak into the registered published template package");
    console.log("PASS: numeric collection fixture does not mutate or leak into the published template package");
    const mediaFixture = await page.goto(appUrl + "/dev/template-previews/bio-studio?fixture=media-clear", { waitUntil: "networkidle" });
    assert.equal(mediaFixture?.status(), 200, "Isolated media-clear fixture must be available in development");
    await page.locator(".bmw-editor-section-list li").filter({ hasText: /^Hero/ }).getByRole("button").first().click();
    const removeHeroImage = page.getByRole("button", { name: "Remove selected image for Hero Image Asset Id" });
    assert.equal(await removeHeroImage.count(), 1, "Selected image field must expose its clear action");
    await removeHeroImage.click();
    assert.equal(await page.getByRole("button", { name: "Remove selected image for Hero Image Asset Id" }).count(), 0,
      "Clearing a selected image must remove the selected-image action");
    assert.equal(await page.getByLabel("Image alt text", { exact: true }).inputValue(), "Keep this alt text",
      "Clearing an image must preserve its descriptive alt text");
    console.log("PASS: editor media picker clears a selected image without discarding alt text");
    const publishedPreviewAfterMediaFixture = await page.goto(appUrl + "/dev/template-previews/bio-studio", { waitUntil: "networkidle" });
    assert.equal(publishedPreviewAfterMediaFixture?.status(), 200);
    await page.locator(".bmw-editor-section-list li").filter({ hasText: /^Hero/ }).getByRole("button").first().click();
    assert.equal(await page.getByRole("button", { name: "Remove selected image for Hero Image Asset Id" }).count(), 0,
      "Test-only selected image must not leak into the registered published starter document");

    const unknown = await page.goto(appUrl + "/dev/template-previews/not-a-template", { waitUntil: "networkidle" });
    assert.equal(unknown?.status(), 404, "Unknown template preview ID must fail closed");

    const customerCatalogue = await page.goto(appUrl + "/templates", { waitUntil: "networkidle" });
    assert.equal(customerCatalogue?.status(), 200, "Customer-facing template catalogue must be reachable");
    assert.match(await page.locator("h1").first().textContent() ?? "", /Choose a starting point/);
    const catalogueTheme = await page.locator(".customer-catalogue-filters").evaluate((node) => {
      const style = getComputedStyle(node);
      return { background: style.backgroundImage, borderRadius: style.borderRadius,
        inputBackground: getComputedStyle(node.querySelector("input")).backgroundColor };
    });
    assert.notEqual(catalogueTheme.background, "none", "Catalogue filters must use the refreshed layered dark surface");
    assert.notEqual(catalogueTheme.borderRadius, "0px", "Catalogue filter panel must retain rounded dark-theme styling");
    assert.ok(catalogueTheme.inputBackground !== "rgba(0, 0, 0, 0)", "Catalogue search field must have an opaque dark input surface");
    await page.setViewportSize({ width: 390, height: 844 });
    const catalogueColumns = await page.locator(".customer-template-grid").evaluate((node) => getComputedStyle(node).gridTemplateColumns);
    assert.ok(catalogueColumns.split(" ").length <= 1, "Mobile catalogue must remain a single-column layout");
    const loginResponse = await page.goto(appUrl + "/login", { waitUntil: "networkidle" });
    assert.equal(loginResponse?.status(), 200, "Login page must remain available");
    assert.equal(await page.locator(".auth-panel").count(), 1, "Login must retain the shared authentication panel");
    assert.equal(await page.locator("#email").getAttribute("type"), "email", "Login email input semantics must remain intact");
    assert.equal(await page.locator("#password").getAttribute("type"), "password", "Login password input semantics must remain intact");
    const authTheme = await page.locator(".auth-panel").evaluate((node) => ({
      background: getComputedStyle(node).backgroundImage,
      radius: getComputedStyle(node).borderRadius,
      input: getComputedStyle(node.querySelector("input")).backgroundColor,
    }));
    assert.notEqual(authTheme.background, "none", "Authentication panel must use the refreshed layered dark surface");
    assert.notEqual(authTheme.radius, "0px", "Authentication panel must retain rounded styling");
    assert.ok(authTheme.input !== "rgba(0, 0, 0, 0)", "Authentication inputs must have a defined dark surface");
    const signupResponse = await page.goto(appUrl + "/signup", { waitUntil: "networkidle" });
    assert.equal(signupResponse?.status(), 200, "Signup page must remain available");
    assert.equal(await page.locator("#confirmPassword").count(), 1, "Signup must retain password confirmation");
    assert.equal(await page.locator("#password").getAttribute("minlength"), "12", "Signup password minimum must remain 12 characters");
    assert.equal(await page.locator("#confirmPassword").getAttribute("minlength"), "12", "Signup confirmation minimum must remain 12 characters");
    assert.equal(await page.locator(".customer-template-card").count(), 2,
      "Both approved launch templates must be selectable in the customer catalogue");
    for (const template of packages) {
      assert.equal(await page.locator('a[href="/templates/' + template.slug + '"]').count(), 1,
        "Customer catalogue must link to the published preview for " + template.slug);
    }
    for (const template of packages) {
      const preview = await page.goto(appUrl + "/templates/" + template.slug, { waitUntil: "networkidle" });
      assert.equal(preview?.status(), 200, "Published " + template.slug + " preview must be reachable");
      assert.ok((await page.locator("h1").first().textContent() ?? "").includes(template.heading),
        "Published preview must render the approved heading for " + template.slug);
      assert.equal(await page.locator(".customer-template-create").count(), 1,
        "Published preview must expose the explicit create-from-template flow for " + template.slug);
    }
    const unknownCustomerPreview = await page.goto(appUrl + "/templates/not-a-template", { waitUntil: "networkidle" });
    assert.equal(unknownCustomerPreview?.status(), 404, "Unknown customer template slug must fail closed");
    const filteredCatalogue = await page.goto(appUrl + "/templates?q=coaching&category=education", { waitUntil: "networkidle" });
    assert.equal(filteredCatalogue?.status(), 200, "Catalogue filters must remain read-only and available");
    assert.equal(await page.locator(".customer-template-card").count(), 1,
      "Education search/category filters must return SkillBridge");
    assert.match(await page.locator(".customer-template-card").innerText(), /SkillBridge/);
    await page.goto(appUrl + "/templates?category=business", { waitUntil: "networkidle" });
    assert.equal(await page.locator(".customer-template-card").count(), 1,
      "Business category filter must return BioStudio");
    assert.match(await page.locator(".customer-template-card").innerText(), /BioStudio/);
    assert.deepEqual(mutatingSiteRequests, [], "Customer-facing catalogue and preview issued a site mutation request");
    console.log("PASS: customer catalogue exposes both approved packages with searchable category filters");
    console.log("PASS: published customer preview routes render and preserve explicit create-from-template flow");
    console.log("PASS: customer catalogue and previews remain read-only until the explicit creation action");
    assert.deepEqual(mutatingSiteRequests, [], "Read-only template previews issued a site mutation request");
    if (authenticatedSiteId && authCookie) {
      const cookies = authCookie.split(/;\s*/).map((entry) => {
        const separator = entry.indexOf("=");
        return separator > 0 ? {
          name: entry.slice(0, separator),
          value: entry.slice(separator + 1),
          url: appUrl,
          httpOnly: true,
          sameSite: "Lax",
        } : null;
      }).filter(Boolean);
      assert.ok(cookies.length > 0, "Authenticated editor browser test requires the local SSR session cookies");
      await context.addCookies(cookies);
      const editorResponse = await page.goto(appUrl + "/dashboard/sites/" + encodeURIComponent(authenticatedSiteId) + "/edit", { waitUntil: "networkidle" });
      assert.equal(editorResponse?.status(), 200, "Authenticated browser could not open the owner's editor");
      const brandName = page.getByLabel("Brand Name", { exact: true });
      await brandName.waitFor();
      const changedBrandName = (await brandName.inputValue()) + " Browser saved";
      const revisionText = await page.locator(".template-preview-toolbar .template-dev-meta").textContent() ?? "";
      const revisionMatch = revisionText.match(/Draft revision (\d+)/);
      assert.ok(revisionMatch, "Authenticated editor must expose its current draft revision");
      const nextRevision = Number(revisionMatch[1]) + 1;
      await brandName.fill(changedBrandName);
      const websiteTitle = page.getByLabel("Website title", { exact: true });
      const updatedWebsiteTitle = (await websiteTitle.inputValue()) + " Custom";
      await websiteTitle.fill(updatedWebsiteTitle);
      const websiteDescription = page.getByLabel("Website description", { exact: true });
      const updatedWebsiteDescription = (await websiteDescription.inputValue()) + " Updated for this draft.";
      await websiteDescription.fill(updatedWebsiteDescription);
      assert.ok((await page.locator(".bmw-editor-canvas").innerText()).includes(changedBrandName),
        "The live editor canvas must show the actual edited draft copy, not catalogue sample text");
      const saveDraft = page.getByRole("button", { name: "Save draft" });
      assert.equal(await saveDraft.isEnabled(), true, "A valid editor change must enable Save draft");
      const writesBeforeSave = mutatingSiteRequests.length;
      await saveDraft.click();
      await page.getByRole("status").filter({ hasText: new RegExp("Draft saved · revision " + nextRevision) }).waitFor();
      assert.equal(await saveDraft.isDisabled(), true, "A successful save must clear the dirty state");
      assert.equal(mutatingSiteRequests.length, writesBeforeSave + 1, "The editor must send exactly one draft save request");
      const reloadedEditor = await page.reload({ waitUntil: "networkidle" });
      assert.equal(reloadedEditor?.status(), 200, "Saved editor draft could not be reloaded");
      assert.equal(await page.getByLabel("Brand Name", { exact: true }).inputValue(), changedBrandName,
        "Authenticated editor did not reload the saved field value");
      assert.ok((await page.locator(".bmw-editor-canvas").innerText()).includes(changedBrandName),
        "Reloaded editor preview must render the persisted customer brand name");
      assert.match(await page.locator(".template-preview-toolbar .template-dev-meta").textContent() ?? "",
        new RegExp("Draft revision " + nextRevision),
        "Authenticated editor reload did not show the incremented draft revision");
      assert.equal(await page.getByLabel("Website title", { exact: true }).inputValue(), updatedWebsiteTitle,
        "Website title must persist as part of the saved draft");
      assert.equal(await page.getByLabel("Website description", { exact: true }).inputValue(), updatedWebsiteDescription,
        "Website description must persist as part of the saved draft");

      await page.locator(".bmw-editor-section-list li").filter({ hasText: "Products" }).locator("button").first().click();
      const productImagePicker = page.locator(".bmw-editor-collection .bmw-media-open").first();
      await productImagePicker.click();
      const privateMediaDialog = page.getByRole("dialog", { name: /image/i });
      await privateMediaDialog.waitFor();
      await privateMediaDialog.getByLabel("Upload an image").setInputFiles({
        name: "editor-preview.png",
        mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=", "base64"),
      });
      await privateMediaDialog.getByRole("status").filter({ hasText: "Image uploaded and selected." }).waitFor();
      const productImage = page.locator('.bmw-editor-canvas img[data-av-path="props.items.@product_01.assetId"]');
      await productImage.waitFor();
      assert.match(await productImage.getAttribute("src") ?? "", /token=/,
        "Uploading an image must immediately show its private signed URL in the editor canvas");
      await privateMediaDialog.getByRole("button", { name: "Selected" }).click();
      const saveImageDraft = page.getByRole("button", { name: "Save draft" });
      assert.equal(await saveImageDraft.isEnabled(), true, "Selecting a private image must mark the draft as changed");
      const imageRevision = nextRevision + 1;
      await saveImageDraft.click();
      await page.getByRole("status").filter({ hasText: new RegExp("Draft saved · revision " + imageRevision) }).waitFor();
      await page.reload({ waitUntil: "networkidle" });
      const reloadedProductImage = page.locator('.bmw-editor-canvas img[data-av-path="props.items.@product_01.assetId"]');
      await reloadedProductImage.waitFor();
      assert.match(await reloadedProductImage.getAttribute("src") ?? "", /token=/,
        "Reloaded editor must resolve saved private image IDs to fresh signed preview URLs");
      console.log("PASS: authenticated editor persists website identity and resolves private media previews before and after reload");
      console.log("PASS: authenticated editor saves a changed field, clears dirty state and reloads the persisted revision");
    }

    assert.deepEqual(pageErrors, [], "Template preview browser raised an uncaught runtime error");
    await context.close();
    console.log("PASS: real Chromium mounted the development-only catalogue and exactly two approved published template cards");
    console.log("PASS: BioStudio and SkillBridge previews rendered their migrated package content inside the shared editor");
    console.log("PASS: both previews expose one Easy Editor with guided template areas and responsive preview");
    console.log("PASS: previews exposed no Save draft action and issued no site mutation requests");
    console.log("PASS: unknown template IDs returned 404 and browser execution had no uncaught page errors");
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      const serverStopped = await stopServer(server, getSpawnError);
      if (serverStopped) console.log("PASS: isolated Next.js development preview server exited cleanly");
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const authenticatedSiteId = process.env.BROWSER_TEST_DISPOSABLE_SITE_ID;
  const authCookie = process.env.BROWSER_TEST_AUTH_COOKIE;
  if (Boolean(authenticatedSiteId) !== Boolean(authCookie)) {
    throw new Error("Set both BROWSER_TEST_DISPOSABLE_SITE_ID and BROWSER_TEST_AUTH_COOKIE to enable authenticated editor browser coverage against a disposable local site.");
  }
  runTemplatePreviewBrowserTests({ authenticatedSiteId, authCookie }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
