import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, getSiteDraftForUserMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  getSiteDraftForUserMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/server/sites/get-site-draft", () => ({ getSiteDraftForUser: getSiteDraftForUserMock }));

import { getSitePublicationReadiness } from "@/server/sites/publication-readiness";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function configureAssetLookup(data: unknown[] = [], error: unknown = null) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.in.mockResolvedValue({ data, error });
  createClientMock.mockResolvedValue({ from: vi.fn().mockReturnValue(query) });
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
  getSiteDraftForUserMock.mockResolvedValue({
    id: siteId,
    name: "Example site",
    slug: "example-site",
    document: { sections: [{ props: { heroImageAssetId: assetId } }] },
  });
});

describe("read-only site publication readiness", () => {
  it("fails closed for malformed IDs and sites without an accessible valid draft", async () => {
    await expect(getSitePublicationReadiness(userId, "not-a-uuid")).resolves.toBeNull();
    expect(getSiteDraftForUserMock).not.toHaveBeenCalled();

    getSiteDraftForUserMock.mockResolvedValueOnce(null);
    await expect(getSitePublicationReadiness(userId, siteId)).resolves.toBeNull();
  });

  it("confirms media references only for assets owned by the same site and user", async () => {
    const query = configureAssetLookup([{ id: assetId }]);
    const result = await getSitePublicationReadiness(userId, siteId);

    expect(query.select).toHaveBeenCalledWith("id");
    expect(query.eq).toHaveBeenNthCalledWith(1, "site_id", siteId);
    expect(query.eq).toHaveBeenNthCalledWith(2, "owner_id", userId);
    expect(query.in).toHaveBeenCalledWith("id", [assetId]);
    expect(result).toMatchObject({
      status: "draft",
      canPublish: false,
      publicationEnabled: false,
      checks: { savedDraftValid: true, mediaReferencesValid: true },
    });
    expect(result?.blockers).toHaveLength(1);
  });

  it("blocks publication when a referenced asset is missing", async () => {
    configureAssetLookup([]);
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.mediaReferencesValid).toBe(false);
    expect(result?.blockers).toHaveLength(2);
  });

  it("does not query Storage metadata for drafts without media references", async () => {
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, name: "Text site", slug: "text-site", document: { sections: [] },
    });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(result?.checks.mediaReferencesValid).toBe(true);
    expect(result?.canPublish).toBe(false);
  });

  it("rejects malformed asset identifiers without querying the database", async () => {
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, name: "Invalid site", slug: "invalid-site",
      document: { sections: [{ props: { heroImageAssetId: "not-an-asset-uuid" } }] },
    });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(result?.checks.mediaReferencesValid).toBe(false);
  });

  it("fails closed when the media ownership lookup errors", async () => {
    configureAssetLookup([], { message: "database unavailable" });
    await expect(getSitePublicationReadiness(userId, siteId))
      .rejects.toThrow("media references could not be verified");
  });
});
