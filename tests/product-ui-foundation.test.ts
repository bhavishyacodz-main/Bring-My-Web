import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("scoped BMW product UI foundation", () => {
  const css = read("src/styles/bmw-ui.css");
  const layout = read("src/app/layout.tsx");
  const themeControl = read("src/features/theme/theme-control.tsx");

  it("loads the shared stylesheet once from the existing server layout", () => {
    expect(layout.match(/@\/styles\/bmw-ui\.css/g)).toHaveLength(1);
    expect(layout).toContain("ThemeInitializer");
    expect(layout).toContain('strategy="beforeInteractive"');
    expect(layout).not.toContain("use client");
  });

  it("opts only the product appearance control into the foundation", () => {
    expect(themeControl).toContain('className="workspace-appearance-control bmw-ui bmw-ui-field"');
    expect(themeControl).toContain('className="bmw-ui-input"');
    expect(themeControl).toContain('window.dispatchEvent(new Event("bmw-theme-change"))');
    expect(themeControl).toContain('pathname.startsWith("/s/")');
    expect(themeControl).toContain('pathname.startsWith("/gym/")');
  });

  it("provides semantic light and dark tokens using the existing theme attribute", () => {
    for (const token of [
      "--bmw-ui-canvas", "--bmw-ui-surface", "--bmw-ui-ink", "--bmw-ui-muted",
      "--bmw-ui-line", "--bmw-ui-accent", "--bmw-ui-accent-ink", "--bmw-ui-focus", "--bmw-ui-shadow", "--bmw-ui-success",
      "--bmw-ui-warning", "--bmw-ui-danger",
    ]) expect(css).toContain(token);
    expect(css).toContain(':root[data-theme="dark"] .bmw-ui');
    expect(css).toContain("--bmw-ui-canvas: #ffffff");
    expect(css).toContain("--bmw-ui-canvas: #000000");
    expect(css).toContain("--bmw-ui-accent: #000000");
    expect(css).toContain("--bmw-ui-accent: #ffffff");
  });

  it("keeps component selectors opt-in and avoids broad element styling", () => {
    expect(css).toContain(".bmw-ui-button--primary");
    expect(css).toContain(".bmw-ui-button--secondary");
    expect(css).toContain(".bmw-ui-button--subtle");
    expect(css).toContain(".bmw-ui-button--destructive");
    expect(css).toContain(".bmw-ui-icon-button");
    expect(css).toContain(".bmw-ui-status");
    expect(css).toContain(".bmw-ui-alert");
    expect(css).toContain(".bmw-ui-skeleton");
    expect(css).toContain(".bmw-ui-dialog-surface");
    expect(css).not.toMatch(/(^|\n)\s*(button|input|select|textarea|dialog|:root)\s*\{/);
    expect(css).not.toMatch(/(^|\n)\s*\*\s*\{/);
    expect(css).not.toMatch(/(^|\n)\s*\.bmw-ui-(?:button|icon-button|input|status|alert|skeleton|dialog-surface)/);
  });

  it("keeps controls touch-sized, readable on mobile, and reduced-motion aware", () => {
    expect(css).toContain("min-height: 44px");
    expect(css).toContain("font-size: 16px");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(":disabled");
    expect(css).toContain("[aria-busy=\"true\"]");
  });

  it("does not opt public template renderers or SDK styles into product controls", () => {
    const instant = read("src/features/templates/instant/instant.css");
    const modules = read("src/features/designs/modules.css");
    const custom = read("src/features/designs/custom.css");
    expect(instant).not.toContain("bmw-ui");
    expect(modules).not.toContain("bmw-ui");
    expect(custom).not.toContain("bmw-ui");
    expect(layout).toContain('@/features/templates/instant/instant.css');
    expect(layout).toContain('@/features/designs/modules.css');
    expect(layout).toContain('@/features/designs/custom.css');
  });
});
