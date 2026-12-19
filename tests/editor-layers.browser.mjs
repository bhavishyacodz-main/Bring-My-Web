import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

export async function runEditorLayerBrowserTests({ appUrl, cookieJar, siteId }) {
  const browser = await chromium.launch({ headless: true });
  try {
    const cookies = [...cookieJar.entries()].map(([name, value]) => ({
      name,
      value,
      url: appUrl,
      sameSite: "Lax",
    }));

    const desktop = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    await desktop.addCookies(cookies);
    const page = await desktop.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto(
      `${appUrl}/dashboard/sites/${encodeURIComponent(siteId)}/edit`,
      { waitUntil: "networkidle" },
    );
    assert.equal(response?.status(), 200, "Authenticated editor route did not return HTTP 200");

    // Verify the ready-made picker previews a temporary variant before Apply,
    // and that applying it participates in the existing Undo/Redo history.
    const heroRow = page.locator(".bmw-editor-section-list li").filter({ hasText: "Hero" }).first();
    await heroRow.locator("button").first().click();
    const sectionPicker = page.locator('[aria-label="Ready-made section designs"]');
    await sectionPicker.waitFor();
    const heroCanvasSection = page.locator(".bmw-editor-canvas [data-section-type='hero']").first();
    const originalHeroVariant = await heroCanvasSection.getAttribute("data-layout-variant");
    const heroLayoutSelect = sectionPicker.getByLabel("Hero layout");
    await heroLayoutSelect.selectOption("full-bleed");
    await sectionPicker.getByRole("button", { name: "Preview design" }).click();
    await sectionPicker.getByText("Previewing: Full Bleed").waitFor();
    assert.equal(await heroCanvasSection.getAttribute("data-layout-variant"), originalHeroVariant,
      "Previewing a ready-made section design changed the live editor document before Apply");
    await sectionPicker.getByRole("button", { name: "Apply design" }).click();
    assert.equal(await heroCanvasSection.getAttribute("data-layout-variant"), "full-bleed",
      "Applying a ready-made section design did not update the selected section");
    const undoButton = page.getByRole("button", { name: "Undo", exact: true });
    const redoButton = page.getByRole("button", { name: "Redo", exact: true });
    await undoButton.click();
    assert.equal(await heroCanvasSection.getAttribute("data-layout-variant"), originalHeroVariant,
      "Undo did not restore the original section design");
    await redoButton.click();
    assert.equal(await heroCanvasSection.getAttribute("data-layout-variant"), "full-bleed",
      "Redo did not reapply the ready-made section design");
    await undoButton.click();
    assert.equal(await heroCanvasSection.getAttribute("data-layout-variant"), originalHeroVariant,
      "Final Undo did not restore the original section design");

    // BioStudio keeps its own original button-style choices in the Colours panel.
    await page.getByRole("button", { name: "Easy", exact: true }).click();
    await page.getByRole("button", { name: "Colours & type" }).click();
    await page.getByRole("heading", { name: "Buttons", exact: true }).waitFor();
    const pillStyle = page.getByRole("button", { name: "Pill", exact: true });
    await pillStyle.click();
    assert.equal(await pillStyle.getAttribute("aria-pressed"), "true",
      "BioStudio Pill button style did not become the active choice");
    await undoButton.click();
    assert.equal(await pillStyle.getAttribute("aria-pressed"), "false",
      "Undo did not restore the previous BioStudio button style");
    await redoButton.click();
    assert.equal(await pillStyle.getAttribute("aria-pressed"), "true",
      "Redo did not reapply the BioStudio button style");
    await undoButton.click();
    assert.equal(await pillStyle.getAttribute("aria-pressed"), "false",
      "Final Undo did not restore the original BioStudio button style");

    await page.getByRole("button", { name: /^Advanced/ }).click();

    const layers = page.locator("nav.bmw-advanced-layer-tree:visible").last();
    await layers.waitFor();
    const disclosures = layers.locator(".bmw-advanced-layer-disclosure");
    assert.ok(await disclosures.count() > 1, "Expected multiple section layers");
    const firstDisclosure = disclosures.first();
    if (await firstDisclosure.getAttribute("aria-expanded") !== "true") {
      await firstDisclosure.click();
    }
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "true",
      "The disclosure must be expanded before keyboard collapse is tested");

    await firstDisclosure.focus();
    assert.equal(await firstDisclosure.evaluate((node) => node === document.activeElement), true,
      "Section disclosure did not receive keyboard focus");
    await firstDisclosure.press("Space");
    await page.waitForFunction((node) => node.getAttribute("aria-expanded") === "false",
      await firstDisclosure.elementHandle());
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "false",
      "Space did not collapse the focused section layer");
    await firstDisclosure.press("Enter");
    await page.waitForFunction((node) => node.getAttribute("aria-expanded") === "true",
      await firstDisclosure.elementHandle());
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "true",
      "Enter did not expand the focused section layer");

    await firstDisclosure.focus();
    await page.keyboard.press("Tab");
    const firstSectionSelect = layers.locator(".bmw-advanced-layer-select").first();
    assert.equal(await firstSectionSelect.evaluate((node) => node === document.activeElement), true,
      "Tab did not move focus from the disclosure to section selection");

    const firstElement = layers.locator(".bmw-advanced-layer-element").first();
    await firstElement.waitFor();
    await firstElement.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".bmw-editor-canvas").evaluate(
      (node) => node === document.activeElement,
    ), true, "Keyboard selection of an element from Layers did not restore focus to the canvas");
    await page.waitForFunction(() =>
      document.querySelector(".bmw-advanced-layer-element[aria-pressed='true']") !== null,
    );
    assert.equal(await layers.locator(".bmw-advanced-layer-element[aria-pressed='true']").count(), 1,
      "Selected element layer did not expose exactly one selected state");

    const secondSectionSelect = layers.locator(".bmw-advanced-layer-select").nth(1);
    await secondSectionSelect.focus();
    await page.keyboard.press("Enter");
    assert.equal(await secondSectionSelect.getAttribute("aria-current"), "true",
      "Keyboard section selection did not update the current-layer indicator");
    const secondSectionRow = secondSectionSelect.locator('xpath=ancestor::li[contains(@class, "bmw-advanced-layer-section")]');
    assert.equal(await secondSectionRow.locator(".bmw-advanced-layer-disclosure").getAttribute("aria-expanded"), "true",
      "Selecting a section did not automatically expand its layer to reveal its elements");
    const selectedPathStatus = page.locator(".bmw-editor-selected-path").last();
    await selectedPathStatus.waitFor();
    assert.match(await selectedPathStatus.textContent() ?? "",
      /^Selected section:/, "Selecting another section did not clear element selection");

    const visibilityInputs = layers.locator('input[type="checkbox"][aria-label^="Hide "]');
    let optionalVisibility = null;
    for (let index = 0; index < await visibilityInputs.count(); index += 1) {
      const candidate = visibilityInputs.nth(index);
      if (await candidate.isEnabled()) {
        optionalVisibility = candidate;
        break;
      }
    }
    assert.ok(optionalVisibility, "Expected at least one optional section with an enabled visibility control");
    const initialSectionRow = optionalVisibility.locator(
      'xpath=ancestor::li[contains(@class, "bmw-advanced-layer-section")]',
    );
    const sectionName = (await optionalVisibility.getAttribute("aria-label") ?? "").replace(/^Hide /, "");
    const sectionDisclosure = initialSectionRow.locator(".bmw-advanced-layer-disclosure");
    const elementListId = await sectionDisclosure.getAttribute("aria-controls");
    assert.ok(elementListId?.startsWith("bmw-layer-elements-"), "Could not resolve the section layer identity");
    const sectionId = elementListId.slice("bmw-layer-elements-".length);
    // Anchor subsequent lookups to the stable section identity. The Hide checkbox
    // is replaced by a Show checkbox after the visibility state changes.
    const sectionRow = layers.locator(`.bmw-advanced-layer-section[data-section-id="${sectionId}"]`);
    const canvasSection = page.locator(`.bmw-editor-canvas [data-section-id="${sectionId}"]`);
    assert.equal(await canvasSection.count(), 1, `${sectionName} should initially be present in the preview`);
    await optionalVisibility.focus();
    await page.keyboard.press("Space");
    await canvasSection.waitFor({ state: "detached" });
    const showControl = sectionRow.locator('input[type="checkbox"][aria-label^="Show "]');
    await showControl.focus();
    await page.keyboard.press("Space");
    await canvasSection.waitFor({ state: "attached" });

    const disabledVisibility = layers.locator('input[type="checkbox"][aria-label^="Hide "]:disabled');
    assert.ok(await disabledVisibility.count() > 0,
      "Required section visibility safeguards were not exposed as disabled controls");

    // The first row is the required Header section, whose lock state is protected.
    // Use the optional Hero section to verify that locking is genuinely actionable.
    const firstRow = layers.locator(".bmw-advanced-layer-section").nth(1);
    const firstRowDisclosure = firstRow.locator(".bmw-advanced-layer-disclosure");
    if (await firstRowDisclosure.getAttribute("aria-expanded") !== "true") {
      await firstRowDisclosure.focus();
      await firstRowDisclosure.press("Space");
      await expect(firstRowDisclosure).toHaveAttribute("aria-expanded", "true");
    }
    const firstRowElement = firstRow.locator(".bmw-advanced-layer-element").first();
    await firstRowElement.focus();
    await firstRowElement.press("Enter");
    await expect(firstRowElement).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".bmw-editor-selected-path").last()).toContainText("Selected element:");
    // Use a stable checkbox locator because its accessible name changes from
    // "Lock" to "Unlock" as the checked state changes.
    const lockCheckbox = firstRow.locator('input[type="checkbox"]').nth(1);
    await lockCheckbox.check();
    await expect(lockCheckbox).toBeChecked();
    await expect(firstRow.locator(".bmw-advanced-layer-element").first()).toBeDisabled();
    const activeAdvancedControls = layers.locator("xpath=..");
    const lockedElementLayout = activeAdvancedControls.getByLabel("Horizontal position");
    await expect(lockedElementLayout).toBeDisabled();

    await lockCheckbox.uncheck();
    await expect(lockCheckbox).not.toBeChecked();
    await expect(firstRow.locator(".bmw-advanced-layer-element").first()).toBeEnabled();
    await expect(lockedElementLayout).toBeEnabled();


    // Exercise real pointer movement against an editable element in a different section.
    const canvas = page.locator(".bmw-editor-canvas");
    const findCrossSectionPair = async (alignmentEdge) => page.locator(".bmw-editor-canvas [data-av-path]").evaluateAll((nodes, options) => {
      const entries = nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          node,
          sectionId: node.closest("[data-section-id]")?.getAttribute("data-section-id"),
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
          path: node.getAttribute("data-av-path"),
        };
      }).filter((entry) => entry.sectionId && entry.path && entry.rect.width >= 60 && entry.rect.height >= 40);
      let best = null;
      for (const target of entries) for (const sibling of entries) {
        if (target === sibling || target.sectionId === sibling.sectionId) continue;
        const difference = options.alignmentEdge === "left"
          ? sibling.rect.left - target.rect.left
          : sibling.rect.right - target.rect.right;
        if (Math.abs(difference) < 24 || Math.abs(difference) > 120) continue;
        if (!best || Math.abs(difference) < Math.abs(best.difference)) best = { target, sibling, difference };
      }
      if (!best) return null;
      return {
        targetSection: best.target.sectionId, targetPath: best.target.path,
        siblingSection: best.sibling.sectionId, siblingPath: best.sibling.path,
        target: best.target.rect, sibling: best.sibling.rect, difference: best.difference,
      };
    }, { alignmentEdge });
    const movementPair = await findCrossSectionPair("left");
    assert.ok(movementPair, "Could not find visible editable elements in separate sections for a real cross-section alignment drag");
    const movementTarget = canvas.locator(`[data-section-id="${movementPair.targetSection}"] [data-av-path="${movementPair.targetPath}"]`);
    await movementTarget.scrollIntoViewIfNeeded();
    const movementRect = await movementTarget.boundingBox();
    assert.ok(movementRect, "Cross-section movement target has no browser bounding box");
    const movementStart = { x: movementRect.x + movementRect.width / 2, y: movementRect.y + movementRect.height / 2 };
    const originalMovementX = movementRect.x;
    const movementDelta = movementPair.difference + 5;
    await page.mouse.move(movementStart.x, movementStart.y);
    await page.mouse.down();
    await page.mouse.move(movementStart.x + movementDelta, movementStart.y, { steps: 6 });
    const movementGuide = canvas.locator(".bmw-editor-snap-guide--vertical");
    await movementGuide.waitFor({ state: "attached" });
    await page.mouse.up();
    assert.ok(await movementGuide.count() > 0, "Cross-section pointer movement did not retain its alignment guide");
    const movedRect = await movementTarget.boundingBox();
    assert.ok(movedRect && Math.abs(movedRect.x - originalMovementX) >= 8,
      "Cross-section drag did not commit a visible geometry change");
    await undoButton.click();
    const undoneMovementRect = await movementTarget.boundingBox();
    assert.ok(undoneMovementRect && Math.abs(undoneMovementRect.x - originalMovementX) <= 2,
      "Undo did not restore the element's pre-drag position");
    await redoButton.click();
    const redoneMovementRect = await movementTarget.boundingBox();
    assert.ok(redoneMovementRect && movedRect && Math.abs(redoneMovementRect.x - movedRect.x) <= 2,
      "Redo did not restore the cross-section drag position");

    // Resize the right edge until it is five pixels short of a different section's right edge.
    const resizePair = await findCrossSectionPair("right");
    assert.ok(resizePair, "Could not find cross-section elements with a measurable right-edge resize alignment");
    const resizeTarget = canvas.locator(`[data-section-id="${resizePair.targetSection}"] [data-av-path="${resizePair.targetPath}"]`);
    await resizeTarget.scrollIntoViewIfNeeded();
    const resizeRect = await resizeTarget.boundingBox();
    assert.ok(resizeRect, "Cross-section resize target has no browser bounding box");
    const originalWidth = resizeRect.width;
    const resizeStart = { x: resizeRect.x + resizeRect.width - 2, y: resizeRect.y + resizeRect.height / 2 };
    const resizeDelta = resizePair.difference - 5;
    await page.mouse.move(resizeStart.x, resizeStart.y);
    await page.mouse.down();
    await page.mouse.move(resizeStart.x + resizeDelta, resizeStart.y, { steps: 6 });
    const resizeGuide = canvas.locator(".bmw-editor-snap-guide--vertical");
    await resizeGuide.waitFor({ state: "attached" });
    await page.mouse.up();
    const resizedRect = await resizeTarget.boundingBox();
    assert.ok(resizedRect && Math.abs(resizedRect.width - originalWidth) >= 16,
      "Live cross-section resize did not commit a meaningful width change");
    await undoButton.click();
    const undoneResizeRect = await resizeTarget.boundingBox();
    assert.ok(undoneResizeRect && Math.abs(undoneResizeRect.width - originalWidth) <= 2,
      "Undo did not restore the element's pre-resize width");
    await redoButton.click();
    const redoneResizeRect = await resizeTarget.boundingBox();
    assert.ok(redoneResizeRect && resizedRect && Math.abs(redoneResizeRect.width - resizedRect.width) <= 2,
      "Redo did not restore the cross-section snapped width");
    console.log("PASS: real Chromium pointer drag aligned an editable element to a different section");
    console.log("PASS: real Chromium Undo/Redo restored and reapplied cross-section movement and resize geometry");
    console.log("PASS: real Chromium right-edge resize displayed a cross-section guide and committed the snapped width");

    assert.deepEqual(pageErrors, [], "Browser page raised an uncaught runtime error");
    await desktop.close();

    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await mobile.addCookies(cookies);
    const mobilePage = await mobile.newPage();
    const mobileResponse = await mobilePage.goto(
      `${appUrl}/dashboard/sites/${encodeURIComponent(siteId)}/edit`,
      { waitUntil: "networkidle" },
    );
    assert.equal(mobileResponse?.status(), 200, "Mobile editor route did not return HTTP 200");
    await mobilePage.getByRole("button", { name: /^Advanced/ }).tap();
    const mobileLayers = mobilePage.getByRole("navigation", { name: "Page layers" });
    const mobileDisclosure = mobileLayers.locator(".bmw-advanced-layer-disclosure").first();
    const touchBox = await mobileDisclosure.boundingBox();
    assert.ok(touchBox && touchBox.height >= 44,
      "Section disclosure touch target is smaller than the 44px minimum");
    await mobileDisclosure.tap();
    assert.equal(await mobileDisclosure.getAttribute("aria-expanded"), "false",
      "Touch activation did not collapse a section layer");
    await mobileDisclosure.tap();
    assert.equal(await mobileDisclosure.getAttribute("aria-expanded"), "true",
      "Touch activation did not expand a section layer");

    const mobileOptional = mobileLayers.locator('input[type="checkbox"][aria-label^="Hide "]:not(:disabled)').first();
    const mobileVisibilityTarget = mobileOptional.locator("xpath=ancestor::label");
    const visibilityBox = await mobileVisibilityTarget.boundingBox();
    assert.ok(visibilityBox && visibilityBox.height >= 44,
      "Visibility toggle touch target is smaller than the 44px minimum");
    const initialMobileRow = mobileOptional.locator(
      "xpath=ancestor::li[contains(concat(' ', normalize-space(@class), ' '), ' bmw-advanced-layer-section ')]",
    );
    const mobileElementsId = await initialMobileRow.locator(
      ".bmw-advanced-layer-disclosure",
    ).getAttribute("aria-controls");
    assert.ok(mobileElementsId, "Optional section layer is missing its stable elements-list ID");
    // Resolve the row from its stable disclosure ID, not the Hide checkbox,
    // whose accessible name changes to Show after the first tap.
    const mobileRow = mobileLayers.locator(
      `.bmw-advanced-layer-disclosure[aria-controls="${mobileElementsId}"]`,
    ).locator(
      "xpath=ancestor::li[contains(concat(' ', normalize-space(@class), ' '), ' bmw-advanced-layer-section ')]",
    );
    await mobileVisibilityTarget.tap();
    const mobileShow = mobileRow.locator('input[type="checkbox"][aria-label^="Show "]');
    assert.equal(await mobileShow.isChecked(), false,
      "Touch activation did not hide an optional section");
    await mobileShow.locator("xpath=ancestor::label").tap();
    assert.equal(await mobileRow.locator('input[type="checkbox"][aria-label^="Hide "]').isChecked(), true,
      "Touch activation did not restore section visibility");
    const mobileElement = mobileLayers.locator(".bmw-advanced-layer-element").first();
    assert.equal(await mobileElement.count() > 0, true,
      "Mobile layer hierarchy did not expose a renderer-backed element to test");
    const elementBox = await mobileElement.boundingBox();
    assert.ok(elementBox && elementBox.height >= 48,
      "Mobile element layer touch target is smaller than the 48px minimum");
    await mobileElement.tap();
    assert.equal(await mobilePage.locator(".bmw-editor-canvas").evaluate(
      (node) => node === document.activeElement,
    ), true, "Touch selection did not restore focus to the canvas");
    assert.equal(await mobileElement.getAttribute("aria-pressed"), "true",
      "Touch selection did not mark the mobile element layer as selected");
    await mobile.close();

    console.log("PASS: Chromium browser exercised real authenticated editor section and element layers");
    console.log("PASS: Enter/Space expand-collapse, Tab order, selection indicators, section selection and canvas focus restoration");
    console.log("PASS: live preview visibility, required-section visibility guard, and locked element/layout safeguards");
    console.log("PASS: mobile touch activation, visibility restoration, 44px disclosure/visibility targets, and 48px element target with focus restoration");
  } finally {
    await browser.close();
  }
}
