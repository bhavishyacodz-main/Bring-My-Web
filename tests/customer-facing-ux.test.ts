import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

describe("customer-facing UX consistency", () => {
  const billing = read("src/features/billing/billing-workspace.tsx");
  const templates = read("src/app/templates/page.tsx");
  const templateSearch = read("src/features/templates/template-search-filters.tsx");
  const auth = read("src/features/auth/auth-form.tsx");
  const login = read("src/app/login/page.tsx");
  const settings = read("src/app/dashboard/settings/page.tsx");
  const navigation = read("src/features/sites/workspace-navigation.tsx");
  const enquiries = read("src/app/dashboard/enquiries/page.tsx");
  const enquiryMessage = read("src/features/sites/enquiry-message.tsx");
  const editor = read("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
  const mySites = read("src/features/sites/workspace-sites.tsx");
  const gymStyles = read("src/features/gym/gym-workspace.css");

  it("uses one billing label and plain-language payment recovery", () => {
    expect(billing).toContain("<h1>Billing &amp; Plans</h1>");
    expect(billing).not.toContain("Billing Centre");
    expect(billing).not.toContain("This payment is still being reconciled");
    expect(billing).toContain("We're checking your payment. Please don't pay again.");
    expect(billing).toContain("Retry loading payment history");
    expect(billing).toContain("Retry loading more");
    expect(billing).toContain("Continue to editor");
    expect(billing).toContain('returnTo || "/dashboard"');
    expect(billing).not.toContain("Open editor · Publish for ₹0");
  });

  it("searches the available templates as customers type and keeps the submit action", () => {
    expect(templates).toContain("<TemplateSearchFilters");
    expect(templates).toContain("template.useCases");
    expect(templateSearch).toContain("window.setTimeout");
    expect(templateSearch).toContain("350");
    expect(templateSearch).toContain('type="submit"');
    expect(templateSearch).toContain('name="draftName"');
    expect(templateSearch).toContain('name="draftTemplate"');
  });

  it("prevents overlapping sign-in methods and explains account creation", () => {
    expect(auth).toContain("const authenticationPending = pending || googlePending;");
    expect(auth).toContain("Sign in to BringMyWeb");
    expect(auth).toContain("Continue with Google");
    expect(auth).toContain("Continuing with Google creates your account");
    expect(auth).toContain("BringMyWeb password");
    expect(login).toContain("Sign in again to continue");
    expect(login).toContain("login-page bmw-ui");
    expect(login).not.toContain("Cancel account switch");
    expect(auth).toContain("aria-busy={authenticationPending}");
  });

  it("keeps the dedicated sign-in composition, one account-switch cancellation, and accessible form states", () => {
    expect(login).toContain("login-showcase-card");
    expect(login).toContain("login-mobile-brand");
    expect(login).not.toContain("Cancel account switch");
    expect(auth).toContain("Sign in to BringMyWeb");
    expect(auth).toContain("Show password");
    expect(auth).toContain("maxLength={254}");
    expect(auth).toContain("disabled={authenticationPending}");
    expect(auth).toContain("bmw-ui-button--primary");
    expect(auth).toContain("bmw-ui-input");
    expect(auth).toContain("Hide password");
    expect(auth).toContain("TurnstileCaptcha");
    expect(auth).toContain("Forgot password?");
    expect(auth).toContain("role=\"alert\"");
    expect(auth).toContain("Cancel account switch");
    expect(login).toContain("Instagram or Facebook");
    expect(login).toContain("auth_callback_unavailable");
    expect(login).toContain("getSafeNextPath");
    expect((auth.match(/Cancel account switch/g) ?? [])).toHaveLength(1);
    const loginCss = read("src/features/auth/login-page.css");
    expect(loginCss).toContain("grid-template-columns: minmax(0, 1.08fr) minmax(400px, .92fr)");
    expect(loginCss).toContain("@media (max-width: 850px)");
    expect(loginCss).toContain("prefers-reduced-motion: reduce");
    expect(loginCss).toContain("overflow-wrap: anywhere");
    expect(loginCss).toContain("min-height: 46px;");
    expect(loginCss).toContain(".login-email-details summary");
  });

  it("uses readable account information and one responsive sign-out control", () => {
    expect(settings).toContain("account-email-details");
    expect(settings).not.toContain('id="account-email" type="email" value=');
    expect(settings).toContain("account-status-verified");
    expect(navigation).toContain('label: "Billing & Plans"');
    expect(navigation).toContain('label: "Templates"');
    expect(navigation).toContain('label: "Account"');
    expect(navigation).toContain('aria-current={active === item.id ? "page" : undefined}');
    expect(navigation).toContain("showModal()");
    expect(navigation).toContain("onCancel");
    expect(navigation).toContain("window.matchMedia(\"(max-width: 900px)\")");
    expect(navigation).toContain("document.body.style.overflow = \"hidden\"");
    expect(navigation).toContain("onClick={isMobile ? closeMenu : undefined}");
    const navigationCss = read("src/features/sites/workspace-navigation.css");
    expect(navigationCss).toContain(".bmw-nav-desktop .bmw-nav-panel");
    expect(navigationCss).not.toContain("width: 240px");
    expect(navigationCss).toContain("max-height: 72dvh");
    expect(navigationCss).toContain("@media (max-width: 900px)");
    expect(navigationCss).toContain("min-height: 44px");
    expect(navigationCss).toContain("overflow-y: auto");
    expect(navigation).toContain("accountLabel");
    expect((navigation.match(/<SignOutButton \/>/g) ?? [])).toHaveLength(1);
  });

  it("keeps enquiry errors friendly and preserves the compact inbox", () => {
    expect(enquiries).toContain("const PAGE_SIZE = 25");
    expect(enquiries).toContain("Private messages for this website");
    expect(enquiryMessage).toContain("Couldn't load this enquiry. Check your connection and try again.");
    expect(enquiryMessage).not.toContain("result.error");
  });

  it("uses customer-facing My Sites and Gym Manager labels", () => {
    expect(mySites).toContain("Search website name, template or public link");
    expect(mySites).toContain("Open enquiries");
    expect(mySites).toContain('href={`/dashboard/enquiries?site=${encodeURIComponent(site.id)}`}');
    expect(mySites).toContain("Access: {trialStatusLabel}");
    expect(mySites).toContain("🎨");
    expect(mySites).toContain("🏋️");
    expect(gymStyles).toContain('content:"GYM MANAGER"');
  });

  it("keeps editor selection and field focus inside their respective surfaces", () => {
    expect(editor).toContain("previewRoot.contains(eventTarget)");
    expect(editor).toContain('field.closest(".easy-editing__panel-body")');
    expect(editor).toContain('panelBody.scrollBy({ top: delta, behavior: "auto" })');
    expect(editor).toContain('flowEnabled?"Review & publish":"Publish website"');
    expect(editor).toContain('exitLabel = "Back"');
    expect(editor).toContain("Change layout</button>");
    expect(editor).toContain('section.enabled===false?"Show on website":"Hide from website"');
  });
});
