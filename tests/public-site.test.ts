import { beforeEach, describe, expect, it, vi } from "vitest";

const { createPublicSupabaseClientMock } = vi.hoisted(() => ({
  createPublicSupabaseClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/sites/public-supabase-client", () => ({
  createPublicSupabaseClient: createPublicSupabaseClientMock,
}));

import { getTemplatePackage } from "@/features/templates/template-registry";
import { getPublicSiteAsset, getPublicSitePublication } from "@/server/sites/public-site";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const templateId = "tpl_biostudio_v1";
const template = getTemplatePackage(templateId)!;
if (!template) throw new Error("Public site test template is missing.");
const templateManifest = template.manifest;
const templateDefaultDocument = template.defaultDocument;

function publicationRow(overrides: Record<string, unknown> = {}) {
  return {
    site_id: siteId,
    public_slug: "sample-shop-12345678",
    slug: "sample-shop",
    name: "Sample Shop",
    publication_version: 2,
    template_id: templateId,
    template_version: templateManifest.version,
    content_schema_version: templateManifest.documentSchemaVersion,
    snapshot: templateDefaultDocument,
    asset_ids: [],
    ...overrides,
  };
}

function mockRpc(data: unknown, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  createPublicSupabaseClientMock.mockReturnValue({ rpc });
  return rpc;
}

beforeEach(() => vi.clearAllMocks());

describe("public site publication resolution", () => {
  it("rejects malformed site IDs without querying Supabase", async () => {
    await expect(getPublicSitePublication("not_a_uuid")).resolves.toBeNull();
    expect(createPublicSupabaseClientMock).not.toHaveBeenCalled();
  });

  it("returns only a current snapshot that matches the installed template version", async () => {
    const rpc = mockRpc([publicationRow()]);
    const result = await getPublicSitePublication(siteId);
    expect(rpc).toHaveBeenCalledWith("get_public_site_snapshot_by_identifier", { p_identifier: siteId });
    expect(result).toMatchObject({
      siteId, publicSlug: "sample-shop-12345678", publicationVersion: 2, templateId, templateVersion: templateManifest.version, assetIds: [],
    });
    expect(result?.document.site.title).toBe(templateDefaultDocument.site.title);
  });

  it("keeps legacy UUID routes working while the alias migration is pending", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } })
      .mockResolvedValueOnce({ data: [publicationRow({ public_slug: undefined })], error: null });
    createPublicSupabaseClientMock.mockReturnValue({ rpc });
    const result = await getPublicSitePublication(siteId);
    expect(rpc).toHaveBeenNthCalledWith(1, "get_public_site_snapshot_by_identifier", { p_identifier: siteId });
    expect(rpc).toHaveBeenNthCalledWith(2, "get_public_site_snapshot", { p_site_id: siteId });
    expect(result?.siteId).toBe(siteId);
    expect(result?.publicSlug).toBe(siteId);
  });

  it("resolves a readable public alias to its canonical site", async () => {
    const rpc = mockRpc([publicationRow()]);
    const result = await getPublicSitePublication("sample-shop-12345678");
    expect(rpc).toHaveBeenCalledWith("get_public_site_snapshot_by_identifier", {
      p_identifier: "sample-shop-12345678",
    });
    expect(result?.siteId).toBe(siteId);
    expect(result?.publicSlug).toBe("sample-shop-12345678");
  });

  it("fails closed when the snapshot template version is unavailable", async () => {
    mockRpc([publicationRow({ template_version: "9.9.9" })]);
    await expect(getPublicSitePublication(siteId)).resolves.toBeNull();
  });

  it("fails closed when the immutable asset manifest differs from the snapshot", async () => {
    mockRpc([publicationRow({ asset_ids: [assetId] })]);
    await expect(getPublicSitePublication(siteId)).resolves.toBeNull();
  });

  it("returns no page when the public snapshot RPC has no current publication", async () => {
    mockRpc([]);
    await expect(getPublicSitePublication(siteId)).resolves.toBeNull();
  });

  it("resolves only an asset explicitly included in the current publication", async () => {
    mockRpc([{
      object_path: siteId + "/" + assetId + "/image.webp",
      mime_type: "image/webp",
      alt_text: "Product image",
    }]);
    await expect(getPublicSiteAsset(siteId, assetId)).resolves.toEqual({
      objectPath: siteId + "/" + assetId + "/image.webp",
      mimeType: "image/webp",
      altText: "Product image",
    });
  });

  it("rejects asset paths that do not match the requested site and asset", async () => {
    mockRpc([{
      object_path: "other-site/" + assetId + "/image.webp",
      mime_type: "image/webp",
      alt_text: "",
    }]);
    await expect(getPublicSiteAsset(siteId, assetId)).resolves.toBeNull();
  });
});
