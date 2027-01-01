import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "@/app/page";

describe("BringMyWeb product shell", () => {
  it("renders the redesigned landing page with clear entry points", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('class="lp-shell"');
    expect(html).toContain("Make a page.");
    expect(html).toContain("Try live demo");
    expect(html).toContain('href="/templates">Templates</a>');
    expect(html).toContain('aria-label="Main navigation"');
    expect(html).toContain('aria-label="Website and customer dashboard illustration"');
    expect(html).toContain("Edit it yourself.");
  });

  it("defines responsive landing and signed-in workspace layouts", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain(".marketing-hero");
    expect(css).toContain(".workspace-shell");
    expect(css).toContain("@media (max-width:640px)");
    expect(css).toContain(".workspace-rail");
    expect(css).toContain("Final shared UI consistency layer.");
    expect(css).toContain(".workspace-mobile-account");
    expect(css).toContain(".bmw-editor--mobile-preview .bmw-editor-canvas-scroll");
    expect(css).toContain("color: #11152b;");
  });

  it("loads the opt-in product UI foundation without styling customer content", () => {
    const layout = readFileSync(resolve(process.cwd(), "src/app/layout.tsx"), "utf8");
    const control = readFileSync(resolve(process.cwd(), "src/features/theme/theme-control.tsx"), "utf8");
    const ui = readFileSync(resolve(process.cwd(), "src/styles/bmw-ui.css"), "utf8");

    expect(layout.match(/@\/styles\/bmw-ui\.css/g)).toHaveLength(1);
    expect(control).toContain('className="workspace-appearance-control bmw-ui bmw-ui-field"');
    expect(control).toContain('className="bmw-ui-input"');
    expect(ui).toContain(':root[data-theme="dark"] .bmw-ui');
    expect(ui).toContain("--bmw-ui-canvas");
    expect(ui).toContain("--bmw-ui-danger");
    expect(ui).toContain(".bmw-ui-button--primary");
    expect(ui).toContain(".bmw-ui-button--destructive");
    expect(ui).toContain(".bmw-ui-dialog-surface");
    expect(ui).toContain("@media (prefers-reduced-motion: reduce)");
    expect(ui).not.toMatch(/(^|\n)\s*(button|input|select|textarea|dialog|:root)\s*\{/);
  });
});
