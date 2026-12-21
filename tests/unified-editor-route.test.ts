import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Unified Studio edit route", () => {
  it("opens the full-viewport Studio workspace without the legacy preview-page toolbar", () => {
    const route = readFileSync(
      new URL("../src/app/dashboard/sites/[siteId]/edit/page.tsx", import.meta.url),
      "utf8",
    );

    expect(route).toContain('className="studio-unified-editor-shell"');
    expect(route).toContain("<OriginalEditorWorkspace");
    expect(route).not.toContain("template-preview-toolbar");
    expect(route).not.toContain("template-preview-shell");

    const editorStyles = readFileSync(
      new URL("../src/site-studio/editor/easy-editing.css", import.meta.url),
      "utf8",
    );
    expect(editorStyles).toContain(".flow-studio-dock{position:sticky;bottom:0;z-index:21;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));");
  });
});
