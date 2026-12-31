import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Gallery from "@/app/templates/page";
import Detail from "@/app/templates/design/[id]/page";
import { starters } from "@/features/designs/starters";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/templates",
  useRouter: () => ({}),
}));
vi.mock("@/server/auth/require-user", () => ({
  requireUser: async () => ({ id: "viewer" }),
}));
vi.mock("@/server/sites/list-sites", () => ({
  listSitesForUser: async () => [],
}));
vi.mock("@/server/sites/list-template-trial-redemptions", () => ({
  listTemplateFirstPublications: async () => ({ available: true, records: [] }),
  listTemplateTrialRedemptions: async () => ({ available: true, records: [] }),
}));
vi.mock("@/server/templates/customer-template-availability", () => ({
  canCreateTemplate: () => true,
  listAvailableTemplateVersions: async () => [],
}));
vi.mock("@/server/billing/list-commercial-plans", () => ({
  listPublicCommercialPlans: async () => [],
}));
vi.mock("@/server/templates/studio", () => ({
  designs: async (_: boolean, id?: string) =>
    starters
      .map((p, i) => ({
        id: "12345678-1234-1234-1234-12345678901" + i,
        package: p,
        listed: true,
      }))
      .filter((t) => !id || id === t.id),
}));
vi.mock("@/features/designs/related", () => ({ Related: () => null }));
async function browse(category: string, q = "") {
  return renderToStaticMarkup(
    await Gallery({ searchParams: Promise.resolve({ category, q }) }),
  );
}
it("filters uploaded and built-in designs by group", async () => {
  const page = await browse("personal");
  expect(page).toContain("Anniversary Letter</h2>");
  expect(page).toContain("Birthday Surprise</h2>");
  expect(page).not.toContain("Event Feedback</h2>");
  const tools = await browse("utility");
  expect(tools).toContain("Event Feedback</h2>");
  expect(tools).not.toContain("ClassLink</h2>");
  const shops = await browse("business");
  expect(shops).toContain("ClassLink</h2>");
  expect(shops).toContain("Photography Enquiry</h2>");
  expect(shops).not.toContain("Anniversary Letter</h2>");
});
it("keeps search and category on the detail round trip", async () => {
  const gallery = await browse("services", "photography");
  expect(gallery).toContain("1 template</strong>");
  expect(gallery).toContain(
    "returnTo=%2Ftemplates%3Fq%3Dphotography%26category%3Dservices",
  );
  const detail = renderToStaticMarkup(
    await Detail({
      params: Promise.resolve({ id: "12345678-1234-1234-1234-123456789015" }),
      searchParams: Promise.resolve({
        returnTo: "/templates?q=photography&category=services",
      }),
    }),
  );
  expect(detail).toContain(
    'href="/templates?q=photography&amp;category=services"',
  );
});
