import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pathname } = vi.hoisted(() => ({ pathname: { value: "/dashboard" } }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

import { ThemeControl } from "@/features/theme/theme-control";
import UniversalFormSection from "@/features/templates/packages/skillbridge-education/v1/UniversalFormSection.jsx";

describe("platform theme control", () => {
  beforeEach(() => { pathname.value = "/dashboard"; });

  it("renders on platform routes", () => {
    const html = renderToStaticMarkup(<ThemeControl />);
    expect(html).toContain("Appearance");
    expect(html).toContain("value=\"system\"");
    expect(html).toContain("value=\"light\"");
    expect(html).toContain("value=\"dark\"");
    expect(html).toContain("disabled");
  });

  it("does not render editor appearance controls on public Gym registration routes", () => {
    pathname.value = "/gym/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/join";
    expect(renderToStaticMarkup(<ThemeControl />)).toBe("");
  });

  it("keeps the global toggle out of Creative Studio, where editor settings own the control", () => {
    pathname.value = "/dashboard/sites/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/edit";
    expect(renderToStaticMarkup(<ThemeControl />)).toBe("");
  });

  it("does not render on public customer website routes", () => {
    pathname.value = "/s/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(renderToStaticMarkup(<ThemeControl />)).toBe("");
  });
});


describe("platform theme coverage", () => {
  const css = ["src/app/globals.css", "src/features/billing/commerce.css", "src/app/templates/catalogue.css"]
    .map(path => readFileSync(path, "utf8")).join("\n");
  const control = readFileSync(join(process.cwd(), "src/features/theme/theme-control.tsx"), "utf8");
  const initializer = readFileSync(join(process.cwd(), "src/features/theme/theme-initializer.tsx"), "utf8");
  const bootstrap = readFileSync(join(process.cwd(), "public/theme-bootstrap.js"), "utf8");
  const guidedCss = readFileSync(join(process.cwd(), "src/site-studio/editor/guided-editing-renovation.css"), "utf8");
  const easyEditorCss = readFileSync(join(process.cwd(), "src/site-studio/editor/easy-editing.css"), "utf8");
  const stackCss = readFileSync(join(process.cwd(), "src/site-studio/editor/stack-mode-theme.css"), "utf8");
  const rootLayout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
  const editorSource = readFileSync(join(process.cwd(), "src/site-studio/editor/EasyEditingTemplateEditor.jsx"), "utf8");
  const workspaceNavigation = readFileSync(join(process.cwd(), "src/features/sites/workspace-navigation.tsx"), "utf8");

  it("defines semantic light and dark surface, text, border and input tokens", () => {
    for (const token of ["--ui-background", "--ui-surface", "--ui-surface-raised", "--ui-text", "--ui-muted", "--ui-border", "--ui-input"]) {
      expect(css).toContain(token);
    }
    expect(css).toContain(':root[data-theme="light"]');
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain("color-scheme: light");
    expect(css).toContain("color-scheme: dark");
    expect(css).toContain("--muted: var(--ui-muted)");
    expect(css).toContain("--background: var(--ui-background)");
    expect(css).toContain("--success: var(--ui-success)");
    expect(css).toContain("--error: var(--ui-danger)");
    expect(css).toContain(".auth-panel .auth-form :is(input,textarea,select):disabled");
    expect(css).toContain(".auth-panel .auth-form :is(input,textarea,select):focus-visible");
    expect(css).toContain(".auth-panel .auth-switch a");
  });

  it("keeps primary and secondary text tokens above WCAG AA contrast on both surfaces", () => {
    const channel = (value: number) => {
      const normalized = value / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (hex: string) => {
      const values = hex.match(/[0-9a-f]{2}/gi)?.map((part) => channel(Number.parseInt(part, 16))) ?? [];
      return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
    };
    const contrast = (first: string, second: string) => {
      const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    const tokens = (theme: "light" | "dark") => {
      const blocks = [...css.matchAll(new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "g"))].map((match) => match[1]);
      const block = blocks.find((candidate) => candidate.includes("--ui-background:")) ?? "";
      const read = (name: string) => block.match(new RegExp(`--ui-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? "";
      return { background: read("background"), text: read("text"), muted: read("muted") };
    };
    for (const theme of ["light", "dark"] as const) {
      const value = tokens(theme);
      expect(value.background).not.toBe("");
      expect(contrast(value.text, value.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(value.muted, value.background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("themes billing, pricing, gallery and editor chrome without theming website previews", () => {
    for (const selector of [".billing-purchase-card", ".billing-site-choice", ".billing-duration-choice", ".billing-order-review", ".billing-refund-dialog", ".billing-payment-processing", ".public-pricing-page", ".customer-catalogue-shell", ".easy-editing .flow-section-row", ".flow-publish-review", ".bmw-publication-panel", ".bmw-deletion-kicker", ".customer-template-create", ".customer-template-use-cases", ".public-pricing-plan-features h4"]) {
      expect(css).toContain(selector);
    }
    expect(css).toContain(".easy-editing__render");
    expect(css).toContain(".customer-template-preview-document");
    expect(guidedCss).toContain("Platform appearance for guided onboarding");
    expect(guidedCss).toContain(".guided-question :is(input,textarea)");
    expect(stackCss).toContain("Semantic platform tokens for section stack");
    expect(stackCss).toContain("dialog.bio-crop-overlay .bio-crop-sheet");
    expect(stackCss).toContain(".flow-form-editor");
    for (const selector of [
      ".ss-stack-carousel-manager",
      ".qc-item-discovery",
      ".qc-photo-guidance",
      ".ss-tool-finish",
      ".bio-publishing-guide",
      ".qc-crop-guide-row",
      ".ss-direct-add-library",
      ".ss-direct-add-grid",
      ".ss-direct-coming-soon",
      ".ss-direct-error",
    ]) {
      expect(stackCss).toContain(selector);
    }
    expect(stackCss).toContain("Dark-mode coverage for secondary Creative Studio tools.");
    expect(stackCss).toContain("background: #222222;");
    expect(stackCss).toContain("color: #d4d4d4;");

  });


  it("keeps guided setup and publishing panels readable in dark mode and on narrow phones", () => {
    for (const selector of [
      ':root[data-theme="dark"] .guided-studio',
      ':root[data-theme="dark"] .guided-studio .guided-question',
      ':root[data-theme="dark"] .guided-studio .guided-question :is(input,textarea)',
      ':root[data-theme="dark"] .easy-editing[data-flow-edition="true"] .bmw-publication-panel',
      '@media (max-width: 900px)',
      '@media (max-width: 760px)',
      'grid-template-columns:repeat(2,minmax(0,1fr))',
    ]) {
      expect(easyEditorCss).toContain(selector);
    }
    expect(easyEditorCss).toContain('background:#202020;');
    expect(easyEditorCss).toContain('color:#fafafa;');
  });


  it("renders the palette chooser with distinct colour-token swatches", () => {
    expect(easyEditorCss).toContain(".guided-palette-swatches > i");
    expect(easyEditorCss).toContain("grid-template-columns:repeat(4,minmax(0,1fr))");
    expect(easyEditorCss).toContain(".guided-palette-swatches > b");
    expect(easyEditorCss).toContain("box-shadow:0 0 0 2px #777777");
  });

  it("styles field-level validation blockers for both account themes", () => {
    expect(easyEditorCss).toContain(".guided-validation");
    expect(easyEditorCss).toContain(":root[data-theme=\"dark\"] .guided-studio .guided-validation");
    expect(easyEditorCss).toContain(".guided-studio .guided-validation > button");
  });

  it("keeps the Creative Studio tool dock usable on narrow phones", () => {
    expect(easyEditorCss).toContain("@media (max-width: 520px)");
    expect(easyEditorCss).toContain("overflow-x:auto;");
    expect(easyEditorCss).toContain("scroll-snap-type:x proximity;");
    expect(easyEditorCss).toContain("flex:0 0 72px;");
    expect(easyEditorCss).toContain("min-height:62px;");
  });

  it("keeps customer template palettes independent from the account appearance", () => {
    const customerStyles = [
      "src/features/templates/packages/bio-studio/v1/styles.css",
      "src/features/templates/packages/gym-membership-manager/v1/styles.css",
      "src/features/templates/packages/skillbridge-education/v1/styles.css",
      "src/features/templates/packages/skillbridge-education/v1/reconstructed.css",
    ].map((path) => readFileSync(join(process.cwd(), path), "utf8"));
    for (const stylesheet of customerStyles) {
      expect(stylesheet).not.toContain(":root[data-theme");
      expect(stylesheet).not.toContain("var(--background");
      expect(stylesheet).not.toContain("var(--text");
    }
  });

  it("uses one theme-change event path and follows system preference when saved theme is removed", () => {
    expect(control).toContain('window.addEventListener("bmw-theme-change", syncTheme)');
    expect(control).toContain('useState<"light" | "dark" | null>(null)');
    expect(control).toContain("disabled={theme === null}");
    expect(control).not.toContain('window.addEventListener("storage", syncStoredTheme)');
    expect(initializer).toContain("saved ?? (systemDark ? \"dark\" : \"light\")");
    expect(initializer).toContain("window.matchMedia(\"(prefers-color-scheme: dark)\")");
    expect(initializer).toContain("bmw-theme-fallback");
    expect(initializer).toContain('window.location.pathname.startsWith("/gym/")');
    expect(bootstrap).toContain('window.location.pathname.startsWith("/gym/")');
    expect(initializer).toContain('window.sessionStorage.removeItem("bmw-theme-fallback")');
    expect(rootLayout).not.toContain("<ThemeControl />");
    expect(workspaceNavigation).toContain("<ThemeControl />");
    expect(editorSource).toContain("<ThemeToggleButton");
    expect(bootstrap).toContain("bmw-theme-fallback");
    expect(bootstrap.indexOf("bmw-theme-fallback")).toBeLessThan(bootstrap.indexOf('getItem("bmw-theme")'));
  });
});

describe("published SkillBridge universal enquiry form", () => {
  it("renders a required contact-consent acknowledgement", () => {
    const html = renderToStaticMarkup(
      <UniversalFormSection
        section={{ id: "enquiry", props: {} }}
        preview={false}
        onSubmitUnifiedForm={vi.fn()}
      />,
    );
    expect(html).toContain('name="consent"');
    expect(html).toContain("required");
    expect(html).toContain("website owner may use these details to respond");
    expect(html).not.toContain("Message delivery is not configured");
  });
});
