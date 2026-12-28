import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { chromium } from "@playwright/test";
import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { assertLocalBrowserMutationSafety } from "./local-test-safety.mjs";
import { trackChildProcessSpawnError } from "./child-process-startup.mjs";

let appUrl = "";
const packages = [
  { slug: "bio-studio", heading: "BioStudio — Instagram Storefront", root: ".bio-studio", sample: "Your Little Shop" },
  { slug: "skillbridge-education", heading: "SkillBridge — Education & Coaching", root: ".skillbridge-template", sample: "SkillBridge Academy" },
  { slug: "gym-membership-manager", heading: "Gym Membership Manager", root: ".gym-public", sample: "Push Your Limits with Us" },
];

async function assertMissingPreview(page, response) {
  // Next can stream a 200 shell before notFound() resolves. In that case
  // require both the 404 view and noindex, with no editable template.
  assert.ok([200, 404].includes(response?.status()));
  await page.getByRole("heading", { name: "404", exact: true }).waitFor();
  if (response.status() === 200) {
    assert.ok(await page.locator('meta[name="robots"][content*="noindex"]').count() > 0);
  }
  assert.equal(await page.locator(".bmw-editor, .customer-template-create").count(), 0);
}

async function switchAppearance(page) {
  const mode = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.getByRole("combobox", { name: "Appearance" }).selectOption(mode === "light" ? "dark" : "light");
}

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

function rgbLuminance(rgb) {
  const channels = rgb.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
  if (channels.length !== 3) throw new Error("Cannot calculate contrast for computed colour: " + rgb);
  const linear = channels.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground, background) {
  const values = [rgbLuminance(foreground), rgbLuminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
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
    ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: process.cwd(),
      detached: process.platform !== "win32",
      env: {
        ...process.env,
        ...(!authenticatedSiteId && !authCookie ? {
          NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_preview_fixture",
        } : {}),
        NEXT_DIST_DIR: ".next-template-preview", NEXT_PUBLIC_RENTAL_PILOT: "true",
      },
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
    browser = await chromium.launch({ headless: true, executablePath: process.env.LOCAL_CHROMIUM || undefined });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
      const control = document.querySelector('select[aria-label="Appearance"]');
      return (mode === "light" || mode === "dark") && !control?.disabled && control?.value === mode;
    });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), landingThemeAfter,
      "Appearance selected on the landing page must survive navigation into the app");
    console.log("PASS: landing and dashboard theme controls stay synchronized across route navigation");
    assert.match(await page.locator("h1").first().textContent() ?? "", /^Templates$/);
    const cards = page.locator(".template-dev-card");
    assert.equal(await cards.count(), packages.length + 1, "Internal previews include the rental package");
    assert.equal(await cards.filter({hasText:"RentAnything"}).locator(".template-dev-meta").filter({hasText:/\bunpublished\b/}).count(), 1,
      "RentAnything must remain available only as an unpublished internal preview");
    const cardText = await cards.allTextContents();
    for (const template of packages) {
      assert.ok(cardText.some((value) => value.includes(template.heading) && value.includes("published")),
        "Internal catalogue must show approved package " + template.slug + " with its published status");
      assert.equal(await page.locator('a[href="/dev/template-previews/' + template.slug + '"]').count(), 1,
        "Catalogue preview link did not resolve the stable template slug");
    }

    for (const template of packages) {
      // The preview uses container queries: make room for a real desktop canvas alongside both tool panels.
      await page.setViewportSize({ width: 1800, height: 900 });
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
      const expectedEditorSurface = editorThemeMode === "dark" ? "rgb(38, 54, 77)" : "rgb(241, 245, 249)";
      assert.equal(editorSurfaceTheme?.[0].background, expectedEditorSurface,
        "Draft recovery must use the active semantic secondary surface");
      assert.notEqual(editorSurfaceTheme?.[1].background, "rgb(255, 250, 235)",
        "Stale recovery must not retain the old light-only warning surface");
      assert.equal(editorSurfaceTheme?.[1].color, editorThemeMode === "dark" ? "rgb(248, 250, 252)" : "rgb(15, 23, 42)",
        "Stale recovery text must follow the active high-contrast platform text token");
      assert.equal(editorSurfaceTheme?.[2].background, expectedEditorSurface,
        "Ready-made section tools must use the active semantic secondary surface");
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
        assert.equal(theme.background, "#0f172a", "Dark theme background token must use the semantic slate palette");
        assert.equal(theme.surface, "#1e293b", "Dark theme surface token must use the semantic raised surface");
        assert.equal(theme.accent, "#818cf8", "Dark theme accent token must use the accessible indigo palette");
      } else {
        assert.equal(theme.background, "#f8fafc", "Light theme background token must use the slate palette");
        assert.equal(theme.surface, "#ffffff", "Light theme surface token must use white");
        assert.equal(theme.accent, "#4f46e5", "Light theme accent token must use the brand palette");
      }
      assert.equal(theme.editorBackground, theme.mode === "dark" ? "rgb(30, 41, 59)" : "rgb(255, 255, 255)",
        "Editor platform chrome must use the active semantic surface");
      assert.notEqual(theme.editorBorderRadius, "0px",
        "Editor must retain its rounded workspace frame");

      const themeToggle = page.getByRole("combobox", { name: "Appearance" });
      await themeToggle.waitFor();
      await page.waitForFunction(() => ["light", "dark"].includes(document.documentElement.dataset.theme ?? ""));
      const startingTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      await switchAppearance(page);
      await page.waitForFunction((previous) => document.documentElement.dataset.theme !== previous, startingTheme);
      const switchedTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      assert.equal(await page.evaluate(() => localStorage.getItem("bmw-theme")), switchedTheme,
        "The global appearance switch must persist the selected theme");
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), switchedTheme,
        "The global appearance switch must update the browser color scheme");
      await switchAppearance(page);
      await page.waitForFunction((original) => document.documentElement.dataset.theme === original, startingTheme);
      console.log("PASS: global light/dark appearance switch updates the app and persists the selected mode");
      assert.ok(await canvas.locator(template.root).count() === 1,
        template.slug + " renderer was not mounted inside the shared editor canvas");
      if (template.slug === "gym-membership-manager") {
        const gym = canvas.locator(template.root);
        assert.match(await gym.textContent(), /Push Your Limits with Us/i);
        assert.ok(await gym.locator(".gym-public-service-grid article").count() >= 1);
        assert.ok(await gym.locator(".gym-public-plan-grid").count() === 1);
        assert.equal(await gym.locator("img:not([alt])").count(), 0);
        assert.equal(await gym.locator(".gym-public-enquiry").count(), 1);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        assert.equal(await page.getByRole("button", { name: "Save draft" }).count(), 0);
        console.log("PASS: Gym uses its own responsive hero, services, plans and enquiry form");
        continue;
      }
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
            fieldPath: image?.closest("[data-av-path]")?.getAttribute("data-av-path") ?? "",
          };
        });
      });
      assert.ok(imageEditorBindings.length >= (template.slug === "bio-studio" ? 2 : 3),
        template.slug + " primary image fields must remain present in the editor");
      for (const binding of imageEditorBindings) {
        assert.ok(binding.itemId && binding.fieldPath.includes(binding.itemId)
          && binding.fieldPath.endsWith(".assetId"),
        template.slug + " primary image placement must remain bound to its own editable asset field");
      }
      assert.equal(await page.getByRole("button", { name: "Preview only" }).count(), 1,
        "Preview must be explicitly marked as non-persistent");
      assert.equal(await page.getByRole("button", { name: "Save draft" }).count(), 0,
        "Read-only catalogue preview must not expose draft persistence");
      assert.match(await page.getByRole("status").textContent() ?? "", /Changes are local to this preview/);
      const easyNav = page.getByRole("navigation", {
        name: template.slug === "bio-studio" ? "Storefront editing areas" : "Website editing areas",
      });
      await easyNav.waitFor();
      assert.equal(await page.getByRole("navigation", { name: "Editing mode" }).count(), 0,
        "Easy Editor must not expose an editor-mode selector");
      for (const retiredMode of ["Simple", "Advanced", "Professional"]) {
        assert.equal(await page.getByRole("button", { name: new RegExp("^" + retiredMode) }).count(), 0,
          "Easy Editor must not expose the retired " + retiredMode + " mode");
      }
      const editableText = page.locator('.bmw-editor-inspector .bmw-editor-field input[type="text"], .bmw-editor-inspector .bmw-editor-field textarea').first();
      assert.ok(await editableText.count() > 0, template.slug + " Easy Editor did not expose schema-backed text fields");
      const originalValue = await editableText.inputValue();
      const changedValue = originalValue ? originalValue.slice(0, -1) + (originalValue.endsWith("X") ? "Y" : "X") : "Easy Editor";
      await editableText.fill(changedValue);
      assert.equal(await editableText.inputValue(), changedValue, "Easy Editor field edit was not applied");
      await page.getByRole("button", { name: "Undo" }).click();
      assert.equal(await editableText.inputValue(), originalValue, "Easy Editor Undo did not restore the prior field value");
      assert.equal(await easyNav.locator("button.active").count(), 1,
        template.slug + " Undo must leave exactly one guided editing area selected");
      await page.getByRole("button", { name: "Redo" }).click();
      assert.equal(await editableText.inputValue(), changedValue, "Easy Editor Redo did not restore the edited field value");
      await page.getByRole("button", { name: "Undo" }).click();

      await easyNav.getByRole("button", { name: template.slug === "bio-studio" ? /^Design/ : /^Website style/ }).click();
      assert.ok(await page.locator(".bmw-easy-design-panel").count() > 0,
        template.slug + " package-owned Easy design controls did not open");
      if (template.slug === "bio-studio") {
        await easyNav.getByRole("button", { name: /Products/ }).click();
        assert.equal(await page.locator(".bmw-editor-inspector h2").textContent(), "Products",
          "BioStudio product workflow must open its package-owned product section");
        const servicesRow = page.locator(".bmw-editor-section-list li").filter({ hasText: /^Services/ });
        await servicesRow.getByRole("button").first().click();
        assert.equal(await easyNav.getByRole("button", { name: /^Services/ }).evaluate((button) => button.classList.contains("active")), true,
          "Selecting a section from the sidebar must synchronize the highlighted guided editing area");
        assert.equal(await page.locator(".bmw-editor-inspector h2").textContent(), "Services",
          "Sidebar section selection must continue to open the selected section inspector");
        assert.equal(await servicesRow.getByRole("button", { name: "Show" }).count(), 1,
          "Hidden optional sections must expose a Show action");
        await servicesRow.getByRole("button", { name: "Show" }).click();
        assert.equal(await canvas.locator('[data-section-type="services"]').count(), 1,
          "Showing an optional section must add it to the live preview");
        await servicesRow.getByRole("button", { name: "Hide" }).click();
        assert.equal(await canvas.locator('[data-section-type="services"]').count(), 0,
          "Hiding an optional section must remove it from the live preview");
      } else {
        for (const [group, section] of [
          ["Student confidence", "Trust bar"],
          ["Courses & fees", "Services"],
          ["Common questions", "Faq"],
          ["Admission enquiries", "Enquiry form"],
          ["Final call to action", "Final cta"],
        ]) {
          await easyNav.getByRole("button", { name: new RegExp(group) }).click();
          assert.equal(await page.locator(".bmw-editor-inspector h2").textContent(), section,
            "SkillBridge guided area " + group + " must select its package-owned section");
        }
      }
      if (template.slug === "skillbridge-education") {
        const portfolioSection = page.locator(".bmw-editor-section-list li").filter({ hasText: /^Portfolio/ });
        await portfolioSection.getByRole("button", { name: "Show" }).click();
        assert.equal(await canvas.locator('[data-section-type="portfolio"]').count(), 1,
          "Showing the optional portfolio section must add it to the live preview");
        await portfolioSection.getByRole("button", { name: "Hide" }).click();
        assert.equal(await canvas.locator('[data-section-type="portfolio"]').count(), 0,
          "Hiding the optional portfolio section must remove it from the live preview");
        const addOptionalSection = page.getByLabel("Add optional section");
        await addOptionalSection.selectOption({ value: "universal_form" });
        await portfolioSection.getByRole("button", { name: "Remove" }).click();
        await addOptionalSection.selectOption({ value: "universal_form" });
        const numericField = page.getByLabel("Form Version", { exact: true });
        assert.equal(await numericField.getAttribute("type"), "number",
          "Schema integer fields must render as numeric inputs");
        assert.equal(await numericField.getAttribute("min"), "1",
          "Numeric section fields must expose the schema minimum");
        assert.equal(await numericField.getAttribute("max"), "1",
          "Numeric section fields must expose the schema maximum");
        assert.equal(await numericField.getAttribute("step"), "1",
          "Integer section fields must expose a step of one");
        await numericField.fill("");
        assert.equal(await numericField.inputValue(), "",
          "Clearing a numeric field must preserve the empty draft while editing");
        await numericField.blur();
        assert.equal(await numericField.inputValue(), "1",
          "An empty numeric draft must restore the previous persisted value on blur");
        await numericField.fill("2");
        await numericField.blur();
        assert.equal(await numericField.inputValue(), "1",
          "Out-of-range numeric drafts must not be committed");
        await numericField.fill("1");
        await numericField.blur();
        assert.equal(await numericField.inputValue(), "1",
          "A valid numeric draft must remain stable after blur");
        const sectionIds = await page.locator(".bmw-editor-canvas [data-section-id]").evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-section-id")).filter(Boolean));
        assert.equal(sectionIds.length, new Set(sectionIds).size,
          "Adding a repeatable section after removing another section must not create duplicate section identities");
        assert.equal(await page.locator(".bmw-editor-section-list li").filter({ hasText: /Universal form/i }).count(), 2,
          "SkillBridge must allow multiple independently identified universal form sections");
        await easyNav.getByRole("button", { name: /Courses & fees/ }).click();
        assert.equal(await page.locator(".bmw-editor-inspector h2").textContent(), "Services");
      }
      // Collection editing must stay discoverable, keyboard-accessible and identity-safe.
      const collection = page.locator(".bmw-editor-collection").first();
      assert.equal(await collection.count(), 1,
        template.slug + " primary editable collection must expose one clearly named Add item control");
      const collectionItems = collection.locator("details.bmw-editor-collection-item");
      const initialCollectionCount = await collectionItems.count();
      assert.ok(initialCollectionCount >= (template.slug === "bio-studio" ? 2 : 3),
        template.slug + " starter collection must contain its expected sample items");
      const firstItemSummary = collectionItems.first().locator("summary");
      await firstItemSummary.focus();
      await firstItemSummary.press("Enter");
      assert.equal(await collectionItems.first().evaluate((details) => details.open), true,
        template.slug + " collection items must open with the keyboard");
      const originalFirstItemTitle = (await firstItemSummary.textContent())?.trim() ?? "";
      const imagePicker = collectionItems.first().getByRole("button", { name: /Choose image/ });
      assert.equal(await imagePicker.count(), 1,
        template.slug + " collection image field must expose the reusable media picker");
      assert.equal(await collectionItems.first().getByLabel("Image alt text").count(), 1,
        template.slug + " image picker must expose editable accessible alt text");
      const imageAltText = collectionItems.first().getByLabel("Image alt text");
      const originalImageAltText = await imageAltText.inputValue();
      await imageAltText.fill("Accessible image description regression");
      assert.equal(await imageAltText.inputValue(), "Accessible image description regression",
        template.slug + " image alt text must update through the shared document editor");
      await page.getByRole("button", { name: "Undo" }).click();
      assert.equal(await imageAltText.inputValue(), originalImageAltText,
        template.slug + " image alt text changes must participate in editor undo history");
      const themeBeforeMediaDialog = await page.evaluate(() => document.documentElement.dataset.theme);
      if (themeBeforeMediaDialog !== "light") {
        await switchAppearance(page);
        await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      }
      const imagePickerLabel = await imagePicker.getAttribute("aria-label");
      const bodyOverflowBeforeMediaDialog = await page.evaluate(() => document.body.style.overflow);
      await imagePicker.click();
      const mediaDialog = page.getByRole("dialog", { name: /image/i });
      await mediaDialog.waitFor();
      await page.waitForFunction(() => document.body.style.overflow === "hidden");
      assert.equal(await mediaDialog.getAttribute("aria-modal"), "true",
        template.slug + " media picker must expose modal dialog semantics");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Close media picker",
        template.slug + " opening the media dialog must move focus to its close control");
      assert.equal(await mediaDialog.evaluate((dialog) => getComputedStyle(dialog).backgroundColor), "rgb(255, 255, 255)",
        "The media library dialog must use readable light surfaces when light mode is active");
      const closeMediaButton = mediaDialog.getByRole("button", { name: "Close media picker" });
      await closeMediaButton.focus();
      await page.keyboard.press("Tab");
      assert.equal(await mediaDialog.evaluate((dialog) => dialog.contains(document.activeElement)), true,
        template.slug + " media dialog Tab navigation must remain inside the modal");
      await page.keyboard.press("Shift+Tab");
      assert.equal(await mediaDialog.evaluate((dialog) => dialog.contains(document.activeElement)), true,
        template.slug + " media dialog reverse Tab navigation must remain inside the modal");
      await page.keyboard.press("Escape");
      assert.equal(await mediaDialog.count(), 0, template.slug + " Escape must close the media dialog");
      assert.equal(await page.evaluate(() => document.body.style.overflow), bodyOverflowBeforeMediaDialog,
        template.slug + " closing the media dialog must restore the previous body scroll state");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), imagePickerLabel,
        template.slug + " closing media dialog must return focus to its invoking control");
      if (themeBeforeMediaDialog !== "light") {
        await switchAppearance(page);
        await page.waitForFunction((original) => document.documentElement.dataset.theme === original, themeBeforeMediaDialog);
      }
      await imagePicker.click();
      await mediaDialog.waitFor();
      await page.waitForFunction(() => document.body.style.overflow === "hidden");
      assert.match(await mediaDialog.innerText(), /not connected to a saved website/i,
        template.slug + " preview-only editor must not expose a private site's media library");
      for (const viewport of [{ width: 820, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        const bounds = await mediaDialog.boundingBox();
        assert.ok(bounds && bounds.width <= viewport.width && bounds.height <= viewport.height,
          template.slug + " media picker dialog must fit tablet and mobile viewports");
      }
      await page.setViewportSize({ width: 1365, height: 900 });
      await mediaDialog.getByRole("button", { name: "Close media picker" }).click();
      assert.equal(await page.evaluate(() => document.body.style.overflow), bodyOverflowBeforeMediaDialog,
        template.slug + " closing the media dialog with its button must restore body scrolling");
      await collection.getByRole("button", { name: "Add item to Items" }).click();
      assert.equal(await collectionItems.count(), initialCollectionCount + 1,
        template.slug + " collection Add item must append one item");
      const addedItem = collectionItems.last();
      await addedItem.locator("summary").click();
      const addedTitle = addedItem.getByLabel("Title", { exact: true });
      assert.equal(await addedTitle.count(), 1,
        template.slug + " collection title must have a programmatic label");
      const sourceSchema = JSON.parse(readFileSync(new URL("../src/features/templates/packages/" + template.slug + "/v1/source-schema.json", import.meta.url), "utf8"));
      const titleSchema = sourceSchema.sections.find(section => section.type === "services").propsSchema.properties.items.items.properties.title;
      assert.ok(Number.isInteger(titleSchema.maxLength) && titleSchema.maxLength > 0);
      assert.equal(await addedTitle.getAttribute("maxlength"), String(titleSchema.maxLength),
        template.slug + " collection text controls must enforce the authoritative schema maximum length in the UI");
      await addedTitle.fill("Editor regression item");
      await addedItem.getByRole("button", { name: "Move Editor regression item up" }).click();
      assert.match(await collectionItems.nth(initialCollectionCount - 1).locator("summary").textContent() ?? "",
        /Editor regression item/,
        template.slug + " collection Move up must reorder the selected item by exactly one position");
      await collection.getByRole("button", { name: "Remove Editor regression item" }).click();
      assert.equal(await collectionItems.count(), initialCollectionCount,
        template.slug + " collection Remove must delete only the selected item");
      assert.equal((await collectionItems.first().locator("summary").textContent())?.trim(), originalFirstItemTitle,
        template.slug + " collection Remove must preserve the original item after reorder");

      const previewSize = page.locator(".bmw-editor-canvas-toolbar").getByRole("button", { name: "Mobile" });
      await previewSize.click();
      assert.ok((await canvas.getAttribute("class") ?? "").includes("bmw-editor-canvas--mobile"),
        template.slug + " mobile preview size did not activate");

      // Verify the actual workspace layout at desktop, tablet and phone widths.
      const sidebar = page.locator(".bmw-editor-sidebar");
      const inspector = page.locator(".bmw-editor-inspector");
      const canvasArea = page.locator(".bmw-editor-canvas-area");
      await page.setViewportSize({ width: 1365, height: 900 });
      assert.equal(await page.getByRole("navigation", { name: "Editor workspace" }).isVisible(), false,
        template.slug + " desktop must retain the three-panel workspace without mobile tabs");
      assert.equal(await sidebar.isVisible(), true);
      assert.equal(await inspector.isVisible(), true);
      assert.equal(await canvasArea.isVisible(), true);

      await page.setViewportSize({ width: 768, height: 1024 });
      assert.equal(await page.getByRole("navigation", { name: "Editor workspace" }).isVisible(), false,
        template.slug + " tablet must use the tablet workspace rather than phone navigation");
      assert.equal(await sidebar.isVisible(), true);
      assert.equal(await inspector.isVisible(), true);
      assert.equal(await canvasArea.isVisible(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        template.slug + " tablet editor shell must not overflow horizontally");

      await page.setViewportSize({ width: 390, height: 844 });
      const mobileNav = page.getByRole("navigation", { name: "Editor workspace" });
      assert.equal(await mobileNav.isVisible(), true,
        template.slug + " phone must expose the focused Edit/Preview navigation");
      const editTabBounds = await mobileNav.getByRole("button", { name: "Edit" }).boundingBox();
      assert.ok(editTabBounds && editTabBounds.height >= 44,
        template.slug + " mobile editor tabs must meet the minimum touch-target height");
      await mobileNav.getByRole("button", { name: "Edit" }).click();
      assert.equal(await sidebar.isVisible(), true, template.slug + " phone Edit view must show section navigation");
      assert.equal(await inspector.isVisible(), true, template.slug + " phone Edit view must show content controls");
      assert.equal(await canvasArea.isVisible(), false, template.slug + " phone Edit view must hide the preview canvas");
      await collectionItems.first().evaluate((details) => { details.open = true; });
      const mobileCollectionAction = collectionItems.first().getByRole("button", { name: /Move .+ up/ });
      const mobileCollectionActionBounds = await mobileCollectionAction.boundingBox();
      assert.ok(mobileCollectionActionBounds && mobileCollectionActionBounds.height >= 44,
        template.slug + " mobile collection actions must meet the minimum touch-target height");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        template.slug + " phone Edit view must not overflow horizontally");
      await mobileNav.getByRole("button", { name: "Preview" }).click();
      const mobileHeroFlow = await canvas.locator(template.root).evaluate((root) => {
        const bio = root.matches(".bio-studio");
        const copy = root.querySelector(bio ? ".bio-hero-copy" : ".dimw-hero-copy");
        const image = root.querySelector(bio ? '[data-section-type="hero"] .bio-photo' : ".dimw-hero-art");
        const actions = bio ? root.querySelector(".bio-hero-actions") : null;
        return {
          copyTop: copy?.getBoundingClientRect().top ?? -1,
          imageTop: image?.getBoundingClientRect().top ?? -1,
          actionsTop: actions?.getBoundingClientRect().top ?? -1,
        };
      });
      assert.ok(mobileHeroFlow.copyTop >= 0 && mobileHeroFlow.imageTop > mobileHeroFlow.copyTop,
        template.slug + " mobile hero must stack copy before its image");
      if (template.slug === "bio-studio") {
        assert.ok(mobileHeroFlow.actionsTop > mobileHeroFlow.imageTop,
          "BioStudio mobile hero actions must follow the image without overlapping it");
      }
      const mobileComposition = await canvas.locator(template.root).evaluate((root) => {
        const grid = root.querySelector(root.matches(".bio-studio") ? "[data-section-type=products] .bio-grid" : "[data-section-type=services] .dimw-card-grid");
        const style = grid ? getComputedStyle(grid) : null;
        return {
          width: root.clientWidth,
          scrollWidth: root.scrollWidth,
          columns: style ? style.gridTemplateColumns.split(" ").length : 0,
        };
      });
      assert.ok(mobileComposition.width > 0 && mobileComposition.scrollWidth <= mobileComposition.width,
        template.slug + " starter composition must not overflow its mobile preview");
      assert.ok(mobileComposition.columns >= 1 && mobileComposition.columns <= 2,
        template.slug + " mobile content grid must collapse to a readable one- or two-column layout");
      assert.equal(await sidebar.isVisible(), false, template.slug + " phone Preview view must hide section navigation");
      assert.equal(await inspector.isVisible(), false, template.slug + " phone Preview view must hide content controls");
      assert.equal(await canvasArea.isVisible(), true, template.slug + " phone Preview view must show the canvas");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        template.slug + " phone Preview view must not overflow horizontally");

      // Selecting starter content from the narrow canvas must still update the guided editor.
      const primaryContentHeading = canvas.locator(template.root).locator(
        template.slug === "bio-studio"
          ? '[data-section-type="products"] .bio-card h3'
          : '[data-section-type="services"] .dimw-service-card h3',
      ).first();
      const selectedContentSection = await primaryContentHeading.evaluate((node) =>
        node.closest("[data-section-id]")?.getAttribute("data-section-id") ?? "",
      );
      assert.ok(selectedContentSection, template.slug + " primary content must belong to a selectable section");
      await primaryContentHeading.click();
      assert.equal(await canvas.getAttribute("data-selected-section"), selectedContentSection,
        template.slug + " mobile canvas click must select its containing section");
      await mobileNav.getByRole("button", { name: "Edit" }).click();
      assert.equal(await page.locator(".bmw-editor-inspector h2").textContent(),
        template.slug === "bio-studio" ? "Products" : "Services",
        template.slug + " mobile canvas selection must open the matching guided editor panel");
      await mobileNav.getByRole("button", { name: "Preview" }).click();

      if (template.slug === "skillbridge-education") {
        const menuToggle = canvas.locator(template.root).getByRole("button", { name: "Open menu" });
        assert.ok(await menuToggle.isVisible(), "SkillBridge mobile header must expose its menu toggle");
        const menuToggleSize = await menuToggle.boundingBox();
        assert.ok(menuToggleSize && menuToggleSize.width >= 44 && menuToggleSize.height >= 44,
          "SkillBridge mobile menu toggle must remain a usable touch target");
        await menuToggle.click();
        const mobileSiteNav = canvas.locator(template.root).getByRole("navigation", { name: "Mobile navigation" });
        assert.equal(await mobileSiteNav.isVisible(), true,
          "SkillBridge mobile menu toggle must reveal the navigation links");
        assert.ok(await mobileSiteNav.getByRole("link").count() >= 3,
          "SkillBridge mobile navigation must retain its configured links");
        await mobileSiteNav.getByRole("link").first().click();
        assert.equal(await mobileSiteNav.isVisible(), false,
          "Choosing a SkillBridge mobile navigation link must close the menu");
        assert.equal(await canvas.locator(template.root).getByRole("button", { name: "Open menu" }).getAttribute("aria-expanded"), "false",
          "SkillBridge mobile menu must report its collapsed state after navigation");
      }

      await page.setViewportSize({ width: 1365, height: 900 });
      const heroRow = page.locator(".bmw-editor-section-list li").filter({ hasText: /^Hero/ }).first();
      await heroRow.getByRole("button").first().click();
      const sectionLibrary = page.getByRole("region", { name: "Ready-made section designs" });
      assert.equal(await sectionLibrary.count(), 1,
        template.slug + " hero editor must expose its ready-made section designs");
      const heroCanvas = page.locator('.bmw-editor-canvas [data-section-type="hero"]');
      const originalHeroLayout = await heroCanvas.getAttribute("data-layout-variant");
      const heroLayout = sectionLibrary.getByLabel("Hero layout");
      const alternateHeroLayout = await heroLayout.locator("option").evaluateAll((options, current) =>
        options.find((option) => option.value && option.value !== current)?.value ?? "",
        originalHeroLayout,
      );
      assert.ok(alternateHeroLayout, template.slug + " hero must offer an alternate ready-made layout");
      await heroLayout.selectOption(alternateHeroLayout);
      await sectionLibrary.getByRole("button", { name: "Preview design" }).click();
      assert.equal(await page.locator(".bmw-editor-section-preview").count(), 1,
        template.slug + " ready-made layout preview must render before applying");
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
      "Test-only numeric collection schema must not leak into the registered published template");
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
    await assertMissingPreview(page, unknown);

    await page.goto(appUrl + "/templates", { waitUntil: "networkidle" });
    assert.equal(new URL(page.url()).pathname, "/login");
    assert.equal(new URL(page.url()).searchParams.get("next"), "/templates");
    assert.equal(await page.locator(".customer-template-card").count(), 0, "Gallery requires sign-in");
    const loginResponse = await page.goto(appUrl + "/login", { waitUntil: "networkidle" });
    assert.equal(loginResponse?.status(), 200, "Login page must remain available");
    assert.equal(await page.locator(".auth-panel").count(), 1, "Login must retain the shared authentication panel");
    assert.equal(await page.locator("#email").getAttribute("type"), "email", "Login email input semantics must remain intact");
    assert.equal(await page.locator("#password").getAttribute("type"), "password", "Login password input semantics must remain intact");
    const authTheme = await page.locator(".auth-panel").evaluate((node) => {
      const panel = getComputedStyle(node);
      const heading = getComputedStyle(node.querySelector("h1"));
      const description = getComputedStyle(node.querySelector(".auth-intro"));
      const label = getComputedStyle(node.querySelector(".auth-form label"));
      return {
        mode: document.documentElement.dataset.theme,
        background: panel.backgroundColor,
        foreground: panel.color,
        heading: heading.color,
        description: description.color,
        label: label.color,
        radius: panel.borderRadius,
        input: getComputedStyle(node.querySelector("input")).backgroundColor,
      };
    });
    assert.ok(["light", "dark"].includes(authTheme.mode));
    assert.equal(authTheme.background, authTheme.mode === "light" ? "rgb(255, 255, 255)" : "rgb(30, 41, 59)", "Authentication panel must use the active theme surface");
    assert.equal(authTheme.foreground, authTheme.mode === "light" ? "rgb(15, 23, 42)" : "rgb(248, 250, 252)", "Authentication panel must use readable theme text");
    assert.equal(authTheme.heading, authTheme.mode === "light" ? "rgb(15, 23, 42)" : "rgb(248, 250, 252)",
      "Authentication heading must use readable theme text");
    assert.equal(authTheme.description, authTheme.mode === "light" ? "rgb(71, 85, 105)" : "rgb(203, 213, 225)",
      "Authentication description must use readable secondary theme text");
    assert.equal(authTheme.label, authTheme.mode === "light" ? "rgb(15, 23, 42)" : "rgb(248, 250, 252)",
      "Authentication field labels must use readable theme text");
    assert.ok(contrastRatio(authTheme.heading, authTheme.background) >= 4.5,
      "Authentication heading must meet WCAG AA normal-text contrast");
    assert.ok(contrastRatio(authTheme.description, authTheme.background) >= 4.5,
      "Authentication description must meet WCAG AA normal-text contrast");
    assert.ok(contrastRatio(authTheme.label, authTheme.background) >= 4.5,
      "Authentication labels must meet WCAG AA normal-text contrast");
    assert.notEqual(authTheme.radius, "0px", "Authentication panel must retain rounded styling");
    assert.equal(authTheme.input, authTheme.mode === "light" ? "rgb(255, 255, 255)" : "rgb(17, 28, 48)", "Authentication inputs must match the active theme");
    await switchAppearance(page);
    await page.waitForFunction((previous) => document.documentElement.dataset.theme !== previous, authTheme.mode);
    const authThemeAfterSwitch = await page.locator(".auth-panel").evaluate((node) => ({
      mode: document.documentElement.dataset.theme,
      background: getComputedStyle(node).backgroundColor,
      heading: getComputedStyle(node.querySelector("h1")).color,
      description: getComputedStyle(node.querySelector(".auth-intro")).color,
      label: getComputedStyle(node.querySelector(".auth-form label")).color,
    }));
    assert.notEqual(authThemeAfterSwitch.mode, authTheme.mode, "Authentication theme switch must change modes");
    assert.ok(contrastRatio(authThemeAfterSwitch.heading, authThemeAfterSwitch.background) >= 4.5,
      "Authentication heading must remain WCAG AA after switching themes");
    assert.ok(contrastRatio(authThemeAfterSwitch.description, authThemeAfterSwitch.background) >= 4.5,
      "Authentication description must remain WCAG AA after switching themes");
    assert.ok(contrastRatio(authThemeAfterSwitch.label, authThemeAfterSwitch.background) >= 4.5,
      "Authentication labels must remain WCAG AA after switching themes");
    const pricingResponse = await page.goto(appUrl + "/pricing", { waitUntil: "networkidle" });
    assert.equal(pricingResponse?.status(), 200, "Pricing page must remain available");
    assert.equal(await page.getByRole("combobox", { name: "Appearance" }).count(), 1,
      "Pricing page must expose the platform theme control");
    const pricingHeading = await page.locator(".public-pricing-intro h1").evaluate((node) => ({
      color: getComputedStyle(node).color,
      background: getComputedStyle(node.closest(".public-pricing-page")).backgroundColor,
    }));
    assert.ok(contrastRatio(pricingHeading.color, pricingHeading.background) >= 4.5,
      "Pricing heading must meet WCAG AA contrast in the selected theme");
    await switchAppearance(page);
    await page.waitForFunction((previous) => document.documentElement.dataset.theme !== previous, authThemeAfterSwitch.mode);
    const pricingHeadingAfterSwitch = await page.locator(".public-pricing-intro h1").evaluate((node) => ({
      color: getComputedStyle(node).color,
      background: getComputedStyle(node.closest(".public-pricing-page")).backgroundColor,
    }));
    assert.ok(contrastRatio(pricingHeadingAfterSwitch.color, pricingHeadingAfterSwitch.background) >= 4.5,
      "Pricing heading must remain WCAG AA after switching themes");
    const signupResponse = await page.goto(appUrl + "/signup", { waitUntil: "networkidle" });
    assert.equal(signupResponse?.status(), 200, "Signup page must remain available");
    assert.equal(new URL(page.url()).pathname, "/login");
    assert.equal(new URL(page.url()).searchParams.get("message"), "google-only-signup");
    assert.equal(await page.locator("#confirmPassword").count(), 0);
    assert.equal(await page.getByRole("button", { name: /Continue with Google/ }).count(), 1);
    for (const template of packages) {
      const preview = await page.goto(appUrl + "/templates/" + template.slug, { waitUntil: "domcontentloaded" });
      assert.equal(preview?.status(), 200, "Published " + template.slug + " preview must be reachable");
      assert.ok((await page.locator("h1").first().textContent() ?? "").includes(template.heading),
        "Published preview must render the approved heading for " + template.slug);
      await page.locator(".customer-template-create").waitFor();
      assert.equal(await page.locator(".customer-template-create").count(), 1,
        "Published preview must expose the explicit create-from-template flow for " + template.slug);
      const responsiveFrame = page.locator(".customer-template-preview-frame");
      await responsiveFrame.waitFor();
      await page.getByRole("button", { name: "Mobile" }).click();
      await page.waitForFunction(() => {
        const frame = document.querySelector(".customer-template-preview-frame");
        return Boolean(frame?.contentDocument?.querySelector("#bmw-template-preview-root > *"));
      });
      await page.waitForFunction(() => {
        const frame = document.querySelector(".customer-template-preview-frame");
        return Boolean(frame?.contentDocument?.styleSheets.length);
      });
      const mobileViewport = await responsiveFrame.evaluate((frame) => ({
        width: frame.contentWindow?.innerWidth,
        copiedStyleSheets: frame.contentDocument?.styleSheets.length ?? 0,
        mobileMediaQuery: frame.contentWindow?.matchMedia("(max-width: 600px)").matches,
        sandbox: frame.getAttribute("sandbox"),
        inert: frame.hasAttribute("inert"),
      }));
      assert.equal(mobileViewport.width, 390, "Mobile preview must use a real 390px iframe viewport");
      assert.equal(mobileViewport.mobileMediaQuery, true, "Template media queries must evaluate against the selected mobile viewport");
      assert.ok(mobileViewport.copiedStyleSheets > 0, "Published template stylesheets must be copied into the isolated preview document");
      assert.equal(mobileViewport.sandbox, "allow-same-origin", "Preview iframe must not be granted scripts, forms, popups or top-navigation permissions");
      assert.equal(mobileViewport.inert, true, "Preview sample links and forms must remain non-interactive");
      await page.getByRole("button", { name: "Auto" }).click();
    }
    const rentalPreview = await page.goto(appUrl + "/templates/rent-anything-auto", { waitUntil: "networkidle" });
    await assertMissingPreview(page, rentalPreview);
    const unknownCustomerPreview = await page.goto(appUrl + "/templates/not-a-template", { waitUntil: "networkidle" });
    await assertMissingPreview(page, unknownCustomerPreview);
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
      const customerCatalogue = await page.goto(appUrl + "/templates", { waitUntil: "networkidle" });
      assert.equal(customerCatalogue?.status(), 200, "Customer-facing template catalogue must be reachable");
      assert.match(await page.locator("h1").first().textContent() ?? "", /Start with a design you love/);
      const catalogueTheme = await page.locator(".customer-catalogue-filters").evaluate((node) => {
        const style = getComputedStyle(node);
        return { mode: document.documentElement.dataset.theme, background: style.backgroundColor,
          borderRadius: style.borderRadius, inputBackground: getComputedStyle(node.querySelector("input")).backgroundColor };
      });
      assert.equal(catalogueTheme.background, catalogueTheme.mode === "dark" ? "rgb(30, 41, 59)" : "rgb(255, 255, 255)",
        "Catalogue filters must use the active semantic surface");
      assert.notEqual(catalogueTheme.borderRadius, "0px", "Catalogue filter panel must retain rounded styling");
      assert.equal(catalogueTheme.inputBackground, catalogueTheme.mode === "dark" ? "rgb(17, 28, 48)" : "rgb(255, 255, 255)",
        "Catalogue search field must use the active theme input surface");
      await page.setViewportSize({ width: 390, height: 844 });
      const catalogueColumns = await page.locator(".customer-template-grid").evaluate((node) => getComputedStyle(node).gridTemplateColumns);
      assert.ok(catalogueColumns.split(" ").length <= 1, "Mobile catalogue must remain a single-column layout");
      const galleryHeading = await page.locator(".customer-catalogue-heading h1").evaluate((node) => ({
        color: getComputedStyle(node).color,
        background: getComputedStyle(node.closest(".customer-catalogue-shell")).backgroundColor,
      }));
      assert.ok(contrastRatio(galleryHeading.color, galleryHeading.background) >= 4.5,
        "Template gallery heading must meet WCAG AA contrast in the selected theme");
      await page.goto(appUrl + "/templates", { waitUntil: "networkidle" });
      assert.equal(await page.locator(".customer-template-card").count(), packages.length,
        "Only the three published templates may appear in the customer launch catalogue");
      assert.equal(await page.locator('a[href^="/templates/rent-anything-auto"]').count(), 0,
        "Unpublished RentAnything must not be linked from the customer catalogue");
      for (const template of packages) {
        assert.equal(await page.locator('a[href^="/templates/' + template.slug + '"]').count(), 1,
          "Customer catalogue must link to the published preview for " + template.slug);
      }
      const filteredCatalogue = await page.goto(appUrl + "/templates?q=coaching&category=education", { waitUntil: "networkidle" });
      assert.equal(filteredCatalogue?.status(), 200, "Catalogue filters must remain read-only and available");
      assert.equal(await page.locator(".customer-template-card").count(), 1,
        "Education search/category filters must return SkillBridge");
      assert.match(await page.locator(".customer-template-card").innerText(), /SkillBridge/);
      const businessCatalogue = await page.goto(appUrl + "/templates?category=business", { waitUntil: "networkidle" });
      assert.equal(businessCatalogue?.status(), 200);
      assert.equal(await page.locator(".customer-template-card").count(), 2,
        "Business category must show BioStudio and Gym");
      assert.match((await page.locator(".customer-template-card").allTextContents()).join(" "), /BioStudio/);
      assert.match((await page.locator(".customer-template-card").allTextContents()).join(" "), /Gym Membership Manager/);
      assert.doesNotMatch((await page.locator(".customer-template-card").allTextContents()).join(" "), /RentAnything/);
      assert.deepEqual(mutatingSiteRequests, [], "Customer-facing catalogue and preview issued a site mutation request");
      console.log("PASS: customer catalogue exposes the three published templates with searchable category filters");
      await page.setViewportSize({ width: 1365, height: 900 });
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
    console.log("PASS: real Chromium mounted three approved customer templates and the unpublished internal rental preview");
    console.log("PASS: BioStudio and SkillBridge previews rendered their migrated package content inside the shared editor");
    console.log("PASS: previews expose one Easy Editor with guided template areas and responsive preview");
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
