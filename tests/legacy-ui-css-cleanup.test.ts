import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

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
