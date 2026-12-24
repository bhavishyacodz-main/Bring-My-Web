import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "@/app/page";

describe("BringMyWeb product shell", () => {
  it("renders the redesigned landing page with clear entry points", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('class="lp-shell"');
    expect(html).toContain("Build your business website for free.");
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
});
