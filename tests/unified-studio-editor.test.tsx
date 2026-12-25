import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import EasyEditingTemplateEditor from "@/site-studio/editor/EasyEditingTemplateEditor.jsx";
import { getTemplatePackage, listTemplatePackages } from "@/features/templates/template-registry";
import type { SiteDocument } from "@/features/templates/template-types";
import { guidedPalettes, guidedQuestions } from "@/site-studio/editor/guided-studio.js";
import { validateSiteDocument } from "@/site-studio/schema/validate-site-document.js";
import { createUniversalSimpleEditingManifest } from "@/site-studio/editor/simple-editor-manifest-adapter.js";

describe("Gym Creative Studio navigation and responsive defaults", () => {
  it("adds a dedicated Gym destination and keeps history actions in the More menu", () => {
    const template = getTemplatePackage("gym-membership-manager")!;
    const manifest = {
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    };
    const html = renderToStaticMarkup(
      <EasyEditingTemplateEditor
        manifest={manifest}
        templateName={template.manifest.name}
        initialDocument={structuredClone(template.defaultDocument)}
        recoveredDocument={structuredClone(template.defaultDocument)}
        Renderer={() => <div>Gym website preview</div>}
        onUploadImage={async () => ({ assetId: "ast_gym_studio", publicUrl: "/gym-image" })}
        onSave={async () => ({ revision: 1 })}
        onPublish={async () => undefined}
        onExit={() => undefined}
        onDirtyChange={() => undefined}
        onValidationChange={() => undefined}
        recoveryScope="gym-studio-navigation"
        recoveryRevision={1}
        recoveryStatus="none"
      />,
    );
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
    expect(html).toContain('class="flow-studio-dock flow-studio-dock--gym"');
    expect(html).toContain("<strong>Gym Manager</strong>");
    expect(source).toContain('gymManagerHref?"Membership tools":"Unavailable for this website"');
    expect(html).toContain('<summary aria-label="More editing actions"><span aria-hidden="true">⋯</span> More options</summary>');
    expect(html).toContain("Undo");
    expect(html).toContain("Redo");
    expect(source).toContain('const [previewDevice,setPreviewDevice]=useState(()=>{');
    expect(source).toContain('if(["desktop","tablet","mobile"].includes(resumeContext?.device))return resumeContext.device;');
    expect(source).toContain('typeof window!=="undefined"&&window.matchMedia?.("(max-width: 760px)").matches?"mobile":"auto"');
    expect(source).not.toContain('setPreviewDevice("mobile");},[resumeContext?.device]);');
    expect(source).toContain('window.location.assign(gymManagerHref)');
    expect(source).toContain("Business information");
    expect(source).toContain('!smartStartDismissed');
    expect(source).toContain('{completed} of {smartStartSteps.length} tasks completed');
    expect(source).toContain('<ThemeToggleButton className="easy-editing__secondary" />');
    const guidedSource = readFileSync(new URL("../src/site-studio/editor/GuidedStudio.jsx", import.meta.url), "utf8");
    expect(guidedSource).toContain("background:transparent;color-scheme:light}#guided-site-root{min-height:100vh;background:transparent}");
    const editorStyles = readFileSync(new URL("../src/site-studio/editor/easy-editing.css", import.meta.url), "utf8");
    expect(editorStyles).toContain("height:clamp(240px,40dvh,360px)");
    expect(source).not.toContain('Gym &amp; contact details');
    expect(source).toContain('window.requestAnimationFrame(()=>window.requestAnimationFrame');
    const editPage = readFileSync(new URL("../src/app/dashboard/sites/[siteId]/edit/page.tsx", import.meta.url), "utf8");
    const workspace = readFileSync(new URL("../src/features/templates/original-editor-workspace.tsx", import.meta.url), "utf8");
    expect(editPage).toContain('<SitePublicId publicId={draft.publicId} compact />');
    const themeControl = readFileSync(new URL("../src/features/theme/theme-control.tsx", import.meta.url), "utf8");
    expect(themeControl).toContain('const isCreativeStudio = /^\\/dashboard\\/sites\\/[^/]+\\/edit(?:\\/|$)/.test(pathname);');
    expect(themeControl).toContain("if (isPublicSite || isCreativeStudio) return null;");
    const publicId = readFileSync(new URL("../src/features/sites/site-public-id.tsx", import.meta.url), "utf8");
    expect(publicId).toContain('<summary aria-label="Website ID, copy and share options">⋯</summary>');
    expect(workspace).toContain("statusPanel={showPublicationControls ? <PublicationControls");
    expect(workspace.indexOf("<EasyEditingTemplateEditor")).toBeLessThan(workspace.indexOf("statusPanel={showPublicationControls"));
  });
});

describe("original Unified Studio editor", () => {
  it("keeps every image upload path within the server's 3 MiB limit, including cropped output", () => {
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
    const optimizer = readFileSync(new URL("../src/features/templates/image-optimization.ts", import.meta.url), "utf8");

    // Larger source photos are cropped first, then optimized once through a
    // shared abortable helper. Each upload path sends only the optimized File.
    expect(source).toContain("MAX_IMAGE_INPUT_BYTES");
    expect(source).toContain("const optimizePreparedImage = async (file, profile) =>");
    expect(source).toContain("return await optimizeImageFile(file, profile, { alreadyCropped: true, signal: controller.signal });");
    expect(source).toContain("const optimized = await optimizePreparedImage(prepared, getImageOptimizationProfile(sectionType, path));");
    expect(source).toContain("const optimized = await optimizePreparedImage(prepared, getImageOptimizationProfile(sectionType, imagePath));");
    expect(source).toContain('const optimized=await optimizePreparedImage(prepared,getImageOptimizationProfile("product"));');
    expect(source).toContain("onUploadImage(optimized.file, uploadRequestId, altText)");
    expect(source).toContain("onUploadImage(optimized.file, uploadRequestId)");
    expect(optimizer).toContain("export const MAX_IMAGE_OUTPUT_BYTES = 3 * 1024 * 1024;");
    expect(optimizer).toContain("best.blob.size > MAX_IMAGE_OUTPUT_BYTES");
    expect(optimizer).toContain("file.size <= MAX_IMAGE_OUTPUT_BYTES");
    expect(source).not.toContain("isBio ? 20 : 5");
  });

  it("keeps RentAnything Appearance focused on palette and Business information focused on rental operations", () => {
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
        expect(source).toContain('const rentalDesignPanelEnabled=panelMode==="design"&&rentalGuidedEnabled');
    expect(source).toContain('const gymDesignPanelEnabled=panelMode==="design"&&gymGuidedEnabled');
    expect(source).toContain('rentalDesignPanelEnabled||gymDesignPanelEnabled');
    expect(source).toContain('guidedPalettes(manifest.packageId).map');
    expect(source).toContain('guided-palettes--creative');
    expect(source).toContain('designPaletteBeforeOpenRef.current=document');
    expect(source).toContain('designPaletteBeforeOpenRef.current=null');
    expect(source).toContain('>Save colours</button>');
    expect(source).toContain('Cancel palette changes and close panel');
    expect(source).toContain('flow-smart-start-summary');
    expect(source).not.toContain('Welcome back. Continue where you left off.');
    const editorCss = readFileSync(new URL("../src/site-studio/editor/easy-editing.css", import.meta.url), "utf8");
    expect(editorCss).toContain('background:var(--palette-background)!important;color:var(--palette-foreground)!important');
    expect(editorCss).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(source).toContain('rentalGuidedEnabled?["fleet","guide"]:gymGuidedEnabled?["header","contact_info","footer"]');
    expect(source).toContain('Colour palette');
    expect(source).toContain('Update business operations and booking information.');
  });

  it.each(listTemplatePackages().map((template) => template.manifest.slug))(
    "passes the complete publication manifest contract for %s",
    (templateId) => {
      const template = getTemplatePackage(templateId)!;
      const manifest: typeof template.schema = {
        ...template.schema,
        packageId: template.manifest.id,
        name: template.manifest.name,
      };

      expect(manifest.rendererCompatibility).toBeDefined();
      expect(manifest.themeTokens).toBeDefined();
      expect(manifest.assetPurposes).toBeDefined();
      expect(manifest.manifestFormatVersion).toBeDefined();
      expect(validateSiteDocument(structuredClone(template.defaultDocument), manifest)).toEqual([]);
    },
  );

  it.each(["bio-studio", "skillbridge-education"])(
    "renders the unified Studio workspace for %s when reopening an existing draft",
    (templateId) => {
      const template = getTemplatePackage(templateId)!;
      const editorSource = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
      const manifest = {
        ...template.schema,
        packageId: template.manifest.id,
        name: template.manifest.name,
      };
      const html = renderToStaticMarkup(
        <EasyEditingTemplateEditor
          manifest={manifest}
          templateName={template.manifest.name}
          initialDocument={structuredClone(template.defaultDocument)}
          Renderer={() => <div>Website preview</div>}
          onUploadImage={async () => ({ assetId: "ast_test", publicUrl: "/test-image" })}
          onSave={async () => ({ revision: 1 })}
          onPublish={async () => undefined}
          onExit={() => undefined}
          onDirtyChange={() => undefined}
          onValidationChange={() => undefined}
          recoveredDocument={undefined}
          recoveryScope="unified-studio-regression"
          recoveryRevision={1}
          recoveryStatus="unavailable"
        />,
      );

      expect(html).toContain('data-flow-edition="true"');
      expect(html).toContain('aria-label="Creative Studio tools"');
      expect(html).toContain("Edit website");
      expect(html).toContain("Appearance");
      expect(html).toContain("Page sections");
      expect(editorSource).toContain(">Business information<span aria-hidden=\"true\">");
      expect(html).not.toContain('aria-label="Open Stack Mode"');
      expect(html).not.toContain("Stack mode");
      expect(html).toContain("All changes saved");
      expect(html).toContain("Review &amp; publish");
      expect(html).toContain("Website preview");
      expect(html).toContain('class="flow-smart-start-summary"');
      expect(html.match(/class="flow-smart-start"/g)).toHaveLength(1);
      expect(html).toContain("<strong>All setup steps</strong>");
      expect(html).toContain(templateId === "bio-studio" ? "Your first product" : "Your first course");
      expect(html).not.toContain("Simple editing");
      expect(html).not.toContain("Advanced visual editing");
      expect(html).not.toContain("Professional operations");
    },
  );
});

it.each(["bio-studio", "skillbridge-education", "rent-anything-auto"])(
  "starts first-time website creation in Guided Studio for %s",
  (templateId) => {
    const template = getTemplatePackage(templateId)!;
    const manifest = {
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    };
    const html = renderToStaticMarkup(
      <EasyEditingTemplateEditor
        manifest={manifest}
        templateName={template.manifest.name}
        initialDocument={structuredClone(template.defaultDocument)}
        Renderer={() => <div>Website preview</div>}
        onUploadImage={async () => ({ assetId: "ast_first_run", publicUrl: "/test-image" })}
        onSave={async () => ({ revision: 1 })}
        onPublish={async () => undefined}
        onExit={() => undefined}
        onDirtyChange={() => undefined}
          onValidationChange={() => undefined}
        recoveredDocument={undefined}
        recoveryScope={"first-run-" + templateId}
        recoveryRevision={1}
        recoveryStatus="none"
      />,
    );
    expect(html).toContain('aria-label="Website setup"');
    expect(html).toContain("Loading guided experience");
  },
);

it("opens the rental-specific Guided Studio before ordinary editing", () => {
  const template = getTemplatePackage("rent-anything-auto")!;
  const manifest = {
    ...template.schema,
    packageId: template.manifest.id,
    name: template.manifest.name,
  };
  const html = renderToStaticMarkup(
    <EasyEditingTemplateEditor
      manifest={manifest}
      templateName={template.manifest.name}
      initialDocument={structuredClone(template.defaultDocument)}
      Renderer={() => <div>Rental website preview</div>}
      onUploadImage={async () => ({ assetId: "ast_rental_test", publicUrl: "/test-image" })}
      onSave={async () => ({ revision: 1 })}
      onPublish={async () => undefined}
      onExit={() => undefined}
      onDirtyChange={() => undefined}
          onValidationChange={() => undefined}
      recoveredDocument={undefined}
      recoveryScope="rental-guided-studio-regression"
      recoveryRevision={1}
      recoveryStatus="none"
    />,
  );
  expect(html).toContain('aria-label="Website setup"');
  expect(html).toContain("Loading guided experience");
  const questions = guidedQuestions(manifest.packageId, structuredClone(template.defaultDocument), manifest);
  expect(questions[0]?.title).toBe("Give your rental business a name.");
  expect(questions.find((question) => question.id === "pickup")?.title).toBe("Choose your pickup location.");
  expect(questions.find((question) => question.id === "pickup")?.prompt).toContain("meet you to collect a vehicle");
  expect(guidedPalettes(manifest.packageId)).toHaveLength(3);
});



it("exposes all rental section fields through the Unified Studio content editor", () => {
  const template = getTemplatePackage("rent-anything-auto")!;
  const manifest = {
    ...template.schema,
    packageId: template.manifest.id,
    name: template.manifest.name,
  };
  const editing = createUniversalSimpleEditingManifest(manifest, template.defaultDocument);
  const fields = Object.fromEntries(editing.sections.map((section: { type: string; editor: Array<{ path: string }> }) => [
    section.type,
    section.editor.map((field: { path: string }) => field.path),
  ]));
  expect(fields.identity).toEqual(["props.businessName", "props.city", "props.palette"]);
  expect(fields.hero).toEqual(["props.headline", "props.subtitle", "props.layoutVariant"]);
  expect(fields.fleet).toEqual(["props.heading", "props.pickupPoint", "props.layoutVariant"]);
  expect(fields.guide).toEqual(["props.heading", "props.instructions"]);
});

it("restores a rental draft recovery copy in Unified Studio", () => {
  const template = getTemplatePackage("rent-anything-auto")!;
  const manifest = {
    ...template.schema,
    packageId: template.manifest.id,
    name: template.manifest.name,
  };
  const recovered = structuredClone(template.defaultDocument);
  recovered.sections.find((section) => section.type === "identity")!.props.businessName = "Recovered Rental Name";
  const html = renderToStaticMarkup(
    <EasyEditingTemplateEditor
      manifest={manifest}
      templateName={template.manifest.name}
      initialDocument={structuredClone(template.defaultDocument)}
      recoveredDocument={recovered}
      Renderer={({ document }: { document: SiteDocument }) => (
        <div>{String(document.sections.find((section) => section.type === "identity")?.props.businessName)}</div>
      )}
      onUploadImage={async () => ({ assetId: "ast_rental_recovery", publicUrl: "/test-image" })}
      onSave={async () => ({ revision: 2 })}
      onPublish={async () => undefined}
      onExit={() => undefined}
      onDirtyChange={() => undefined}
          onValidationChange={() => undefined}
      recoveryScope="rental-recovery-regression"
      recoveryRevision={1}
      recoveryStatus="none"
    />,
  );
  expect(html).toContain("Recovered Rental Name");
});

it("keeps RentAnything inside the Unified Studio after guided setup", () => {
  const template = getTemplatePackage("rent-anything-auto")!;
  const manifest = {
    ...template.schema,
    packageId: template.manifest.id,
    name: template.manifest.name,
  };
  const document = structuredClone(template.defaultDocument);
  document.sections.find((section) => section.type === "identity")!.props.businessName = "North Star Rentals";
  const html = renderToStaticMarkup(
    <EasyEditingTemplateEditor
      manifest={manifest}
      templateName={template.manifest.name}
      initialDocument={document}
      Renderer={() => <div>Rental website preview</div>}
      onUploadImage={async () => ({ assetId: "ast_rental_test", publicUrl: "/test-image" })}
      onSave={async () => ({ revision: 1 })}
      onPublish={async () => undefined}
      onExit={() => undefined}
      onDirtyChange={() => undefined}
          onValidationChange={() => undefined}
      recoveredDocument={undefined}
      recoveryScope="rental-unified-workspace-regression"
      recoveryRevision={1}
      recoveryStatus="none"
    />,
  );
  expect(html).toContain('data-flow-edition="true"');
  expect(html).toContain('aria-label="Creative Studio tools"');
  expect(html).toContain("Website setup");
  expect(html).toContain("Rental business name");
  expect(html).toContain("Pickup location");
  expect(html).toContain("All changes saved");
  expect(html).toContain("Review &amp; publish");
});

it.each(["bio-studio", "skillbridge-education", "rent-anything-auto"])(
  "shows three primary editing destinations for %s",
  (templateId) => {
    const template = getTemplatePackage(templateId)!;
    const manifest = {
      ...template.schema,
      packageId: template.manifest.id,
      name: template.manifest.name,
    };
    const html = renderToStaticMarkup(
      <EasyEditingTemplateEditor
        manifest={manifest}
        templateName={template.manifest.name}
        initialDocument={structuredClone(template.defaultDocument)}
        Renderer={() => <div>Website preview</div>}
        onUploadImage={async () => ({ assetId: "ast_four_tools", publicUrl: "/test-image" })}
        onSave={async () => ({ revision: 1 })}
        onPublish={async () => undefined}
        onExit={() => undefined}
        onDirtyChange={() => undefined}
        onValidationChange={() => undefined}
        recoveredDocument={structuredClone(template.defaultDocument)}
        recoveryScope={"four-tools-" + templateId}
        recoveryRevision={1}
        recoveryStatus="none"
      />,
    );

    for (const tool of ["Edit website", "Appearance", "Page sections"]) {
      expect(html).toContain("<strong>" + tool + "</strong>");
    }
    expect(html).not.toContain("Stack mode");
    expect(html).not.toContain('aria-label="Open Stack Mode"');
  },
);


describe("Creative Studio navigation and section-manager safeguards", () => {
  const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/site-studio/editor/easy-editing.css", import.meta.url), "utf8");

  it("keeps panel navigation labels contextual and clamps floating panels on viewport changes", () => {
    expect(source).toContain('panelReturnMode === "settings" ? "Business info"');
    expect(source).toContain('panelReturnMode === "content" ? "Edit website"');
    expect(source).toContain('window.addEventListener("resize", clampPanel)');
    expect(source).toContain('window.matchMedia("(max-width:760px)")');
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain("keepDialogFocus(event)");
  });

  it("provides reversible section hiding, dependency repair, required labels and mobile search", () => {
    expect(source).toContain("hiddenSectionUndo");
    expect(source).toContain("Review linked sections");
    expect(source).toContain("Required section");
    expect(source).toContain("Find a page section");
    expect(source).toContain("View hidden sections");
    expect(styles).toContain(".easy-editing__section-search{display:grid;gap:6px}");
    expect(styles).toContain(".easy-editing__section-tabs{display:flex;flex-wrap:wrap;max-height:132px;overflow-x:hidden;overflow-y:auto}");
  });

  it("blocks Gym Manager navigation while a prepared photo upload is awaiting retry or discard", () => {
    expect(source).toContain('if (pendingImageRetry) {');
    expect(source).toContain('Retry or discard the prepared photo before opening Gym Manager.');
    expect(source).toContain('await navigateToGymManager();return;}');
    expect(source).toContain('if(gymGuidedEnabled&&type==="products"){if(!gymManagerHref)');
  });

  it("keeps Gym navigation at four columns and disables dragging on narrow screens", () => {
    expect(styles).toContain(".flow-studio-dock--gym { grid-template-columns: repeat(4, minmax(0, 1fr)); }");
    expect(styles).toContain("grid-template-columns:repeat(3,minmax(0,1fr))");
    expect(styles).toContain(".easy-editing__panel-drag-handle{display:none}");
  });
});


describe("Creative Studio save recovery and customer-facing setup labels", () => {
  it("keeps setup progress compact and the user's expand/collapse preference independent of completion", () => {
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
    expect(source).toContain("const [setupExpanded,setSetupExpanded]=useState(true)");
    expect(source).toContain("onToggle={event=>setSetupExpanded(event.currentTarget.open)}");
    expect(source).toContain("{completed} of {smartStartSteps.length} tasks completed");
    expect(source).not.toContain("{Math.round((completed / smartStartSteps.length) * 100)}%");
    expect(source).toContain("Resume editing:");
    expect(source).toContain("flow-setup-completed");
    expect(source).toContain("easy-editing__sample-tools");
    expect(source).toContain("Reload preview");
    expect(source).toContain("Use Tab and Enter with a keyboard");
  });

  it("uses draft-specific preview wording and exposes all selected-field validation errors", () => {
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
    expect(source).toContain("Preview website <span className=\"easy-editing__draft-indicator\">Draft</span>");
    expect(source).toContain("selectedFieldIssues.map");
    expect(source).toContain("Save colours");
    expect(source).toContain("Discard unsaved changes");
    expect(source).toContain("Keep my edits");
  });
});


describe("Gym setup service confirmation", () => {
  it("shows the actual service names and requires explicit confirmation", () => {
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
    expect(source).toContain("Review your services");
    expect(source).toContain("flow-service-review-list");
    expect(source).toContain("Confirm these services");
    expect(source).toContain("Photo description (optional)");
    expect(source).toContain("function isUploadingField(identity, sectionType, path");
    expect(source).not.toContain("uploading.startsWith");
    expect(source).toContain("Changing this text alone does not save it.");
    expect(source).toContain("onUploadImage(optimized.file, uploadRequestId, altText)");
    expect(source).toContain("pendingImageRetry.altText || \"\"");
    expect(source).toContain("setPendingImageRetry({ file: retryFile, apply: retryApply, idempotencyKey: uploadRequestId, altText })");
    expect(source).toContain("Edit services");
    expect(source).toContain("setGymServicesReviewOpen(true)");
    expect(source).toContain("showAllValidationIssues ? issues.length : 4");
    expect(source).toContain("Return to page sections");
    expect(source).toContain("disabled={flowBusy} onClick={() => selectStackSection");
    expect(source).toContain("Save before closing this panel?");
    expect(source).toContain("panelHistoryDepthRef.current === 1 && isDirty");
    expect(source).toContain("requestPanelClose();");
  });
});


describe("Creative Studio section editing consistency", () => {
  it("keeps visibility management in Page sections and checks the actually editable fields", () => {
    const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
    expect(source).toContain("!flowEnabled && activeStackDefinition.required === false");
    expect(source).toContain("activeStackFields.length === 0");
    expect(source).toContain("No page sections match");
    expect(source).toContain("Product and contact WhatsApp buttons use this number automatically.");
  });
});
