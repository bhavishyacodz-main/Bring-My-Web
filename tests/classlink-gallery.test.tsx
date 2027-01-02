import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Gallery from "@/app/templates/page";
import { educationId } from "@/features/templates/classlink/model";
import { getCustomerTemplate } from "@/server/templates/customer-catalogue";

const { listSites, registry } = vi.hoisted(() => ({
  listSites: vi.fn(),
  registry: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  usePathname: () => "/templates",
}));
vi.mock("@/server/auth/require-user", () => ({
  requireUser: async () => ({ id: "customer" }),
}));
vi.mock("@/server/sites/list-sites", () => ({ listSitesForUser: listSites }));
vi.mock("@/server/sites/list-template-trial-redemptions", () => ({
  listTemplateTrialRedemptions: async () => ({ available: true, records: [] }),
  listTemplateFirstPublications: async () => ({ available: true, records: [] }),
}));
vi.mock("@/server/billing/list-commercial-plans", () => ({
  listPublicCommercialPlans: async () => [],
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: registry }) }),
  }),
}));

async function renderGallery() {
  return renderToStaticMarkup(
    await Gallery({ searchParams: Promise.resolve({q:"ClassLink"}) }),
  );
}

describe("ClassLink gallery actions", () => {
  const legacy = ["one", "two"].map(id => ({
    id, name: "SkillBridge — Education & Coaching", slug: "skillbridge-" + id,
    templateId: educationId, status: "draft",
  }));

  it.each([0, 2])("offers direct editing and a separate preview with %i legacy drafts", async (count) => {
    const manifest = getCustomerTemplate("classlink")!.manifest;
    registry.mockResolvedValueOnce({
      data: [
        {
          template_id: educationId,
          template_version: manifest.version,
          content_schema_version: manifest.documentSchemaVersion,
          publication_status: "published",
        },
      ],
    });
    listSites.mockResolvedValueOnce(legacy.slice(0, count));
    const html = await renderGallery();
    expect(html).not.toContain("SkillBridge —");
    expect(html).toContain('aria-label="Preview ClassLink"');
    expect(html).not.toContain("Quick edit");
    expect(html).toMatch(/<div class="market-actions"><button[^>]*aria-haspopup="dialog"[^>]*aria-label="Edit for free — ClassLink"/);
    expect(html).toMatch(/<dialog[^>]*>[\s\S]*?<button[^>]*type="submit"[^>]*>Create draft<\/button>/);
  });

  it("keeps an existing draft and its own inbox reachable if the registry is down", async () => {
    registry.mockResolvedValueOnce({ error: true });
    listSites.mockResolvedValueOnce([
      ...legacy,
      {
        id: "demo",
        name: "Sunrise",
        slug: "classlink-sunrise",
        templateId: educationId,
        status: "draft",
      },
    ]);
    const html = await renderGallery();
    expect(html).not.toContain("SkillBridge —");
    expect(html).toContain('aria-label="My site — ClassLink"');
    expect(html).toContain('href="/dashboard/sites/demo/edit"');
    expect(html).toContain('href="/dashboard/enquiries?site=demo"');
    expect(html).not.toContain("Edit for free — ClassLink");
  });

  it("offers a retry instead of risking duplicate creation when site lookup fails", async () => {
    registry.mockResolvedValueOnce({ data: [] });
    listSites.mockRejectedValueOnce(new Error("offline"));
    const html = await renderGallery();
    expect(html).toContain("Refresh website status");
    expect(html).not.toContain("Edit for free — ClassLink");
  });
});
