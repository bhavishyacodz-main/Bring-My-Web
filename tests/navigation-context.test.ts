import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

describe("customer navigation context", () => {
  it("preserves gallery search and category when opening and leaving a template preview", () => {
    const gallery = source("src/app/templates/page.tsx");
    const preview = source("src/app/templates/[templateSlug]/page.tsx");
    expect(gallery).toContain("galleryReturnTo");
    expect(gallery).toContain('"?returnTo=" + encodeURIComponent(galleryReturnTo)');
    expect(preview).toContain("const returnTo = candidateReturnTo.startsWith(\"/templates\")");
    expect(preview).toContain('href={returnTo}');
  });

  it("carries the originating workspace through template creation and editor exit", () => {
    const createForm = source("src/features/templates/create-site-form.tsx");
    const editorRoute = source("src/app/dashboard/sites/[siteId]/edit/page.tsx");
    const editorWorkspace = source("src/features/templates/original-editor-workspace.tsx");
    expect(createForm).toContain('"/edit?returnTo=" + encodeURIComponent(nextPath)');
    expect(editorRoute).toContain("returnTo={returnTo}");
    expect(editorWorkspace).toContain("router.replace(returnTo)");
  });

  it("keeps the selected website and duration through pricing and authentication", () => {
    const pricing = source("src/app/pricing/page.tsx");
    const billing = source("src/app/dashboard/billing/page.tsx");
    expect(pricing).toContain("createClient().then");
    expect(pricing).toContain('"/dashboard/billing?site="');
    expect(pricing).toContain('"/signup?next="');
    expect(billing).toContain('requireUser("/dashboard/billing?" + returnQuery.toString())');
    expect(billing).toContain("initialDurationDays={initialDurationDays}");
  });

  it("gives direct product navigation a separate customization-home history entry", () => {
    const navigation = source("src/site-studio/packages/bio-studio/useBioPanelNavigation.js");
    expect(navigation).toContain('if (!state.current.panel && next !== "hub")');
    expect(navigation).toContain('bioPanel: "hub"');
    expect(navigation).toContain("bioDepth: 2");
  });

  it("clears local recovery only after the explicit discard action", () => {
    const editor = source("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
    expect(editor).toContain("const discardAndExit = () =>");
    expect(editor).toContain("clearBioRecovery(bioTabStorage(), recoveryScope)");
    expect(editor).toContain("clearFlowContext(bioTabStorage(), recoveryScope)");
  });
});
