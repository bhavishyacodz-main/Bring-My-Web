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
    expect(html).toContain("Dark mode");
    expect(html).toContain("aria-pressed");
  });

  it("does not render on public customer website routes", () => {
    pathname.value = "/s/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(renderToStaticMarkup(<ThemeControl />)).toBe("");
  });
});


describe("platform theme coverage", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const control = readFileSync(join(process.cwd(), "src/features/theme/theme-control.tsx"), "utf8");
  const initializer = readFileSync(join(process.cwd(), "src/features/theme/theme-initializer.tsx"), "utf8");

  it("defines semantic light and dark surface, text, border and input tokens", () => {
    for (const token of ["--ui-background", "--ui-surface", "--ui-surface-raised", "--ui-text", "--ui-muted", "--ui-border", "--ui-input"]) {
      expect(css).toContain(token);
    }
    expect(css).toContain(':root[data-theme="light"]');
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain("color-scheme: light");
    expect(css).toContain("color-scheme: dark");
  });

  it("themes billing, pricing, gallery and editor chrome without theming website previews", () => {
    for (const selector of [".billing-purchase-card", ".billing-site-choice", ".billing-duration-choice", ".billing-order-review", ".billing-refund-dialog", ".billing-payment-processing", ".public-pricing-page", ".customer-catalogue-shell", ".easy-editing .flow-section-row", ".flow-publish-review"]) {
      expect(css).toContain(selector);
    }
    expect(css).toContain(".easy-editing__render");
    expect(css).toContain(".customer-template-preview-document");
  });

  it("uses one theme-change event path and follows system preference when saved theme is removed", () => {
    expect(control).toContain('window.addEventListener("bmw-theme-change", syncTheme)');
    expect(control).not.toContain('window.addEventListener("storage", syncStoredTheme)');
    expect(initializer).toContain("saved ?? (systemDark ? \"dark\" : \"light\")");
    expect(initializer).toContain("window.matchMedia(\"(prefers-color-scheme: dark)\")");
    expect(initializer).toContain("bmw-theme-fallback");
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
