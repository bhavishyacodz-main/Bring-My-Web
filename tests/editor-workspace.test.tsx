import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemplateEditorWorkspace from "@/features/templates/editor-workspace";
import { getTemplatePackage } from "@/features/templates/template-registry";

describe("Easy Editor workspace", () => {
  it.each(["bio-studio", "skillbridge-education"])("renders the single guided editing experience for %s", (templateId) => {
    const template = getTemplatePackage(templateId)!;
    const html = renderToStaticMarkup(
      <TemplateEditorWorkspace
        templateId={template.manifest.id}
        initialDocument={structuredClone(template.defaultDocument)}
      />
    );

    expect(html).toContain("Guided editing");
    expect(html).toContain(template.manifest.name.replace(/&/g, "&amp;"));
    expect(html).toContain('aria-label="Preview size"');
    expect(html).toContain("Live preview");
    expect(html).toContain('aria-label="Visual editor canvas"');
    expect(html).toContain('class="bmw-editor-field"');
    expect(html).toContain("Choose image");
    expect(html).toContain("Image alt text");
    expect(html).not.toContain("Paste image asset ID");
    expect(html).toContain("Undo");
    expect(html).toContain("Redo");
    expect(html).toContain("Add optional section");
    expect(html).toContain(template.manifest.id === "tpl_biostudio_v1" ? "Profile &amp; home" : "Academy identity");
    expect(html).toContain(template.manifest.id === "tpl_biostudio_v1" ? "Storefront editing areas" : "Website editing areas");
    expect(html).not.toContain("Simple editing");
    expect(html).not.toContain("Advanced visual editing");
    expect(html).not.toContain("Professional operations");
    expect(html).not.toContain("bmw-editor-modebar");
    expect(html).not.toContain("bmw-advanced-layer-tree");
    expect(html).not.toContain("Previous element");
    expect(html).not.toContain("Next element");
  });

  it("keeps persisted-draft actions gated by site context and document validity", () => {
    const template = getTemplatePackage("bio-studio")!;
    const preview = renderToStaticMarkup(
      <TemplateEditorWorkspace
        templateId={template.manifest.id}
        initialDocument={structuredClone(template.defaultDocument)}
      />
    );
    const persisted = renderToStaticMarkup(
      <TemplateEditorWorkspace
        templateId={template.manifest.id}
        initialDocument={structuredClone(template.defaultDocument)}
        siteId="site_test_123"
        initialRevision={7}
      />
    );

    expect(preview).not.toContain("Save draft");
    expect(persisted).toContain("Save draft");
  });
});
