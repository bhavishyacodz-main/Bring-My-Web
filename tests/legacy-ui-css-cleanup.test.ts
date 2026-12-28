import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = ["src/app/globals.css", "src/features/billing/commerce.css", "src/app/templates/catalogue.css"]
    .map(path => readFileSync(path, "utf8")).join("\n");

describe("global stylesheet cleanup", () => {
  it("does not reintroduce confirmed orphaned legacy page selectors", () => {
    for (const selector of [".welcome-panel", ".dashboard-panel", ".page-footer", ".template-preview-stage", ".workspace-welcome", ".workspace-stats", ".workspace-stat-card", ".stat-icon", ".stat-label", ".stat-word", ".workspace-tip-card", ".projects-heading", ".project-count", ".project-empty", ".empty-art", ".project-list", ".project-row", ".project-thumb", ".project-copy", ".project-open"]) {
      expect(css).not.toContain(selector);
    }
  });

  it("retains the active marketing, workspace, editor, media and customer preview styles", () => {
    for (const selector of [".marketing-shell", ".workspace-shell", ".bmw-editor", ".bmw-media-dialog", ".customer-template-preview"]) {
      expect(css).toContain(selector);
    }
  });
});
