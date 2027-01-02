import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { supportDraft, supportEmail } from "@/app/support/contact";
import { SupportForm } from "@/app/support/support-form";
import { campaigns, referralDestination } from "@/features/affiliate/campaigns";
import { Earnings } from "@/features/affiliate/earnings";
import { designFor } from "@/features/templates/instant/model";

describe("customer help", () => {
  it("keeps a report in the message body and the recipient fixed", () => {
    const report = supportDraft("Payment", "Order #123", "₹29 & a+b?\n&cc=someone");
    const url = new URL(report.href);
    expect(url.pathname).toBe(supportEmail);
    expect(url.searchParams.get("body")).toContain("₹29 & a+b?\n&cc=someone");
    expect(url.searchParams.has("cc")).toBe(false);
  });
  it("explains that the visitor prepares an email", () => {
    expect(renderToStaticMarkup(<SupportForm />)).toContain("Prepare email");
  });
});
describe("creator links", () => {
  it("only links to known designs", () => {
    for (const campaign of campaigns) {
      expect(designFor(campaign.slug)).toBeDefined();
      expect(referralDestination(campaign.slug)).toBe("/templates/" + campaign.slug);
    }
    for (const value of [null, ["smart-registration"], "//example.org", "../dashboard"]) {
      expect(referralDestination(value)).toBe("/templates");
    }
  });
  it("illustrates half of the total spent by five eligible customers", () => {
    expect(renderToStaticMarkup(<Earnings />)).toContain("₹372.50");
  });
});
