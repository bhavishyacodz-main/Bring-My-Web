import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Gallery from "@/app/templates/page";
import Detail from "@/app/templates/design/[id]/page";
import { Library } from "@/features/designs/library";
import type { Listing } from "@/server/templates/studio";
import { starters } from "@/features/designs/starters";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/templates",
  useRouter: () => ({}),
}));
const session = vi.hoisted(() => ({ user: { id: "viewer" } as {id:string} | null, sites: vi.fn(async () => []) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({auth: {getUser: async () => ({data: {user: session.user}})}}),
}));
vi.mock("@/server/sites/list-sites", () => ({
  listSitesForUser: session.sites,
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
async function browse(category: string, q = "", feature?: string) {
  return renderToStaticMarkup(
    await Gallery({ searchParams: Promise.resolve({ category, q, feature }) }),
  );
}
it("filters uploaded and built-in designs by group", async () => {
  const page = await browse("personal");
  expect(page).toContain("What will you");
  expect(page).toContain("Search templates");
  expect(page).toContain("Feature");
  expect(page).toContain("Any feature");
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
it("filters by real response metadata without advertising unsupported features", async () => {
  const responseTemplates = await browse("personal", "", "responses");
  expect(responseTemplates).toContain("Digital Invitation</h2>");
  expect(responseTemplates).not.toContain("Birthday Surprise</h2>");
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
  expect(detail).toContain('aria-label="Interactive website preview" role="dialog" aria-modal="true"');
  expect(detail).toContain("← View details");
  const inline = renderToStaticMarkup(await Detail({
    params: Promise.resolve({ id: "12345678-1234-1234-1234-123456789015" }),
    searchParams: Promise.resolve({ draftTemplate: "resume" }),
  }));
  expect(inline).toContain("Full screen");
  expect(detail).toContain("Desktop");
  expect(detail).toContain("Mobile");
  expect(detail).toContain("Live preview");
  expect(detail).toMatch(/class="bm-detail-nav"[^>]*>[\s\S]*aria-label="Appearance"/);
  expect(detail.match(/aria-label="Appearance"/g)).toHaveLength(1);
});


it("exposes Delete beside Hide and Publish for saved studio versions", () => {
  const base: Listing = {
    id:"12345678-1234-1234-1234-123456789010", listed:true, archived:false,
    created_at:"2027-01-01T00:00:00Z", package:starters[0], author_name:"Test author",
    rights_confirmed:true, price_overrides:{}, custom_durations:false, gallery_rank:null, gallery_badge:null,
  };
  const html = renderToStaticMarkup(<Library rows={[base,{...base,id:"12345678-1234-1234-1234-123456789011",listed:false}]} plans={[]} />);
  expect(html.match(/class="bm-delete-version"[^>]*>Delete<\/button>/g)).toHaveLength(2);
  expect(html).toContain(">Hide</button>");
  expect(html).toContain(">Publish template</button>");
  expect(html).toContain("Existing customer websites are not affected.");
});

it("allows guests to preview without reading private websites", async () => {
  session.user = null;
  try {
    const gallery = await browse("personal");
    expect(gallery).toContain("Birthday Surprise</h2>");
    expect(gallery).toContain("Sign in to edit");
    expect(gallery).not.toContain("Refresh trial eligibility");
    const detail = renderToStaticMarkup(await Detail({
      params: Promise.resolve({ id: "12345678-1234-1234-1234-123456789015" }),
      searchParams: Promise.resolve({returnTo:"/templates?category=personal"}),
    }));
    expect(detail).toContain("/login?next=%2Ftemplates%2Fdesign%2F");
    expect(detail).toContain("Sign in to edit");
    expect(session.sites).not.toHaveBeenCalled();
  } finally { session.user = {id:"viewer"}; }
});
