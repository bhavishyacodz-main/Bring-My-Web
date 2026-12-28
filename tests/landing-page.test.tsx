import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingPage } from "@/features/marketing/landing-page";

describe("BringMyWeb public landing page", () => {
  it("renders the refreshed hero, product demo, value sections and footer", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain("Build your business website for free.");
    expect(html).toContain("Know who is interested.");
    expect(html).toContain("one-time payment when you are ready");
    expect(html).toContain("Your gym.");
    expect(html).toContain("website.");
    expect(html).toContain("24 hours free · No card required");
    expect(html).toContain("Ask about memberships");
    expect(html).toContain("No automatic renewal");
    expect(html).toContain("Your drafts stay saved after expiry");
    expect(html).toContain('id="demo"');
    expect(html).toContain("SAMPLE DASHBOARD");
    expect(html).toContain('id="why-us"');
    expect(html).toContain('id="easy-editing"');
    expect(html).toContain('id="footer"');
  });

  it("routes primary actions into the real signup and login flows", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain('href="/login?next=%2Ftemplates&amp;message=google-only-signup"');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/login?next=%2Ftemplates"');
    expect(html).toContain('href="#demo"');
    expect(html).toContain("Start free trial");
    expect(html).not.toContain("openGetStartedModal");
    expect(html).not.toContain("Redirecting to builder");
  });

  it("exposes an accessible light/dark theme control and a sample-only enquiry form", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain("Switch to dark mode");
    expect(html).toContain("Sample business scenarios");
    expect(html).toContain("Preview only");
    expect(html).toContain('aria-live="polite"');
  });
});
