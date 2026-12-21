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

function configureDatabase(options: {
  site?: unknown;
  siteError?: unknown;
  publicationError?: unknown;
  assets?: unknown[];
  assetError?: unknown;
  storageError?: unknown;
  rpcError?: unknown;
} = {}) {
  const makeQuery = (result: { data?: unknown; error?: unknown }) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of ["select", "eq", "in", "limit"]) {
      query[method] = vi.fn().mockReturnValue(query);
    }
    query.maybeSingle = vi.fn().mockResolvedValue(result);
    return query;
  };

  const siteQuery = makeQuery({ data: options.site ?? { published_version: null }, error: options.siteError ?? null });
  const publicationQuery = makeQuery({ data: [], error: options.publicationError ?? null });
  const assetQuery = makeQuery({ data: options.assets ?? [{ id: assetId, object_path: siteId + "/" + assetId + "/image.webp" }], error: options.assetError ?? null });
  publicationQuery.limit.mockResolvedValue({ data: [], error: options.publicationError ?? null });
  assetQuery.in.mockResolvedValue({ data: options.assets ?? [{ id: assetId, object_path: siteId + "/" + assetId + "/image.webp" }], error: options.assetError ?? null });
  const from = vi.fn((table: string) => {
    if (table === "sites") return siteQuery;
    if (table === "site_publications") return publicationQuery;
    if (table === "site_assets") return assetQuery;
    throw new Error("Unexpected table query: " + table);
  });
  const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: "https://storage.example.test/signed" }, error: options.storageError ?? null });
  const rpc = vi.fn().mockResolvedValue({ data: [], error: options.rpcError ?? null });
  createClientMock.mockResolvedValue({ from, storage: { from: vi.fn(() => ({ createSignedUrl })) }, rpc });
  return { from, siteQuery, publicationQuery, assetQuery };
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
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("enables publishing only when the schema and owner-scoped media checks pass", async () => {
    const { from, siteQuery, publicationQuery, assetQuery } = configureDatabase({
      site: { published_version: null },
      assets: [{ id: assetId, object_path: siteId + "/" + assetId + "/image.webp" }],
    });
    const result = await getSitePublicationReadiness(userId, siteId);

    expect(siteQuery.select).toHaveBeenCalledWith("published_version");
    expect(siteQuery.eq).toHaveBeenNthCalledWith(1, "id", siteId);
    expect(siteQuery.eq).toHaveBeenNthCalledWith(2, "user_id", userId);
    expect(publicationQuery.select).toHaveBeenCalledWith("publication_version");
    expect(assetQuery.eq).toHaveBeenCalledWith("owner_id", userId);
    expect(assetQuery.select).toHaveBeenCalledWith("id, object_path");
    expect(from).toHaveBeenCalledWith("site_publications");
    expect(result).toMatchObject({
      status: "draft",
      canPublish: true,
      publicationEnabled: true,
      checks: {
        savedDraftValid: true,
        mediaReferencesValid: true,
        publicationSchemaAvailable: true,
      },
      blockers: [],
    });
  });

  it("blocks publishing when a referenced asset is missing", async () => {
    configureDatabase({ assets: [] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.mediaReferencesValid).toBe(false);
    expect(result?.blockers).toHaveLength(1);
  });

  it("keeps publishing disabled when the publication schema is not deployed", async () => {
    const { from } = configureDatabase({
      siteError: { message: "column published_version does not exist" },
    });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.publicationEnabled).toBe(false);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.publicationSchemaAvailable).toBe(false);
    expect(result?.blockers).toContain("Publishing remains disabled until the immutable publication schema and public snapshot contract are deployed.");
    expect(from).not.toHaveBeenCalledWith("site_publications");
  });

  it("does not query asset metadata for drafts without media references", async () => {
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, name: "Text site", slug: "text-site", document: { sections: [] },
    });
    const { from } = configureDatabase({ siteError: { message: "schema not deployed" } });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(from).not.toHaveBeenCalledWith("site_assets");
    expect(result?.checks.mediaReferencesValid).toBe(true);
    expect(result?.canPublish).toBe(false);
  });

  it("rejects malformed asset identifiers without querying asset metadata", async () => {
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, name: "Invalid site", slug: "invalid-site",
      document: { sections: [{ props: { heroImageAssetId: "not-an-asset-uuid" } }] },
    });
    const { from } = configureDatabase();
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(from).not.toHaveBeenCalledWith("site_assets");
    expect(result?.checks.mediaReferencesValid).toBe(false);
  });

  it("fails closed when the media ownership lookup errors", async () => {
    configureDatabase({ assetError: { message: "database unavailable" } });
    await expect(getSitePublicationReadiness(userId, siteId))
      .rejects.toThrow("media references could not be verified");
  });

  it("blocks publishing when the media object is missing from private storage", async () => {
    configureDatabase({ storageError: { message: "Object not found" } });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.mediaReferencesValid).toBe(false);
    expect(result?.blockers).toContain("One or more draft images are missing, inaccessible or do not belong to this website.");
  });

  it("reports an existing publication as published instead of always returning draft", async () => {
    configureDatabase({ site: { published_version: 2 } });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.status).toBe("published");
    expect(result?.currentPublicationVersion).toBe(2);
  });

  it("keeps publishing disabled when the public snapshot RPC is unavailable", async () => {
    configureDatabase({ rpcError: { code: "PGRST202", message: "function not found" } });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.publicationEnabled).toBe(false);
    expect(result?.canPublish).toBe(false);
  });
});
