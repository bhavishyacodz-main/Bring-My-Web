import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemplatePreviewRenderer from "@/features/templates/template-renderers";
import AdvancedEditorControls from "@/features/templates/advanced-editor-controls";
import ReadyMadeSectionPicker from "@/features/templates/ready-made-section-picker";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { updateAdvancedSectionState, updateElementLayout, updateResponsiveSectionStyle } from "@/features/templates/advanced-editor-model";

describe("migrated launch template renderers", () => {
  it("renders the original BioStudio storefront sections and visual root", () => {
    const template = getTemplatePackage("bio-studio")!;
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={template.defaultDocument} />
    );
    expect(html).toContain('class="bio-studio"');
    expect(html).toContain("The Bloom Store");
    expect(html).toContain("bio-card");
    expect(html).toContain("WhatsApp not configured");
  });

  it("renders safe email and telephone links in BioStudio", () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    const header = document.sections.find((section) => section.type === "header")!;
    header.props.showCta = true;
    header.props.ctaHref = "mailto:hello@example.com";
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.primaryCtaHref = "tel:+911234567890";

    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toContain('href="mailto:hello@example.com"');
    expect(html).toContain('href="tel:+911234567890"');
  });

  it("keeps a required contact route visible in the SkillBridge admission renderer", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = {
      ...template.defaultDocument,
      sections: template.defaultDocument.sections.map((section) => section.type === "enquiry_form"
        ? { ...section, props: { ...section.props, showEmail: false, showPhone: false } }
        : section)
    };
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toMatch(/<input(?=[^>]*name="email")(?=[^>]*required="")[^>]*>/);
    expect(html).not.toContain('name="phone"');
  });

  it("requires the phone field when SkillBridge email contact is disabled", () => {
    const template = getTemplatePackage("skillbridge-education")!;
    const document = {
      ...template.defaultDocument,
      sections: template.defaultDocument.sections.map((section) => section.type === "enquiry_form"
        ? { ...section, props: { ...section.props, showEmail: false, showPhone: true } }
        : section)
    };
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toMatch(/<input(?=[^>]*name="phone")(?=[^>]*required="")[^>]*>/);
    expect(html).not.toContain('name="email"');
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

  it("renders Advanced responsive section and element layout overrides", () => {
    const template = getTemplatePackage("bio-studio")!;
    const section = template.defaultDocument.sections.find((item) => typeof item.props.title === "string")!;
    let document = updateResponsiveSectionStyle(template.defaultDocument, section.id, "mobile", { padding: 28, columns: 2 });
    document = updateElementLayout(document, section.id, "props.title", { x: 18, y: 12, width: 360, height: 120 }, "mobile");
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).toContain("@media (max-width: 600px)");
    expect(html).toContain("grid-template-columns:repeat(2,minmax(0,1fr))");
    expect(html).toContain('data-av-path="props.title"');
    expect(html).toContain("translate:18px 12px");
    expect(html).toContain("width:360px");
    expect(html).toContain("height:120px");
    expect(html).toContain("display:inline-block");
  });

  it("omits a section hidden by Advanced Visual state", () => {
    const template = getTemplatePackage("bio-studio")!;
    const section = template.defaultDocument.sections.find((item) => item.type === "products")!;
    const document = updateAdvancedSectionState(template.defaultDocument, section.id, { visible: false });
    const html = renderToStaticMarkup(
      <TemplatePreviewRenderer templateId={template.manifest.id} document={document} />
    );
    expect(html).not.toContain('data-section-id="' + section.id + '"');
  });

  it("renders an accessible renderer-backed Advanced element inventory", () => {
    const template = getTemplatePackage("bio-studio")!;
    const section = template.defaultDocument.sections.find((item) => item.type === "hero")!;
    const otherSection = template.defaultDocument.sections.find((item) => item.id !== section.id)!;
    const otherLabel = otherSection.type.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());
    const html = renderToStaticMarkup(
      <AdvancedEditorControls
        document={template.defaultDocument}
        sectionId={section.id}
        selectedPath="props.headline"
        requiredSectionIds={[]}
        onSelectSection={() => undefined}
        canvasElements={[
          { sectionId: section.id, path: "props.headline", label: "Welcome to our store" },
          { sectionId: section.id, path: "props.subheadline", label: "Discover our collection" },
        ]}
        onSelectElement={() => undefined}
        viewport="desktop"
        onViewportChange={() => undefined}
        onChange={() => undefined}
        onNotice={() => undefined}
      />
    );
    expect(html).toContain('aria-label="Page layers"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain(otherLabel);
    expect(html).toContain("Page structure");
    expect(html).toContain("Welcome to our store");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("props.subheadline");
  });

  it("keeps required sections visible and prevents locked layer edits", () => {
    const template = getTemplatePackage("bio-studio")!;
    const section = template.defaultDocument.sections.find((item) => item.type === "hero")!;
    const lockedDocument = updateAdvancedSectionState(template.defaultDocument, section.id, { locked: true });
    const html = renderToStaticMarkup(
      <AdvancedEditorControls
        document={lockedDocument}
        sectionId={section.id}
        selectedPath="props.headline"
        requiredSectionIds={[section.id]}
        onSelectSection={() => undefined}
        canvasElements={[{ sectionId: section.id, path: "props.headline", label: "Welcome to our store" }]}
        onSelectElement={() => undefined}
        viewport="desktop"
        onViewportChange={() => undefined}
        onChange={() => undefined}
        onNotice={() => undefined}
      />
    );
    expect(html).toMatch(/aria-label="Hide Hero"[^>]*disabled=""/);
    expect(html).toMatch(/aria-label="Unlock Hero"[^>]*checked=""/);
    expect(html).toMatch(/aria-pressed="true"[^>]*disabled=""/);
    expect(html).toMatch(/type="number"[^>]*disabled=""/);
  });


  it("renders only the active template section's ready-made options without applying them", () => {
    const bio = getTemplatePackage("bio-studio")!;
    const bioHero = bio.defaultDocument.sections.find((section) => section.type === "hero")!;
    const bioHtml = renderToStaticMarkup(
      <ReadyMadeSectionPicker templateId={bio.manifest.id} document={bio.defaultDocument} sectionId={bioHero.id} onApply={() => undefined} />
    );
    expect(bioHtml).toContain("Ready-made designs");
    expect(bioHtml).toContain("Full Bleed");
    expect(bioHtml).toContain("Preview design");
    expect(bioHtml).toContain("Apply design");
    expect(bioHtml).not.toContain("Previewing:");
    expect(bioHtml).not.toContain("horizontal-editorial");
    expect(bio.defaultDocument.sections.find((section) => section.id === bioHero.id)?.props.layoutVariant).not.toBe("full-bleed");

    const skill = getTemplatePackage("skillbridge-education")!;
    const skillServices = skill.defaultDocument.sections.find((section) => section.type === "services")!;
    const skillHtml = renderToStaticMarkup(
      <ReadyMadeSectionPicker templateId={skill.manifest.id} document={skill.defaultDocument} sectionId={skillServices.id} onApply={() => undefined} />
    );
    expect(skillHtml).toContain("Horizontal Editorial");
    expect(skillHtml).not.toContain("Full Bleed");
  });

  it("fails closed for unknown renderer IDs", () => {
    const template = getTemplatePackage("bio-studio")!;
    expect(renderToStaticMarkup(
      <TemplatePreviewRenderer templateId="unknown" document={template.defaultDocument} />
    )).toBe("");
  });
});
