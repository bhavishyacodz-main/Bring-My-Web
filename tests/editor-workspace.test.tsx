import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemplateEditorWorkspace from "@/features/templates/editor-workspace";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { getNumericInputConstraints, parseNumericInput } from "@/features/templates/collection-field-controls";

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

  it.each(["bio-studio", "skillbridge-education"])("exposes validated website title and description controls for %s", (templateId) => {
    const template = getTemplatePackage(templateId)!;
    const html = renderToStaticMarkup(
      <TemplateEditorWorkspace
        templateId={template.manifest.id}
        initialDocument={structuredClone(template.defaultDocument)}
      />
    );

    expect(html).toContain('aria-label="Website details"');
    expect(html).toContain('id="bmw-site-title"');
    expect(html).toContain('id="bmw-site-description"');
    expect(html).toContain('maxLength="120"');
    expect(html).toContain('maxLength="320"');
    expect(html).toContain(template.defaultDocument.site.title);
    expect(html).toContain(template.defaultDocument.site.description);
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
    expect(persisted).toContain("Website publishing");
    expect(persisted).toContain("Checking your website status…");
    // Readiness is fetched after mount; server-rendered markup must not offer
    // publishing until the entitlement and document gates have been checked.
    expect(persisted).toContain("Check status to publish");
    expect(persisted).not.toContain("Publish website");
    expect(persisted).toContain("disabled");
    expect(preview).not.toContain("Publishing and version history");
  });

  it("parses numeric drafts against JSON Schema constraints", () => {
    const integerSchema = { type: "integer", minimum: 1, maximum: 5 };
    expect(parseNumericInput("", integerSchema)).toBeUndefined();
    expect(parseNumericInput(" ", integerSchema)).toBeUndefined();
    expect(parseNumericInput("2.5", integerSchema)).toBeUndefined();
    expect(parseNumericInput("0", integerSchema)).toBeUndefined();
    expect(parseNumericInput("6", integerSchema)).toBeUndefined();
    expect(parseNumericInput("Infinity", integerSchema)).toBeUndefined();
    expect(parseNumericInput("3", integerSchema)).toBe(3);
    expect(parseNumericInput("0.3", { type: "number", multipleOf: 0.1 })).toBeCloseTo(0.3);
    expect(parseNumericInput("0.35", { type: "number", multipleOf: 0.1 })).toBeUndefined();
  });

  it("maps only numeric schema bounds to native input constraints", () => {
    expect(getNumericInputConstraints({ type: "integer", minimum: 1, maximum: 8, maxLength: 2 }))
      .toEqual({ min: 1, max: 8, step: 1 });
    expect(getNumericInputConstraints({ type: "number", maxLength: 4 }))
      .toEqual({ min: undefined, max: undefined, step: undefined });
    expect(getNumericInputConstraints({ type: "number", multipleOf: 0.25 }))
      .toEqual({ min: undefined, max: undefined, step: 0.25 });
  });
});
