import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

describe("customer navigation context", () => {
  it("preserves gallery search and category when opening and leaving a template preview", () => {
    const gallery = source("src/app/templates/page.tsx");
    const preview = source("src/app/templates/[templateSlug]/page.tsx");
    expect(gallery).toContain("galleryReturnTo");
    expect(gallery).toContain("returnTo: galleryReturnTo");
    expect(gallery).toContain("new URLSearchParams({");
    expect(preview).toContain('const parsedReturnTo = new URL(candidateReturnTo, "https://bringmyweb.invalid")');
    expect(preview).toContain('parsedReturnTo.pathname === "/templates"');
    expect(preview).toContain('href={signedIn ? returnTo : "/"}');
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
    const login = source("src/app/login/page.tsx");
    const signup = source("src/app/signup/page.tsx");
    expect(pricing).toContain("createClient().then");
    const pricingCards = source("src/features/billing/public-pricing-cards.tsx");
    expect(pricingCards).toContain('"/dashboard/billing?site="');
    expect(pricingCards).toContain('"&duration=" + selectedPlan?.durationDays');
    expect(pricingCards).toContain('"/login?next=" + encodeURIComponent(planPath)');
    expect(pricing).toContain("listSitesForUser(authenticatedUser.id)");
    expect(billing).toContain('requireUser("/dashboard/billing?" + returnQuery.toString())');
    expect(billing).toContain("initialDurationDays={initialDurationDays}");
    expect(login).toContain("Back to template selection");
    expect(signup).toContain('redirect("/login?message=google-only-signup&next=" + encodeURIComponent(nextPath))');
  });

  it("guards plan navigation and offers a return after verified payment", () => {
    const publication = source("src/features/templates/publication-controls.tsx");
    const billingPage = source("src/app/dashboard/billing/page.tsx");
    const billing = source("src/features/billing/billing-workspace.tsx");
    expect(publication).toContain("hasUnsavedChanges || saving");
    expect(publication).toContain("Save your draft before choosing a plan");
    expect(publication).toContain("encodeURIComponent(\"/dashboard/sites/\" + siteId + \"/edit\")");
    expect(billingPage).toContain('requestedReturnTo === "/dashboard/sites/" + requestedSiteId + "/edit"');
    expect(billingPage).toContain('requestedReturnTo === "/dashboard/sites/" + requestedSiteId + "/gym"');
    expect(billing).toContain("result.siteId === siteId && result.amountInr === amountInr");
    expect(billing).toContain("setVerifiedSiteId(siteId)");
    expect(billing).toContain('void checkPaymentStatus("submitted")');
    expect(billing).toContain('void checkPaymentStatus("dismissed")');
    expect(billing).toContain("Fix website details");
    expect(billing).toContain('href={returnTo || "/dashboard"}');
    expect(billing).toContain('returnTo === "/dashboard" ? "Back to My Sites"');
    expect(billing).toContain('returnTo === "/dashboard/sites/" + verifiedSiteId + "/edit" ? returnTo : "/dashboard/sites/" + encodeURIComponent(verifiedSiteId) + "/edit"');
    expect(billing).toContain("url.searchParams.set(\"duration\", String(days))");
    expect(billing).toContain("url.searchParams.set(\"site\", site.id)");
  });

  it("uses one scoped responsive sidebar and a native mobile drawer", () => {
    const navigation = source("src/features/sites/workspace-navigation.tsx");
    const css = source("src/features/sites/workspace-navigation.css");
    expect(navigation).toContain('isMobile ? <dialog');
    expect(navigation).toContain('className="bmw-nav-desktop"');
    expect(navigation).toContain('dialog.showModal()');
    expect(navigation).toContain('aria-expanded={menuOpen}');
    expect(navigation).toContain('openedFor === (pathname ?? "")');
    expect(css).toContain(".bmw-nav-drawer[open]");
    expect(css).toContain("overflow-y: auto");
    expect(css).toContain("prefers-reduced-motion: no-preference");
    expect(css).not.toContain(".workspace-rail-links");
  });

  it("gives direct product navigation a separate customization-home history entry", () => {
    const navigation = source("src/site-studio/packages/bio-studio/useBioPanelNavigation.js");
    expect(navigation).toContain('if (!state.current.panel && next !== "hub")');
    expect(navigation).toContain('bioPanel: "hub"');
    expect(navigation).toContain("bioDepth: 2");
  });

  it("returns nested section editing to the panel that opened it", () => {
    const editor = source("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
    expect(editor).toContain('enterNestedPanel(panelOpen ? panelMode : "sections")');
    expect(editor).toContain("onClick={returnFromStack}");
    expect(editor).toContain('panelReturnModeRef.current === "settings"');
  });

  it("uses consistent Back actions in customer preview and guided setup", () => {
    const preview = source("src/site-studio/editor/FlowCustomerView.jsx");
    const guided = source("src/site-studio/editor/GuidedStudio.jsx");
    expect(preview).toContain("← Back to editor");
    expect(guided).toContain("guided-header-back");
    expect(guided).toContain("Back to editor");
    expect(guided).not.toContain('{finished?"Done":"Skip setup"}');
  });

  it("protects nested panels during active work and restores focus after closing", () => {
    const editor = source("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
    const bioNavigation = source("src/site-studio/packages/bio-studio/useBioPanelNavigation.js");
    expect(editor).toContain("window.history.pushState({ ...window.history.state, bmwEditorPanel: true");
    expect(editor).toContain("panelHistoryDepthRef.current > 1");
    expect(editor).toContain("const enterNestedPanel = (parentMode) =>");
    expect(editor).toContain("enterNestedPanel(panelMode)");
    expect(editor).toContain("enterNestedPanel(panelOpen ? panelMode : \"content\")");
    expect(editor).toContain("window.history.go(-depth)");
    expect(editor).toContain("if (saving || uploading || operationRef.current)");
    expect(editor).toContain("restorePanelFocus()");
    expect(editor).toContain('Close editing panel and return to preview');
    expect(bioNavigation).toContain("if (busyRef.current && !pending.current && state.current.panel)");
    expect(bioNavigation).toContain("busyRef.current = busy");
  });

  it("preserves the editor panel when a customer closes publishing review", () => {
    const editor = source("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
    expect(editor).toContain("publishReturnStateRef.current=panelOpen?");
    expect(editor).toContain("setPanelMode(previous.panelMode)");
    expect(editor).toContain("setPanelOpen(true)");
    expect(editor).toContain("const saved=await save();if(!saved)return;setFlowPublishReview(false)");
  });

  it("clears local recovery only after the explicit discard action", () => {
    const editor = source("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
    expect(editor).toContain("const discardAndExit = () =>");
    expect(editor).toContain("clearBioRecovery(bioTabStorage(), recoveryScope)");
    expect(editor).toContain("clearFlowContext(bioTabStorage(), recoveryScope)");
  });
});
