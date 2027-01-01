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

function entitlement(overrides: Record<string, unknown>) {
  return {
    entitled: false,
    expires_at: null,
    trial_eligible: false,
    trial_used: false,
    trial_started_at: null,
    trial_expires_at: null,
    entitlement_source: null,
    total_expires_at: null,
    next_starts_at: null,
    next_expires_at: null,
    upcoming_entitlement_count: 0,
    ...overrides,
  };
}

function configureDatabase(options: {
  site?: unknown;
  siteError?: unknown;
  publicationError?: unknown;
  entitlements?: unknown[];
  entitlementError?: unknown;
  entitlementData?: unknown;
  mediaAvailable?: boolean;
  mediaError?: unknown;
  rpcError?: unknown;
  snapshotData?: unknown;
  identifierError?: unknown;
} = {}) {
  const makeQuery = (result: { data?: unknown; error?: unknown }) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of ["select", "eq", "in", "limit"]) {
      query[method] = vi.fn().mockReturnValue(query);
    }
    query.maybeSingle = vi.fn().mockResolvedValue(result);
    query.order = vi.fn().mockResolvedValue(result);
    query.limit = vi.fn().mockResolvedValue(result);
    return query;
  };

  const siteQuery = makeQuery({ data: options.site ?? { published_version: null }, error: options.siteError ?? null });
  const publicationQuery = makeQuery({ data: [], error: options.publicationError ?? null });
  const from = vi.fn((table: string) => {
    if (table === "sites") return siteQuery;
    if (table === "site_publications") return publicationQuery;
    throw new Error("Unexpected table query: " + table);
  });
  const now = Date.now();
  const activeEntitlement = (options.entitlements ?? []).find((item) => {
    const value = item as { starts_at?: string; expires_at?: string };
    return typeof value.starts_at === "string" && typeof value.expires_at === "string"
      && Date.parse(value.starts_at) <= now && Date.parse(value.expires_at) > now;
  }) as { expires_at?: string } | undefined;
  const rpc = vi.fn(async (name: string) => {
    if (name === "get_public_site_snapshot_by_identifier") return { data: options.snapshotData ?? null, error: options.identifierError ?? options.rpcError ?? null };
    if (name === "get_public_site_snapshot") return { data: options.snapshotData ?? null, error: options.rpcError ?? null };
    if (name === "get_my_site_publication_entitlement") return {
      data: options.entitlementData ?? [entitlement({
        entitled: Boolean(activeEntitlement), expires_at: activeEntitlement?.expires_at ?? null,
        trial_eligible: false, trial_used: false, trial_started_at: null, trial_expires_at: null, entitlement_source: null,
      })],
      error: options.entitlementError ?? null,
    };
    if (name === "site_media_references_available") return { data: options.mediaAvailable ?? true, error: options.mediaError ?? null };
    throw new Error("Unexpected RPC: " + name);
  });
  createClientMock.mockResolvedValue({ from, rpc });
  return { from, siteQuery, publicationQuery, rpc };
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
    const { from, siteQuery, publicationQuery, rpc } = configureDatabase({
      site: { published_version: null },
      entitlements: [{ starts_at: new Date(Date.now() - 1000).toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() }],
    });
    const result = await getSitePublicationReadiness(userId, siteId);

    expect(siteQuery.select).toHaveBeenCalledWith("published_version, public_slug, custom_public_slug");
    expect(siteQuery.eq).toHaveBeenNthCalledWith(1, "id", siteId);
    expect(siteQuery.eq).toHaveBeenNthCalledWith(2, "user_id", userId);
    expect(publicationQuery.select).toHaveBeenCalledWith("publication_version");
    expect(rpc).toHaveBeenCalledWith("get_my_site_publication_entitlement", { p_site_id: siteId });
    expect(rpc).toHaveBeenCalledWith("site_media_references_available", { p_site_id: siteId, p_asset_ids: [assetId] });
    expect(from).toHaveBeenCalledWith("site_publications");
    expect(result).toMatchObject({
      status: "draft",
      complimentaryPublishing: false,
      canPublish: true,
      publicationEnabled: true,
      checks: {
        savedDraftValid: true,
        mediaReferencesValid: true,
        publicationSchemaAvailable: true,
      },
      blockers: [],
      blockerCodes: [],
    });
  });

  it("reports a reserved address for a private draft without claiming public availability", async () => {
    configureDatabase({site:{published_version:null,public_slug:"generated-12345678",custom_public_slug:"my-reserved-address"}});
    expect(await getSitePublicationReadiness(userId,siteId)).toMatchObject({status:"draft",publicSlug:"my-reserved-address",publicSiteAvailable:false});
  });

  it("recognizes account-level complimentary access without an expiry", async () => {
    configureDatabase({ entitlementData: [entitlement({ entitled: true, expires_at: null, trial_eligible: false, trial_used: false, trial_started_at: null, trial_expires_at: null, entitlement_source: "complimentary" })] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.publishingEntitled).toBe(true);
    expect(result?.complimentaryPublishing).toBe(true);
    expect(result?.entitlementExpiresAt).toBeNull();
    expect(result?.canPublish).toBe(true);
  });

  it("allows the first publication only when the database reports an unused template trial", async () => {
    configureDatabase({ entitlementData: [entitlement({
      entitled: false, expires_at: null, trial_eligible: true, trial_used: false,
      trial_started_at: null, trial_expires_at: null, entitlement_source: null,
    })] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.trialEligible).toBe(true);
    expect(result?.trialUsed).toBe(false);
    expect(result?.canPublish).toBe(true);
    expect(result?.blockerCodes).not.toContain("PUBLISHING_ENTITLEMENT_REQUIRED");
  });

  it("recognizes an active trial and preserves its authoritative expiry", async () => {
    const startedAt = "2026-12-23T10:00:00.000Z";
    const expiresAt = "2026-12-24T10:00:00.000Z";
    configureDatabase({ entitlementData: [entitlement({
      entitled: true, expires_at: expiresAt, trial_eligible: false, trial_used: true,
      trial_started_at: startedAt, trial_expires_at: expiresAt, entitlement_source: "trial",
    })] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result).toMatchObject({
      publishingEntitled: true, trialEligible: false, trialUsed: true,
      trialStartedAt: startedAt, trialExpiresAt: expiresAt, entitlementSource: "trial", canPublish: true,
    });
  });

  it("does not reopen a trial for a recreated site after paid-first publication", async () => {
    configureDatabase({ entitlementData: [entitlement({
      entitled: false, expires_at: null, trial_eligible: false, trial_used: false,
      trial_started_at: null, trial_expires_at: null, entitlement_source: null,
    })] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.trialEligible).toBe(false);
    expect(result?.trialUsed).toBe(false);
    expect(result?.canPublish).toBe(false);
    expect(result?.blockers.join(" ")).toContain("previously published on this account");
  });

  it("keeps a used and expired trial blocked until a paid entitlement is active", async () => {
    configureDatabase({ entitlementData: [entitlement({
      entitled: false, expires_at: null, trial_eligible: false, trial_used: true,
      trial_started_at: "2026-12-20T10:00:00.000Z", trial_expires_at: "2026-12-21T10:00:00.000Z",
      entitlement_source: null,
    })] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.trialEligible).toBe(false);
    expect(result?.trialUsed).toBe(true);
    expect(result?.canPublish).toBe(false);
    expect(result?.blockerCodes).toContain("PUBLISHING_ENTITLEMENT_REQUIRED");
  });

  it("does not treat a new draft as an automatically approved trial", async () => {
    configureDatabase({ entitlements: [] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.publicationEnabled).toBe(true);
    expect(result?.publishingEntitled).toBe(false);
    expect(result?.complimentaryPublishing).toBe(false);
    expect(result?.canPublish).toBe(false);
  });

  it("blocks publishing when a referenced asset is missing", async () => {
    configureDatabase({ mediaAvailable: false });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.mediaReferencesValid).toBe(false);
    expect(result?.blockers).toContain("One or more draft images are missing, inaccessible or do not belong to this website.");
    expect(result?.blockerCodes).toContain("MEDIA_REFERENCES_INVALID");
  });

  it("keeps publishing disabled when the publication schema is not deployed", async () => {
    const { from } = configureDatabase({
      siteError: { message: "column published_version does not exist" },
    });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.publicationEnabled).toBe(false);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.publicationSchemaAvailable).toBe(false);
    expect(result?.blockers).toContain("Publishing remains disabled until the publication and entitlement database contracts are deployed.");
    expect(result?.blockerCodes).toContain("PUBLICATION_SCHEMA_UNAVAILABLE");
    expect(from).not.toHaveBeenCalledWith("site_publications");
  });

  it("does not query asset metadata for drafts without media references", async () => {
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, name: "Text site", slug: "text-site", document: { sections: [] },
    });
    const { from, rpc } = configureDatabase({ siteError: { message: "schema not deployed" } });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(from).not.toHaveBeenCalledWith("site_assets");
    expect(rpc).not.toHaveBeenCalledWith("site_media_references_available", expect.anything());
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
    const result = await (async () => {
      configureDatabase({ mediaError: { message: "database unavailable" } });
      return getSitePublicationReadiness(userId, siteId);
    })();
    expect(result?.checks.mediaReferencesValid).toBe(false);
    expect(result?.canPublish).toBe(false);
  });

  it("blocks publishing when the media object is missing from private storage", async () => {
    configureDatabase({ mediaAvailable: false });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.canPublish).toBe(false);
    expect(result?.checks.mediaReferencesValid).toBe(false);
    expect(result?.blockers).toContain("One or more draft images are missing, inaccessible or do not belong to this website.");
  });

  it("reports an existing publication as published instead of always returning draft", async () => {
    configureDatabase({ site: { published_version: 2 }, entitlements: [{ starts_at: new Date(Date.now() - 1000).toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() }] });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.status).toBe("published");
    expect(result?.currentPublicationVersion).toBe(2);
  });

  it("returns the current canonical address only from the matching public snapshot", async () => {
    const {rpc} = configureDatabase({
      site: {published_version: 2},
      entitlementData: [entitlement({entitled: true})],
      snapshotData: [{site_id: siteId, publication_version: 2, public_slug: "my-custom-link"}],
    });
    expect(await getSitePublicationReadiness(userId, siteId)).toMatchObject({publicSiteAvailable:true, publicSlug:"my-custom-link"});
    expect(rpc).toHaveBeenCalledWith("get_public_site_snapshot_by_identifier",{p_identifier:siteId});
  });

  it.each([[[]], [[{site_id: userId, publication_version:2, public_slug:"foreign"}]], [[{site_id:siteId,publication_version:1, public_slug:"old"}]]])("does not advertise unmatched or inaccessible public snapshots (%j)", async (snapshotData) => {
    configureDatabase({site:{published_version:2},entitlementData:[entitlement({entitled:true})],snapshotData});
    expect(await getSitePublicationReadiness(userId,siteId)).toMatchObject({publicSiteAvailable:false,publicSlug:null,currentPublicationVersion:2});
  });

  it("preserves the original identifier contract on an older database", async () => {
    const {rpc} = configureDatabase({
      site:{published_version:2},entitlementData:[entitlement({entitled:true})],
      identifierError:{code:"PGRST202"},snapshotData:[{site_id:siteId,publication_version:2}],
    });
    expect(await getSitePublicationReadiness(userId,siteId)).toMatchObject({publicSiteAvailable:true,publicSlug:siteId,publicationEnabled:true});
    expect(rpc).toHaveBeenCalledWith("get_public_site_snapshot",{p_site_id:siteId});
  });

  it("blocks an expired published site while preserving its current version", async () => {
    configureDatabase({
      site: { published_version: 3 },
      entitlements: [{ starts_at: new Date(Date.now() - 86400000).toISOString(), expires_at: new Date(Date.now() - 1000).toISOString() }],
    });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.status).toBe("published");
    expect(result?.currentPublicationVersion).toBe(3);
    expect(result?.publishingEntitled).toBe(false);
    expect(result?.canPublish).toBe(false);
    expect(result?.blockers).toContain("Publishing access has expired. Renew publishing access before publishing or restoring this website.");
    expect(result?.blockerCodes).toContain("PUBLISHING_ENTITLEMENT_REQUIRED");
  });

  it("keeps publishing disabled when the public snapshot RPC is unavailable", async () => {
    configureDatabase({ rpcError: { code: "PGRST202", message: "function not found" } });
    const result = await getSitePublicationReadiness(userId, siteId);
    expect(result?.publicationEnabled).toBe(false);
    expect(result?.canPublish).toBe(false);
  });
});
