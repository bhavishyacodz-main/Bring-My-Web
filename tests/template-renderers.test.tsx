import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemplatePreviewRenderer from "@/features/templates/template-renderers";
import { getTemplatePackage } from "@/features/templates/template-registry";

describe("migrated launch template renderers", () => {
  it("renders the original BioStudio storefront sections and visual root", () => {
    const template = getTemplatePackage("bio-studio")!;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={template.defaultDocument} />
    );
    expect(html).toContain('class="bio-studio"');
    expect(html).toContain("Your Little Shop");
    expect(html).toContain("bio-card");
    expect(html).toContain("WhatsApp not configured");
  });

  it("renders the original SkillBridge education sections and responsive visual root", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={template.defaultDocument} />
    );
    expect(html).toContain('class="skillbridge-template"');
    expect(html).toContain("Bright Future Academy");
    expect(html).toContain("dimw-hero");
    expect(html).toContain("dimw-enquiry");
    expect(html).toContain("dimw-pricing");
  });

  it("fails closed for unknown renderer IDs", () => {
    const template = getTemplatePackage("bio-studio")!;
    expect(renderToStaticMarkup(
      <TemplatePreviewRenderer templateId="unknown" document={template.defaultDocument} />
    )).toBe("");
  });
});
