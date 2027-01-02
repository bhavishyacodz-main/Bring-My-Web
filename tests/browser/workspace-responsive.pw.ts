import { expect, test } from "@playwright/test";

const siteId = process.env.BMW_UI_SITE_ID as string;
const gymSiteId = process.env.BMW_UI_GYM_SITE_ID as string;
const gymPublicPath = process.env.BMW_UI_GYM_PUBLIC_PATH as string;

const viewports = [
  { width: 320, height: 640 },
  { width: 360, height: 800 },
  { width: 393, height: 852 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const authenticatedRoutes = [
  "/dashboard",
  "/dashboard/billing?site=" + encodeURIComponent(siteId),
  "/dashboard/enquiries?site=" + encodeURIComponent(siteId),
  "/dashboard/settings",
  "/templates",
  "/dashboard/sites/" + encodeURIComponent(siteId) + "/edit",
  "/dashboard/sites/" + encodeURIComponent(gymSiteId) + "/gym",
  gymPublicPath,
];

for (const route of ["/", "/login", "/signup"]) {
  for (const theme of ["light", "dark"] as const) {
    for (const viewport of viewports) {
      test("public " + route + " has no page overflow at " + viewport.width + "px in " + theme, async ({ browser }) => {
        const context = await browser.newContext({
          viewport,
          storageState: { cookies: [], origins: [] },
        });
        const page = await context.newPage();
        const pageErrors: string[] = [];
        const consoleErrors: string[] = [];
        page.on("pageerror", error => pageErrors.push(error.message));
        page.on("console", message => {
          if (message.type() === "error") consoleErrors.push(message.text());
        });
        await page.addInitScript((value) => localStorage.setItem("bmw-theme", value), theme);
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("body")).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
        }));
        expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
        await context.close();
      });
    }
  }
}

for (const route of authenticatedRoutes) {
  for (const theme of ["light", "dark"] as const) {
    for (const viewport of viewports) {
      test(route + " has no page overflow at " + viewport.width + "px in " + theme, async ({ page }) => {
        const pageErrors: string[] = [];
        const consoleErrors: string[] = [];
        page.on("pageerror", error => pageErrors.push(error.message));
        page.on("console", message => {
          if (message.type() === "error") consoleErrors.push(message.text());
        });
        await page.setViewportSize(viewport);
        await page.addInitScript((value) => localStorage.setItem("bmw-theme", value), theme);
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("body")).toBeVisible();
        await expect(page).not.toHaveURL(/\/login(?:[?#]|$)/);
        await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
        }));
        expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
        const unnamedButtons = await page.locator("button").evaluateAll(buttons =>
          buttons.filter(button => {
            const element = button as HTMLButtonElement;
            return !element.innerText.trim() &&
              !element.getAttribute("aria-label")?.trim() &&
              !element.getAttribute("aria-labelledby")?.trim() &&
              !element.getAttribute("title")?.trim();
          }).length,
        );
        expect(unnamedButtons).toBe(0);
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
        if (viewport.width <= 430) {
          const firstField = page.locator('input:not([type="hidden"]):visible, textarea:visible').first();
          if (await firstField.count()) {
            await firstField.focus();
            await expect(firstField).toBeFocused();
            const afterFocus = await page.evaluate(() => ({
              viewport: document.documentElement.clientWidth,
              document: document.documentElement.scrollWidth,
            }));
            expect(afterFocus.document).toBeLessThanOrEqual(afterFocus.viewport + 1);
          }
        }
        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
      });
    }
  }
}

test("workspace appearance control offers System, Light and Dark", async ({ page }) => {
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const appearance = page.getByRole("combobox", { name: "Appearance" });
  await expect(appearance).toBeVisible();
  await appearance.selectOption("dark");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await appearance.selectOption("light");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
  await appearance.selectOption("system");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toMatch(/^(light|dark)$/);
});

test("shared workspace header is accessible across mobile, short and desktop viewports", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const opener = page.getByRole("button", { name: "Open navigation menu" });
  const drawer = page.getByRole("dialog", { name: "Workspace navigation" });
  const mainNavigation = drawer.getByRole("navigation", { name: "Main", exact: true });
  await opener.click();
  await expect(drawer).toBeVisible();
  await expect.poll(() => drawer.evaluate(el => el.clientHeight / innerHeight)).toBeLessThan(.75);
  await expect(opener).toHaveAttribute("aria-expanded", "true");
  await expect(mainNavigation.getByRole("link")).toHaveCount(5);
  await expect(mainNavigation.getByRole("link", { name: "My Sites" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");

  const signOut = drawer.getByRole("button", { name: "Sign out", exact: true });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport();
  const appearance = drawer.getByRole("combobox", { name: "Appearance" });
  await appearance.selectOption("dark");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await appearance.selectOption("light");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");

  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await expect(opener).toHaveAttribute("aria-expanded", "false");
  await expect(opener).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");

  await opener.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(drawer).not.toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeVisible();
  await expect.poll(() => page.locator(".workspace-navigation").evaluate(el => el.clientHeight)).toBeLessThan(80);
  await expect.poll(() => page.locator(".workspace-main").evaluate(el => el.getBoundingClientRect().left)).toBe(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toHaveCount(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await opener.click();
  await expect(drawer).toBeVisible();
  await mainNavigation.getByRole("link", { name: "Templates" }).click();
  await expect(page).toHaveURL(/\/templates(?:[?#]|$)/);
  await expect(drawer).not.toBeVisible();
});
