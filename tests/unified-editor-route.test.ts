import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Unified Studio edit route", () => {
  it("opens the full-viewport Studio workspace without the legacy preview-page toolbar", () => {
    const route = readFileSync(
      new URL("../src/app/dashboard/sites/[siteId]/edit/page.tsx", import.meta.url),
      "utf8",
    );

    expect(route).toContain('className="studio-unified-editor-shell"');
    expect(route).toContain("<OriginalEditorWorkspace");
    expect(route).toContain("searchParams: Promise<{ returnTo?: string | string[] }>");
    expect(route).toContain("candidate.startsWith(\"//\")");
    expect(route).toContain("returnTo={returnTo}");
    expect(route).not.toContain("template-preview-toolbar");
    expect(route).not.toContain("template-preview-shell");

    const workspace = readFileSync(
      new URL("../src/features/templates/original-editor-workspace.tsx", import.meta.url),
      "utf8",
    );
    expect(workspace).toContain("EasyEditingTemplateEditor");
    expect(workspace).toContain("router.replace(returnTo)");
    expect(workspace).not.toContain("UniversalSimpleTemplateEditor");

    for (const legacyPath of [
      "../src/site-studio/editor/SchemaDrivenTemplateEditor.jsx",
      "../src/site-studio/editor/UniversalSimpleTemplateEditor.jsx",
      "../src/site-studio/editor/SimpleEditorInspector.jsx",
      "../src/site-studio/editor/StackModePanel.jsx",
    ]) {
      expect(existsSync(new URL(legacyPath, import.meta.url))).toBe(false);
    }

    const editorStyles = readFileSync(
      new URL("../src/site-studio/editor/easy-editing.css", import.meta.url),
      "utf8",
    );
    expect(editorStyles).toContain(".flow-studio-dock{position:sticky;bottom:0;z-index:21;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));");
    expect(editorStyles).toContain(".flow-studio-dock--gym { grid-template-columns: repeat(4, minmax(0, 1fr)); }");
  });
});
