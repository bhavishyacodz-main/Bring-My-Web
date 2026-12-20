import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "@/app/page";

describe("BringMyWeb product shell", () => {
  it("renders the redesigned landing page with clear entry points", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('class="marketing-shell"');
    expect(html).toContain("A website that feels");
    expect(html).toContain("Create your website");
    expect(html).toContain("Explore templates");
    expect(html).toContain('aria-label="Main navigation"');
    expect(html).toContain('aria-label="Website workspace preview"');
    expect(html).toContain("Make it your own");
  });

  it("defines responsive landing and signed-in workspace layouts", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain(".marketing-hero");
    expect(css).toContain(".workspace-shell");
    expect(css).toContain(".workspace-stats");
    expect(css).toContain("@media (max-width:640px)");
    expect(css).toContain(".workspace-rail");
    expect(css).toContain(".project-empty");
  });
});
