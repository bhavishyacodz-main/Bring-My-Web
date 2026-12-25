import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import GuidedStudio from "../src/site-studio/editor/GuidedStudio.jsx";
import { getTemplatePackage } from "../src/features/templates/template-registry";

describe("Guided Studio accessible setup controls", () => {

  it("shows field-specific validation paths and an explicit editor recovery action", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const manifest = {
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    };
    const document = structuredClone(template.defaultDocument);
    const html = renderToStaticMarkup(
      <GuidedStudio
        manifest={manifest}
        document={document}
        display={{ document, assetUrls: {} }}
        Renderer={() => <div>Live website</div>}
        device="mobile"
        onDevice={() => undefined}
        onAnswer={() => undefined}
        onPalette={() => undefined}
        onResetPalette={() => undefined}
        onDone={() => undefined}
        onFixValidation={() => undefined}
        validationIssues={[{ path: "sections[0].props.brandName", message: "Enter your gym name." }]}
        status="Draft needs attention"
        busy={false}
        error=""
      />,
    );
    expect(html).toContain("Your website needs a few fixes before it can be saved.");
    expect(html).toContain("section 0 props brandName");
    expect(html).toContain("Enter your gym name.");
    expect(html).toContain("Fix in editor");
  });

  it.each(["bio-studio", "skillbridge-education", "rent-anything-auto"])("renders labelled, touch-sized setup controls for %s", (templateId) => {
    const template = getTemplatePackage(templateId)!;
    const manifest = {
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    };
    const document = structuredClone(template.defaultDocument);
    const html = renderToStaticMarkup(
      <GuidedStudio
        manifest={manifest}
        document={document}
        display={{ document, assetUrls: {} }}
        Renderer={() => <div>Live website</div>}
        device="mobile"
        onDevice={() => undefined}
        onAnswer={() => undefined}
        onPalette={() => undefined}
        onResetPalette={() => undefined}
        onDone={() => undefined}
        onFixValidation={() => undefined}
        status="Draft ready"
        busy={false}
        error=""
        progressKey="guided-accessibility-test"
      />,
    );

    expect(html).toContain('aria-label="Live website preview"');
    expect(html).toContain('title="Guided website preview"');
    expect(html).toContain('aria-label="Website setup"');
    expect(html).toContain('for="guided-answer"');
    expect(html).toContain('aria-label="Website setup progress"');
    expect(html).toContain("Skip setup");
    expect(html).toContain("Save your draft before leaving the editor.");
  });
});
