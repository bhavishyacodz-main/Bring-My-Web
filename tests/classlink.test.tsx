import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  getCustomerTemplate,
  listCustomerTemplates,
} from "@/server/templates/customer-catalogue";
import {
  getTemplatePackage,
  validateDocumentForTemplate,
} from "@/features/templates/template-registry";
import {
  createTemplateBase,
  nextTemplates,
  launchIds,
} from "@/features/templates/launch";
import {
  educationId,
  starter,
  readAcademy,
  example,
  review,
  withAcademy,
} from "@/features/templates/classlink/model";
import { AcademyPage } from "@/features/templates/classlink/academy";
import { GET, PATCH } from "@/app/api/dashboard/enquiries/[enquiryId]/route";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/request-origin", () => ({
  isSameOriginRequest: () => true,
}));
const { client } = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: client }));

describe("ClassLink launch", () => {
  const template = getTemplatePackage(educationId)!;
  it("offers only the new design while keeping historical documents readable", () => {
    expect(listCustomerTemplates().map((t) => t.slug)).toEqual(["classlink"]);
    expect(getCustomerTemplate("skillbridge-education")).toBeNull();
    expect(getTemplatePackage("bio-studio")).toBeDefined();
    expect(readAcademy(template.defaultDocument)).toBeNull();
    expect(
      readAcademy(getCustomerTemplate("classlink")!.defaultDocument),
    ).toEqual(example);
    expect(nextTemplates).toHaveLength(10);
    expect(new Set(nextTemplates.map((t) => t.templateId)).size).toBe(10);
    for (const t of nextTemplates) {
      expect(launchIds).not.toContain(t.templateId);
      expect(getCustomerTemplate(t.slug)).toBeNull();
    }
  });
  it("builds independent starter forms, guides and dashboard definitions", () => {
    for (const t of nextTemplates) {
      const first = createTemplateBase(t.slug, "site-one");
      const second = createTemplateBase(t.slug, "site-two");
      first.sections[0].content = "Edited";
      expect(second.sections[0].content).toBe("");
      expect(first.scope).not.toEqual(second.scope);
      expect(first.dashboard.title).toEqual(t.dashboard);
      expect(first.dashboard.columns).toEqual(
        first.fields.map((field) => field.id),
      );
      expect(first.guide[0].target).toBe(first.sections[0].id);
    }
  });
  it("saves a valid blank starter and reviews real content before launch", () => {
    const doc = starter(template.defaultDocument, "Bright Academy");
    const data = readAcademy(doc)!;
    expect(data.name).toBe("Bright Academy");
    expect(data.address).toBe("");
    expect(data.courses[0].fee).toBe("");
    expect(validateDocumentForTemplate(educationId, doc).valid).toBe(true);
    expect(review(data, false)[0][0]).toBe("Courses");
    expect(review(example, false)).toEqual([]);
    expect(review({ ...example, phone: "12" }, true).map((i) => i[0])).toEqual([
      "Contact",
      "Photo",
    ]);
    const full = withAcademy(
      doc,
      {
        ...example,
        alt: "Classroom",
        teachers: [{ name: "Sam", subject: "Maths" }],
      },
      "cf15cf2a-75dc-458f-904f-fc81cd127b8a",
    );
    expect(validateDocumentForTemplate(educationId, full).valid).toBe(true);
    expect(readAcademy(full)?.teachers[0].name).toBe("Sam");
    expect(readAcademy(doc)).toEqual(data);
  });
  it("keeps test and live forms separate and respects visibility", () => {
    const preview = renderToStaticMarkup(<AcademyPage data={example} />);
    expect(preview).toContain("Test enquiry");
    expect(preview).toContain(example.courses[0].title);
    const live = renderToStaticMarkup(
      <AcademyPage
        data={{ ...example, showCourses: false, showContact: false }}
        send={vi.fn()}
      />,
    );
    expect(live).toContain("Send enquiry");
    expect(live).not.toContain(example.address);
    expect(live).not.toContain(example.courses[0].title);
  });
});

describe("website inbox boundaries", () => {
  const site = "10000000-0000-4000-8000-000000000001";
  const other = "20000000-0000-4000-8000-000000000002";
  const enquiryId = "30000000-0000-4000-8000-000000000003";
  it.each([
    "",
    "?site=bad",
    "?site=" + other,
    "?site=" + site + "&site=" + other,
    "?site=" + site,
  ])(
    "checks owner, site and message before reading or writing %s",
    async (query) => {
      const rpc = vi.fn().mockResolvedValue({ data: true });
      client.mockResolvedValue({
        auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
        rpc,
        from: () => {
          const filters: Record<string, string> = {};
          return {
            select() {
              return this;
            },
            eq(k: string, v: string) {
              filters[k] = v;
              return this;
            },
            async maybeSingle() {
              return {
                data:
                  filters.owner_id === "owner" &&
                  filters.site_id === site &&
                  filters.id === enquiryId
                    ? { message: "private" }
                    : null,
              };
            },
          };
        },
      });
      const url =
        "https://example.org/api/dashboard/enquiries/" + enquiryId + query;
      const context = { params: Promise.resolve({ enquiryId }) };
      const read = await GET(new Request(url), context);
      const write = await PATCH(
        new Request(url, {
          method: "PATCH",
          body: JSON.stringify({ action: "read" }),
        }),
        context,
      );
      const correct = query === "?site=" + site;
      expect(read?.status).toBe(correct ? 200 : 404);
      expect(write?.status).toBe(correct ? 200 : 404);
      expect(rpc).toHaveBeenCalledTimes(correct ? 1 : 0);
    },
  );
});
