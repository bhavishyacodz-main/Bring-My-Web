import { it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  parsePackage,
  seed,
  snapshot,
  missingPackageField,
  replacePageLayout,
} from "@/features/designs/package";
import { CustomPage } from "@/features/designs/custom";
import { sdkExample } from "@/features/designs/sdk-prompt";
const { getPublication, getAssets } = vi.hoisted(() => ({
  getPublication: vi.fn(),
  getAssets: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/sites/public-site", () => ({
  getPublicSitePublication: getPublication,
  getPublicSiteAssetUrls: getAssets,
}));
vi.mock("@/server/auth/app-url", () => ({
  getAppOrigin: () => "https://bringmyweb.example",
}));
vi.mock("@/features/templates/published-template-renderer", () => ({
  default: () => null,
}));
import {
  generateMetadata,
  default as PublicSubpage,
} from "@/app/s/[siteId]/[pageSlug]/page";
const input = {
  ...sdkExample,
  layout: {
    tag: "div",
    children: [
      { tag: "h1", text: "Studio site" },
      { tag: "a", text: "About", page: "about" },
    ],
  },
  pages: [
    {
      slug: "about",
      title: "About the studio",
      description: "Learn about our design studio",
      layout: {
        tag: "section",
        children: [
          {
            tag: "h1",
            text: "About our studio",
            label: "About headline",
            required: true,
          },
          { tag: "a", text: "Home", page: "home" },
          { tag: "registration" },
          { tag: "photo", slot: "team", label: "Team photo" },
        ],
      },
    },
  ],
};
beforeEach(() => {
  vi.clearAllMocks();
});
it("validates and roundtrips pages with real canonical navigation", () => {
  const spec = parsePackage(input);
  const doc = seed(spec);
  const snap = snapshot(doc, spec.base)!;
  expect(snap.pages).toEqual(spec.pages);
  const home = renderToStaticMarkup(
    <CustomPage spec={spec} publicBase="/s/site-one" live form={<p>Form</p>} />,
  );
  const about = renderToStaticMarkup(
    <CustomPage
      spec={spec}
      page="about"
      publicBase="/s/site-one"
      live
      form={<p>Form</p>}
      photos={{ team: "/approved/photo" }}
    />,
  );
  expect(home).toContain('href="/s/site-one/about"');
  expect(home).not.toContain("About our studio");
  expect(about).toContain('href="/s/site-one"');
  expect(about).toContain("/approved/photo");
  expect(about).toContain("Form");
  const changed = replacePageLayout(spec, "about", {
    tag: "h1",
    text: "",
    label: "About headline",
    required: true,
  });
  expect(missingPackageField(changed)).toContain(
    "About the studio: Complete About headline",
  );
  expect(spec.layout).toEqual(changed.layout);
});
it("rejects unknown links, duplicate/unsafe slugs and cross-page duplicates", () => {
  const about = input.pages[0];
  for (const pages of [
    [{ ...about, slug: "../admin" }],
    [{ ...about, slug: "home" }],
    [about, about],
    [{ ...about, layout: { tag: "p", text: "Bad", page: "about" } }],
    [
      {
        ...about,
        layout: {
          tag: "div",
          children: [
            {
              tag: "a",
              text: "Both",
              page: "about",
              href: "https://example.com",
            },
          ],
        },
      },
    ],
  ])
    expect(() => parsePackage({ ...input, pages })).toThrow();
  expect(() => parsePackage({ ...input, pages: [] })).toThrow(/Unknown page/);
  expect(() =>
    parsePackage({
      ...input,
      layout: {
        tag: "div",
        children: [...input.layout.children, { tag: "registration" }],
      },
    }),
  ).toThrow();
  expect(() =>
    parsePackage({
      ...input,
      layout: {
        tag: "div",
        children: [...input.layout.children, { tag: "photo", slot: "team" }],
      },
    }),
  ).toThrow();
});
it("uses published page metadata and refuses unpublished or unknown pages", async () => {
  const doc = seed(parsePackage(input));
  const pub = {
    siteId: "site-one",
    publicSlug: "site-one-public",
    templateId: "tpl_smart_registration_v1",
    document: doc,
    assetIds: [],
    publicationVersion: 1,
  };
  getPublication.mockResolvedValue(pub);
  const params = (pageSlug: string) => ({
    params: Promise.resolve({ siteId: "site-one", pageSlug }),
  });
  const meta = await generateMetadata(params("about"));
  expect(meta.alternates?.canonical).toBe(
    "https://bringmyweb.example/s/site-one-public/about",
  );
  expect(meta.description).toBe("Learn about our design studio");
  getAssets.mockResolvedValue({});
  await PublicSubpage(params("about"));
  expect(getAssets).toHaveBeenCalledWith("site-one", []);
  expect((await generateMetadata(params("unknown"))).robots).toEqual({
    index: false,
    follow: false,
  });
  await expect(PublicSubpage(params("unknown"))).rejects.toThrow(
    "NEXT_HTTP_ERROR_FALLBACK;404",
  );
  getPublication.mockResolvedValue(null);
  await expect(PublicSubpage(params("about"))).rejects.toThrow(
    "NEXT_HTTP_ERROR_FALLBACK;404",
  );
});
