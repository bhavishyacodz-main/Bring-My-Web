import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomerPreviewLink } from "@/features/templates/template-runtime";

describe("CustomerPreviewLink", () => {
  it("renders a real anchor for an accepted customer URL", () => {
    const markup = renderToStaticMarkup(
      <CustomerPreviewLink href="#sec_contact_info" className="customer-cta">Contact us</CustomerPreviewLink>,
    );
    expect(markup).toContain('<a class="customer-cta" href="#sec_contact_info">Contact us</a>');
  });

  it("renders missing or unsafe destinations as non-interactive accessible text", () => {
    for (const href of ["", "#", "javascript:alert(1)", undefined]) {
      const markup = renderToStaticMarkup(
        <CustomerPreviewLink href={href} className="customer-cta">Contact us</CustomerPreviewLink>,
      );
      expect(markup).toContain('<span class="customer-cta" aria-disabled="true">Contact us</span>');
      expect(markup).not.toContain("<a ");
      expect(markup).not.toContain("href=");
    }
  });

  it("forces safe rel values for links that open a new tab", () => {
    const markup = renderToStaticMarkup(
      <CustomerPreviewLink href="https://example.com" target="_blank" rel="opener">Visit site</CustomerPreviewLink>,
    );
    expect(markup).toContain('rel="noopener noreferrer"');
  });
});
