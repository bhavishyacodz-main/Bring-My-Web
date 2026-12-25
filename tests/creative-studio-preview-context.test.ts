import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTemplatePackage } from "../src/features/templates/template-registry";
import { createUniversalSimpleEditingManifest } from "../src/site-studio/editor/simple-editor-manifest-adapter";
import { resolveSimpleEditorPreviewSelection } from "../src/site-studio/editor/simple-editor-preview-selection";
import { getSmartStartSteps } from "../src/site-studio/editor/smart-start";

const editorSource = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
const editorStyles = readFileSync(new URL("../src/site-studio/editor/easy-editing.css", import.meta.url), "utf8");
const imageStudio = readFileSync(new URL("../src/site-studio/editor/ImageStudio.jsx", import.meta.url), "utf8");
const editorWorkspace = readFileSync(new URL("../src/features/templates/original-editor-workspace.tsx", import.meta.url), "utf8");
const publishedRenderer = readFileSync(new URL("../src/features/templates/published-template-renderer.tsx", import.meta.url), "utf8");
const previewRenderer = readFileSync(new URL("../src/features/templates/template-renderers.tsx", import.meta.url), "utf8");

type TestSection = { type: string; props: Record<string, unknown> };
type TestDocument = { sections: TestSection[] };
type EditorField = {
  path: string;
  label?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
  collection?: { itemFields?: EditorField[] };
};
type ContractSection = { type: string; editor: EditorField[] };
type EditingContract = {
  sections: ContractSection[];
  simpleEditing: { sections: Array<{ sectionType: string; label: string }> };
};

describe("Creative Studio preview context", () => {
  it("discovers the Gym main website photo from schema-generated editing fields", () => {
    const template = getTemplatePackage("gym-membership-manager");
    expect(template).toBeDefined();
    const document = template!.defaultDocument as TestDocument;
    const contract = createUniversalSimpleEditingManifest(template!.schema, document) as EditingContract;
    const heroFields = contract.sections.find(section => section.type === "hero")?.editor || [];
    expect(heroFields.find(field => field.path === "props.headline")?.label).toBe("Main heading");
    expect(heroFields.find(field => field.path === "props.subheadline")?.label).toBe("Introduce your gym");
    expect(heroFields.find(field => field.path === "props.heroImageAssetId")?.label).toBe("Main website photo");
    expect(heroFields.find(field => field.path === "props.heroImageAssetId")?.helpText).toContain("Choose a photo of your gym");
    expect(heroFields.find(field => field.path === "props.imageStyle")?.options).toContainEqual({ value: "cutout", label: "Person without background" });
    expect(heroFields.find(field => field.path === "props.imageStyle")?.options).toContainEqual({ value: "standard", label: "Regular photo" });
    expect(contract.simpleEditing.sections.find(section => section.sectionType === "services")?.label).toBe("Training services");
    const serviceFields = contract.sections.find(section => section.type === "services")?.editor.find(field => field.path === "props.items")?.collection?.itemFields;
    expect(serviceFields?.find(field => field.path === "title")?.label).toBe("Training service name");
    expect(serviceFields?.find(field => field.path === "assetId")?.label).toBe("Photo");
    const steps = getSmartStartSteps(
      template!.manifest.id,
      document,
      contract.sections,
      { savedDocument: document }
    );
    expect(steps.find(step => step.id === "image")).toMatchObject({
      label: "Main website photo",
      action: "Add your main website photo",
      status: "incomplete",
      where: "In the first part of your home page"
    });
    expect(resolveSimpleEditorPreviewSelection(
      contract,
      document,
      "sec_hero",
      "props.heroImageAssetId"
    )).toMatchObject({
      sectionId: "sec_hero",
      sectionType: "hero",
      itemId: null
    });
    const withoutHome = {
      ...document,
      sections: document.sections.filter(section => section.type !== "hero")
    };
    expect(getSmartStartSteps(template!.manifest.id, withoutHome, contract.sections, { savedDocument: withoutHome })
      .find(step => step.id === "image")).toMatchObject({
        label: "Main website photo",
        available: false
      });
    const savedWithGymName = {
      ...document,
      sections: document.sections.map(section => section.type === "header"
        ? { ...section, props: { ...section.props, brandName: "Northside Fitness" } }
        : section)
    };
    expect(getSmartStartSteps(template!.manifest.id, document, contract.sections, { savedDocument: savedWithGymName })
      .find(step => step.id === "brand")).toMatchObject({
        status: "unsaved",
        savedComplete: true,
        draftComplete: false
      });
  });

  it("opens checklist entries by their step IDs so image tasks select their exact fields", () => {
    expect(editorSource).toContain("getSmartStartSteps(manifest.packageId,document,editingContract.sections");
    expect(editorSource).toContain("openSmartStartStep(step.id)");
    expect(editorSource).toContain("openSmartStartStep(next.id)");
    expect(editorSource).toContain("Next up: ");
    expect(editorSource).toContain("openValidationIssue");
    expect(editorSource).toContain("validationIssueLabel");
    expect(editorSource).toContain("Last change undone. Save your draft to keep this version.");
    expect(editorSource).toContain("Change restored. Save your draft to keep this version.");
    expect(editorSource).toContain("flow-setup-visual");
    expect(editorSource).toContain("Appears: {step.where}");
    expect(editorSource).toContain("Appears: {next.where}");
    expect(editorSource).toContain("openStackEditing(target?.[0] || type)");
    expect(editorSource).toContain('"image":["hero","props.heroImageAssetId"]');
  });

  it("uses one scoped selection highlight and tracks the selected element within the preview", () => {
    expect(editorSource).toContain("const root = previewRootRef.current;");
    expect(editorSource).toContain("new ResizeObserver(updateAnchor)");
    expect(editorSource).toContain('root.scrollTo({ top: root.scrollTop + delta, behavior: "auto" })');
    expect(editorSource).not.toContain('window.document.querySelector(".easy-editing__render")');
    expect(editorSource).not.toContain("target.scrollIntoView");
    expect(editorSource).toContain('target.setAttribute("data-av-selected", "true")');
    expect(editorSource).toContain('target.removeAttribute("data-av-selected")');
    expect(editorSource).toContain("Editing: {previewAnchor.label}");
    expect(editorSource).toContain("data-panel-mode={panelMode}");
    expect(editorSource).toContain("savedPreviewScroll");
    expect(editorSource).toContain("is-label-inside");
    expect(editorSource).toContain("ref={previewRootRef}");
    expect(editorStyles).toContain('.easy-editing__render [data-av-selected="true"]');
    expect(editorStyles).toContain(".easy-editing__preview-selection>span");
    expect(editorStyles).toContain(".easy-editing__preview-selection.is-label-inside>span");
    expect(editorStyles).toContain("border:0!important;box-shadow:none!important");
  });
  it("keeps canvas selection inside the preview and field scrolling inside the floating panel", () => {
    expect(editorSource).toContain("const eventTarget = event.target instanceof Element ? event.target : event.target?.parentElement;");
    expect(editorSource).toContain("previewRoot.contains(eventTarget)");
    expect(editorSource).toContain("if (target && !previewRoot.contains(target)) return;");
    expect(editorSource).toContain('field.closest(".easy-editing__panel-body")');
    expect(editorSource).toContain('panelBody.scrollBy({ top: delta, behavior: "auto" })');
    expect(editorSource).not.toContain('field.scrollIntoView({ block: "center", behavior: "auto" })');
    expect(editorSource).toContain('flowEnabled?(flowSaveFailed?"Retry save":isDirty?"Save changes":"Saved")');
    expect(editorSource).toContain('flowEnabled?"Review & publish":"Publish website"');
  });

  it("keeps the editor preview on the same customer document and template renderer as publication", () => {
    expect(editorWorkspace).toContain("includeSampleContent={false}");
    expect(editorWorkspace).toContain("<TemplatePreviewRenderer templateId={template.manifest.id} document={document}");
    expect(previewRenderer).toContain("<GymMembershipTemplate document={sample.document}");
    expect(publishedRenderer).toContain("<GymMembershipTemplate siteId={siteId} document={document}");
    expect(publishedRenderer).toContain("preview={false}");
  });

  it("uses plain-language photo adjustment controls", () => {
    expect(imageStudio).toContain("Fill photo area");
    expect(imageStudio).toContain("Show entire photo");
    expect(imageStudio).toContain("Move left or right");
    expect(imageStudio).toContain("Move up or down");
    expect(imageStudio).toContain("Reset adjustments");
    expect(editorSource).toContain("sourceUrl={imageStudioRequest.sourceUrl}");
    expect(editorSource).toContain("const adjustExistingPhoto = async");
    expect(editorSource).toContain("Adjust photo");
    expect(imageStudio).toContain("img.crossOrigin=\"anonymous\"");
    expect(editorSource).toContain("imageHasTransparentBackground");
    expect(editorSource).toContain("We found a transparent background and selected Person without background.");
    expect(editorSource).toContain("This looks like a regular photo, so we selected Regular photo.");
  });

  it("uses shared theme tokens for setup statuses and restores dark panel contrast", () => {
    expect(editorStyles).toContain(':root[data-theme="dark"] .easy-editing{--easy-success:#4ADE80');
    expect(editorStyles).toContain(':root[data-theme="dark"] .easy-editing[data-flow-edition="true"]>.easy-editing__panel');
    expect(editorStyles).toContain(':root[data-theme="dark"] .easy-editing[data-flow-edition="true"] .bio-crop-sheet');
    expect(editorStyles).toContain("@media(min-width:761px) and (max-width:1099px)");
    expect(editorStyles).toContain("max-height:min(70dvh,720px)");
    expect(editorSource).not.toContain('color:step.status==="saved"?"#15803d"');
  });
  it("keeps the Gym hero image bounded and distinguishes an editor upload placeholder from a sample image", () => {
    const gymTemplate = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/Template.jsx", import.meta.url), "utf8");
    const gymStyles = readFileSync(new URL("../src/features/templates/packages/gym-membership-manager/v1/styles.css", import.meta.url), "utf8");
    expect(gymTemplate).toContain('!id&&!editorMode?"/template-assets/gym-membership-manager/hero-athlete.svg":"")');
    expect(gymTemplate).toContain("Boolean(assetUrls[hero.heroImageAssetId]||editorMode||!hero.heroImageAssetId)");
    expect(gymStyles).toContain(".gym-public-hero{overflow:hidden;isolation:isolate;min-height:0}");
    expect(gymStyles).toContain("height:clamp(240px,70vw,360px)");
    expect(gymStyles).toContain("font-size:clamp(2rem,8.4vw,3rem)");
    expect(gymStyles).toContain("z-index:10");
  });

  it("keeps mobile editor controls independent from the simulated preview device", () => {
    expect(editorStyles).toContain("@media(max-width:767px)");
    expect(editorStyles).toContain('.easy-editing[data-flow-edition="true"] .ss-preview-device-switch{display:none!important}');
    expect(editorStyles).toContain('.easy-editing[data-flow-edition="true"]>.flow-studio-dock{display:none!important}');
    expect(editorStyles).toContain("Floating panel layout contract: one scroll region and one responsive sizing model.");
    expect(editorStyles).not.toContain("padding-bottom:70dvh");
  });


  it("keeps every floating editing mode on one scroll container and one responsive geometry", () => {
    expect(editorSource).toContain("easy-editing__design-subsection");
    expect(editorSource).not.toContain('className="easy-editing__panel-body flow-content-list"><h3>Home page appearance');
    expect(editorStyles).toContain(".easy-editing[data-flow-edition=\"true\"] > .easy-editing__panel > .easy-editing__panel-body");
    expect(editorStyles).toContain("overscroll-behavior: contain");
    expect(editorStyles).toContain("max-height: min(68dvh, 640px)");
    expect(editorStyles).toContain("@media (min-width: 768px) and (max-width: 1023px)");
    expect(editorStyles).toContain("@media (max-width: 767px)");
    expect(editorStyles).toContain("Keep the palette variant inside the same panel geometry");
  });

});
