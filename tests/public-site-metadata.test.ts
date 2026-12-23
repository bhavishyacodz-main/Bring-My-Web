import { beforeEach, describe, expect, it, vi } from "vitest";

const { getPublicationMock, getAppOriginMock } = vi.hoisted(() => ({
  getPublicationMock: vi.fn(),
  getAppOriginMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/sites/public-site", () => ({
  getPublicSitePublication: getPublicationMock,
}));
vi.mock("@/server/auth/app-url", () => ({
  getAppOrigin: getAppOriginMock,
}));

import { getTemplatePackage } from "@/features/templates/template-registry";
import { generateMetadata } from "@/app/s/[siteId]/page";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(() => {
  vi.clearAllMocks();
  getAppOriginMock.mockReturnValue("https://bringmyweb.example");
});

describe("published website metadata", () => {
  it("uses an absolute canonical URL and only an approved hero image", async () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.heroImageAssetId = assetId;
    getPublicationMock.mockResolvedValue({
      siteId,
      publicSlug: "sample-website-bbbbbbbb",
      document,
      assetIds: [assetId],
    });

    const metadata = await generateMetadata({ params: Promise.resolve({ siteId }) });
    const imageUrl = "https://bringmyweb.example/api/public/sites/" + siteId + "/assets/" + assetId;
    expect(metadata.alternates?.canonical).toBe("https://bringmyweb.example/s/sample-website-bbbbbbbb");
    expect(metadata.openGraph).toMatchObject({
      url: "https://bringmyweb.example/s/sample-website-bbbbbbbb",
      images: [{ url: imageUrl, alt: document.site.title }],
    });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", images: [imageUrl] });
  });

  it("omits unapproved images and absolute canonical URLs when APP_URL is unavailable", async () => {
    const template = getTemplatePackage("bio-studio")!;
    const document = structuredClone(template.defaultDocument);
    const hero = document.sections.find((section) => section.type === "hero")!;
    hero.props.heroImageAssetId = assetId;
    getPublicationMock.mockResolvedValue({ siteId, publicSlug: "sample-website-bbbbbbbb", document, assetIds: [] });
    getAppOriginMock.mockImplementation(() => { throw new Error("APP_URL missing"); });

    const metadata = await generateMetadata({ params: Promise.resolve({ siteId }) });
    expect(metadata.alternates?.canonical).toBeUndefined();
    expect((metadata.openGraph as { images?: unknown } | undefined)?.images).toBeUndefined();
    expect(metadata.twitter).toEqual({ card: "summary" });
  });
});
