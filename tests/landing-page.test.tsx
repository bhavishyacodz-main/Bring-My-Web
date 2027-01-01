import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingPage } from "@/features/marketing/landing-page";

describe("BringMyWeb public landing page", () => {
  it("renders the new editorial homepage and its real navigation destinations", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain("Make a website for the");
    expect(html).toContain("moment.");
    expect(html).toContain('href="/templates">Choose a template');
    expect(html).toContain('href="/pricing">Pricing');
    expect(html).toContain('href="/affiliate">Affiliate');
    expect(html).toContain('href="/login">Sign in');
    expect(html).toContain('aria-label="Main navigation"');
    expect(html).toContain('aria-label="Footer navigation"');
  });

  it("renders accessible, selectable website preview tabs with verified categories", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain('role="tablist" aria-label="Choose a website preview"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Birthday");
    expect(html).toContain("Invitation");
    expect(html).toContain("Registration");
    expect(html).toContain('href="/templates?category=celebrations"');
    expect(html).toContain('href="/templates?category=invitations"');
    expect(html).toContain('href="/templates?category=registration"');
  });

  it("preserves the private local enquiry demo and its inbox state", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain('id="demo"');
    expect(html).toContain("Sample data only");
    expect(html).toContain("Sample inbox");
    expect(html).toContain("Add sample enquiry");
    expect(html).toContain("Mark all read");
    expect(html).toContain("no message, phone number or form entry leaves this preview");
    expect(html).toContain('aria-live="polite"');
  });

  it("shows the actual free-editing, expiry and no-renewal disclosures", () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain("Free editing");
    expect(html).toContain("No automatic renewal");
    expect(html).toContain("Public access pauses until publishing access is restored.");
    expect(html).toContain('href="/pricing">See publishing plans');
    expect(html).toContain("Read full publishing terms and plans");
  });
});
