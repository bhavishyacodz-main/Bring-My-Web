import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getPublicSitePublicationMock } = vi.hoisted(() => ({
  getPublicSitePublicationMock: vi.fn(),
}));

vi.mock("@/server/sites/public-site", () => ({
  getPublicSitePublication: getPublicSitePublicationMock,
}));
vi.mock("@/features/templates/published-template-renderer", () => ({
  default: () => null,
}));

import { generateMetadata } from "@/app/s/[siteId]/page";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function publication(heroImageAssetId = assetId, assetIds = [assetId]) {
  return {
    siteId,
    publicSlug: "sample-website-bbbbbbbb",
    document: {
      site: { title: "Sample website", description: "A sample description" },
      sections: [{ id: "hero", type: "hero", enabled: true, props: { heroImageAssetId } }],
    },
    assetIds,
  };
}

beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("APP_URL", "https://bringmyweb.example"); });
afterEach(() => vi.unstubAllEnvs());

describe("public website metadata", () => {
  it("sets a site-specific canonical URL and only exposes an approved hero image", async () => {
    getPublicSitePublicationMock.mockResolvedValue(publication());
    const metadata = await generateMetadata({ params: Promise.resolve({ siteId }) });
    expect(metadata.alternates?.canonical).toBe("https://bringmyweb.example/s/sample-website-bbbbbbbb");
    expect(metadata.openGraph?.images).toEqual([
      { url: "https://bringmyweb.example/api/public/sites/" + siteId + "/assets/" + assetId, alt: "Sample website" },
    ]);
  });

  it("omits the social image when the hero asset is not in the published asset manifest", async () => {
    getPublicSitePublicationMock.mockResolvedValue(publication(assetId, []));
    const metadata = await generateMetadata({ params: Promise.resolve({ siteId }) });
    expect(metadata.openGraph).not.toHaveProperty("images");
  });

  it("omits a social image when the hero section has no image", async () => {
    getPublicSitePublicationMock.mockResolvedValue(publication("", []));
    const metadata = await generateMetadata({ params: Promise.resolve({ siteId }) });
    expect(metadata.openGraph).not.toHaveProperty("images");
  });
});
