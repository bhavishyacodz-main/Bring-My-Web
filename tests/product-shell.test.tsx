import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "@/app/page";

describe("BringMyWeb product shell", () => {
  it("renders the homepage with clear entry points", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('class="lp-shell lp2"');
    expect(html).toContain("Make a website for the");
    expect(html).toContain("Try live demo");
    expect(html).toContain('href="/templates">Templates</a>');
    expect(html).toContain('aria-label="Main navigation"');
    expect(html).toContain('aria-label="Choose a website preview"');
    expect(html).toContain("Choose. ");
    expect(html).toContain("Personalize. Publish.");
  });

  it("keeps existing signed-in workspace responsive styles", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain(".marketing-hero");
    expect(css).toContain(".workspace-shell");
    expect(css).toContain("@media (max-width:640px)");
    expect(css).toContain(".workspace-rail");
    expect(css).toContain("Final shared UI consistency layer.");
    expect(css).toContain(".workspace-mobile-account");
    expect(css).toContain(".bmw-editor--mobile-preview .bmw-editor-canvas-scroll");
  });

  it("loads scoped homepage styles and preserves shared product UI tokens", () => {
    const layout = readFileSync(resolve(process.cwd(), "src/app/layout.tsx"), "utf8");
    const css = readFileSync(resolve(process.cwd(), "src/features/marketing/landing-page.css"), "utf8");
    const foundation = readFileSync(resolve(process.cwd(), "src/styles/bmw-ui.css"), "utf8");
    expect(layout.split('@/styles/bmw-ui.css').length - 1).toBe(1);
    expect(layout.split('@/features/marketing/landing-page.css').length - 1).toBe(1);
    expect(css).toContain(".lp-shell.lp2");
    expect(css).toContain(':root[data-theme="dark"] .lp-shell.lp2');
    expect(css).toContain("@media (max-width: 390px)");
    expect(css).toContain("@media (max-width: 700px)");
    expect(css).toContain("@media (max-width: 900px)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":focus-visible");
    expect(css).not.toMatch(/(^|\n)\s*(button|input|select|textarea|dialog|:root)\s*\{/);
    expect(foundation).toContain("--bmw-ui-canvas");
    expect(foundation).toContain("--bmw-ui-danger");
    expect(foundation).toContain(".bmw-ui .bmw-ui-button--primary");
  });
});
