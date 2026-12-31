import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  listPlans: vi.fn(),
  listTemplates: vi.fn(() => [
    { id: "tpl_biostudio_v1", name: "BioStudio", useCases: ["Professionals", "Creators"], description: "A professional website for your work and business." },
    { id: "tpl_skillbridge_education_v1", name: "My SkillBridge", useCases: ["Education", "Training"], description: "A website for courses, faculty and student enquiries." },
    { id: "tpl_gym_membership_manager_v1", name: "Gym Membership Manager", useCases: ["Gyms", "Fitness studios"], description: "A gym website and owner dashboard for memberships." },
  ]),
  createClient: vi.fn(),
  listSites: vi.fn(),
}));

vi.mock("@/server/billing/list-commercial-plans", () => ({ listPublicCommercialPlans: mocks.listPlans, listCommercialPlansForSites:async (_sites:unknown,plans:unknown)=>plans }));
vi.mock("@/server/templates/customer-catalogue", () => ({ listCustomerTemplates: mocks.listTemplates }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/server/sites/list-sites", () => ({ listSitesForUser: mocks.listSites }));

import PricingPage, { metadata } from "@/app/pricing/page";

const durations = [7, 30, 90, 180, 365] as const;
const bioPrices = [79, 199, 499, 899, 1499];
const skillPrices = [129, 349, 899, 1599, 2799];
const planRows = [
  ...durations.map((durationDays, index) => ({
    templateId: "tpl_biostudio_v1", durationDays, priceInr: bioPrices[index],
    limits: { storageMb: 100, trafficGbPer30Days: 5, productsOrServices: 50, courses: null, faculty: null, vehicles: null, drivers: null, enquiriesPer30Days: null, enquiriesMode: "whatsapp-based" as const, bookingRequestsPer30Days: null },
    support: "standard" as const,
  })),
  ...durations.map((durationDays, index) => ({
    templateId: "tpl_skillbridge_education_v1", durationDays, priceInr: skillPrices[index],
    limits: { storageMb: 250, trafficGbPer30Days: 10, productsOrServices: null, courses: 30, faculty: 20, vehicles: null, drivers: null, enquiriesPer30Days: 500, enquiriesMode: "limited" as const, bookingRequestsPer30Days: null },
    support: "standard" as const,
  })),
  ...[30, 90, 180].map((durationDays, index) => ({
    templateId: "tpl_gym_membership_manager_v1", durationDays, priceInr: [299, 499, 749][index],
    limits: { storageMb: 250, trafficGbPer30Days: 10, productsOrServices: null, courses: null, faculty: null, vehicles: null, drivers: null, enquiriesPer30Days: null, enquiriesMode: "limited" as const, bookingRequestsPer30Days: null },
    support: "standard" as const,
  })),
];

describe("public commercial pricing page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listPlans.mockResolvedValue(planRows);
    mocks.createClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    mocks.listSites.mockResolvedValue([]);
  });


  it.each([["AuthSessionMissingError", false], ["AuthRetryableFetchError", true]] as const)(
    "distinguishes a guest from an outage (%s)", async (name, showWarning) => {
      mocks.createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null }, error: { name } }) } });
      const html = renderToStaticMarkup(await PricingPage({ searchParams: Promise.resolve({}) }));
      expect(html.includes("Your sign-in status could not be checked")).toBe(showWarning);
    },
  );

  it("keeps free website creation available when the commercial catalogue is empty", async () => {
    mocks.listPlans.mockResolvedValue([]);
    const page = await PricingPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("No publishing plans are currently available");
    expect(html).toContain("Create a free website");
    expect(html).not.toContain("Review paid publishing plans");
  });

  it("keeps free website creation available when the commercial catalogue request fails", async () => {
    mocks.listPlans.mockRejectedValue(new Error("catalogue unavailable"));
    const page = await PricingPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("Pricing could not be loaded");
    expect(html).toContain("Retry pricing");
    expect(html).toContain("Create a free website");
  });

  it("does not offer duplicate website creation for an unverified existing-site link", async () => {
    const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mocks.createClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } }, error: null }) },
    });
    mocks.listSites.mockResolvedValue([]);
    const page = await PricingPage({ searchParams: Promise.resolve({ site: siteId, template: "tpl_biostudio_v1" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("Return to My Sites");
    expect(html).not.toContain("Create a free website");
  });

  it("uses the server-verified owner template instead of a URL template for existing-site actions", async () => {
    const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mocks.createClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } }, error: null }) },
    });
    mocks.listSites.mockResolvedValue([{ id: siteId, templateId: "tpl_gym_membership_manager_v1" }]);
    const page = await PricingPage({ searchParams: Promise.resolve({ site: siteId, template: "tpl_biostudio_v1" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('href="/dashboard/sites/' + siteId + '/edit"');
    expect(html).toContain("Return to editor");
    expect(mocks.listSites).toHaveBeenCalledWith("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  });

  it("does not advertise paused RentAnything or automatic first-purchase discounts", () => {
    expect(metadata.description).not.toContain("RentAnything");
  });

  it("shows standard catalogue prices for all published launch templates", async () => {
    const page = await PricingPage({ searchParams: Promise.resolve({ duration: "30" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("₹79");
    expect(html).toContain("₹199");
    expect(html).toContain("₹349");
    expect(html).toContain("₹129");
    expect(html).toContain("₹1,499");
    expect(html).toContain("₹2,799");
    expect(html).toContain("Gym Membership Manager");
    expect(html).toContain("₹299");
    expect(html).not.toContain("RentAnything");
    expect(html).not.toContain("5 GB");
    expect(html).not.toContain("10 GB");
    expect(html).toContain("Create a free website");
    expect(html).not.toContain("Create a free website · ₹");
    expect(html).not.toContain("Eligible first-purchase offer");
    expect(html).not.toContain("first-purchase offer is available");
  });

  it("selects the requested one-year catalogue price without changing included limits", async () => {
    const page = await PricingPage({ searchParams: Promise.resolve({ duration: "365" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("₹1,499");
    expect(html).toContain("₹2,799");
    expect(html).toContain("100 MB website storage");
    expect(html).toContain("250 MB website storage");
    expect(html).toContain("Up to 50 products or services");
    expect(html).toContain("Up to 30 courses");
  });

  it("uses one shared benefits list per template and a selectable publishing duration", async () => {
    const page = await PricingPage({ searchParams: Promise.resolve({ duration: "30" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('name="duration"');
    expect(html).toContain("Choose publishing duration");
    expect(html.match(/Everything included/g)).toHaveLength(3);
    expect(html).toContain("A public website with a shareable BringMyWeb link while access is active");
    expect(html).toContain("Managed hosting and HTTPS while publishing access is active");
  });

  it("discloses free account access and template-specific resource limits", async () => {
    const page = await PricingPage({ searchParams: Promise.resolve({ duration: "30" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("six website drafts");
    expect(html).toContain("50 MB of shared draft storage");
    expect(html).toContain("Up to 50 products or services");
    expect(html).toContain("Up to 30 courses");
    expect(html).toContain("Up to 20 faculty profiles");
    expect(html).toContain("500 in-app enquiries per 30 days");
    expect(html).toContain("₹6.63 per day");
    expect(html).toContain("₹11.63 per day");
    expect(html).toContain("No automatic renewal");
    expect(html).not.toContain("Standard customer support");
    expect(html).not.toContain("Priority support");
    expect(html).toContain("The standard request window is 72 hours after successful payment; later requests may be submitted for owner discretion.");
    expect(html).toContain('href="/login?next=%2Fdashboard%2Fbilling"');
  });
});
