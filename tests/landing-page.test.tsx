import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingPage } from "@/features/marketing/landing-page";

describe("BringMyWeb public landing page", () => {
  it("renders the refreshed hero, product demo, value sections and footer", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain("Make a page.");
    expect(html).toContain("Know who is interested.");
    expect(html).toContain("Send a birthday surprise, invite your guests or collect registrations.");
    expect(html).toContain("One-time publishing payment");
    expect(html).toContain("No automatic renewal");
    expect(html).toContain("Saved drafts retained after expiry");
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
    expect(html).not.toContain("openGetStartedModal");
    expect(html).not.toContain("Redirecting to builder");
  });

  it("exposes an accessible light/dark theme control and a sample-only enquiry form", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain("Switch to dark mode");
    expect(html).toContain("Interactive preview · ClassLink admissions");
    expect(html).toContain("Preview only");
    expect(html).toContain('aria-live="polite"');
  });
});
