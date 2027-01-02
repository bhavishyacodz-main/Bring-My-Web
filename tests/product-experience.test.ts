import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
describe("BringMyWeb product experience", () => {
  it("uses real existing sample templates in the public showcase and preserves navigation", () => {
    const home = read("src/features/marketing/landing-page.tsx");
    expect(home).toContain('documentFor(featuredDesign, true)');
    expect(home).toContain('templateId={featuredDesign.id}');
    expect(home).toContain('action="/templates"');
    expect(home).toContain('name="q"');
    expect(home).toContain('aria-controls="lp2-preview-panel"');
    expect(home).toContain('id="lp2-preview-panel"');
    expect(home).not.toContain("your-page.bringmyweb.in");
  });
  it("loads product chrome after legacy global rules without styling document controls", () => {
    const layout = read("src/app/layout.tsx");
    const css = read("src/styles/product-experience.css");
    const homeCss = read("src/features/marketing/landing-page.css");
    expect(layout.indexOf('"@/styles/product-experience.css"')).toBeGreaterThan(layout.indexOf('"./globals.css"'));
    expect(homeCss).toContain(":not(.customer-template-preview-document *)");
    for (const area of [".bmw-billing-page", ".bmw-inbox-page", ".bmw-account-page", ".owner-console", ".original-editor-workspace", ".fleet-studio-shell", ".gym-shell", ".bm-discovery", ".login-page"]) expect(css).toContain(area);
    expect(css).toContain("prefers-reduced-motion:no-preference");
    expect(css).not.toMatch(/(^|\n)\s*(button|input|select|textarea|dialog|h1|h2|body)\s*\{/);
  });
});
