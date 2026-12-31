import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, getSiteDraftForUserMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  getSiteDraftForUserMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/server/sites/get-site-draft", () => ({ getSiteDraftForUser: getSiteDraftForUserMock }));

import { listSitePublications, publishSiteSnapshot, rollbackSitePublication } from "@/server/sites/publications";
import { sdkExample } from "@/features/designs/sdk-prompt";
import { parsePackage, seed } from "@/features/designs/package";
import { inspectLayout } from "@/features/designs/layout";

const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const checksum = "a".repeat(32);

function makeClient(options: { rpcData?: unknown; rpcError?: unknown; assetRows?: unknown[]; historyRows?: unknown[]; currentPublishedVersion?: number | null; currentPublication?: unknown } = {}) {
  const rpc = vi.fn().mockResolvedValue({ data: options.rpcData ?? [{
    site_id: siteId, publication_version: 2, source_draft_revision: 7,
    snapshot_checksum: checksum, created_at: "2026-12-21T00:00:00.000Z",
  }], error: options.rpcError ?? null });
  const assetQuery = { select: vi.fn(), eq: vi.fn(), in: vi.fn() };
  assetQuery.select.mockReturnValue(assetQuery);
  assetQuery.eq.mockReturnValue(assetQuery);
  assetQuery.in.mockResolvedValue({ data: options.assetRows ?? [{ id: assetId }], error: null });
  const siteQuery = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { id: siteId, published_version: options.currentPublishedVersion ?? null }, error: null }) };
  siteQuery.select.mockReturnValue(siteQuery);
  siteQuery.eq.mockReturnValue(siteQuery);
  const historyQuery = { select: vi.fn(), eq: vi.fn(), lt: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: options.currentPublication ?? null, error: null }), order: vi.fn(), limit: vi.fn().mockResolvedValue({ data: options.historyRows ?? [], error: null }) };
  historyQuery.select.mockReturnValue(historyQuery);
  historyQuery.eq.mockReturnValue(historyQuery);
  historyQuery.lt.mockReturnValue(historyQuery);
  historyQuery.order.mockReturnValue(historyQuery);
  const from = vi.fn((table: string) => table === "sites" ? siteQuery : table === "site_assets" ? assetQuery : historyQuery);
  createClientMock.mockResolvedValue({ from, rpc });
  return { rpc, assetQuery, siteQuery, historyQuery };
}

beforeEach(() => {
  vi.clearAllMocks();
  getSiteDraftForUserMock.mockResolvedValue({
    id: siteId, name: "Example", slug: "example", templateId: "tpl", revision: 7,
    document: { sections: [{ props: { heroImageAssetId: assetId } }] },
  });
});

describe("immutable site publication application contract", () => {
  it("rejects missing SDK-required text before publishing", async () => {
    const { rpc } = makeClient();
    const spec = parsePackage(structuredClone(sdkExample));
    inspectLayout(spec.layout!).fields[0].text = "";
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, templateId: "tpl_smart_registration_v1", revision: 7, document: seed(spec),
    });
    expect(await publishSiteSnapshot({ userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: 1 }))
      .toMatchObject({ ok: false, reason: "invalid", message: "Complete Main headline before publishing." });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("publishes only the exact owner-scoped draft revision and expected publication version", async () => {
    const { rpc, assetQuery } = makeClient();
    const result = await publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: 1,
    });
    expect(assetQuery.eq).toHaveBeenCalledWith("site_id", siteId);
    expect(assetQuery.eq).toHaveBeenCalledWith("owner_id", userId);
    expect(rpc).toHaveBeenCalledWith("publish_site_snapshot", {
      p_site_id: siteId, p_expected_draft_revision: 7, p_expected_publication_version: 1,
    });
    expect(result).toMatchObject({ ok: true, publication: { publication_version: 2, source_draft_revision: 7 } });
  });

  it("does not call the publication RPC for a stale draft revision", async () => {
    const { rpc } = makeClient();
    const result = await publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 6, expectedPublicationVersion: null,
    });
    expect(result).toMatchObject({ ok: false, reason: "conflict", currentRevision: 7 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when referenced media is missing", async () => {
    const { rpc } = makeClient({ assetRows: [] });
    const result = await publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: null,
    });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed site IDs and malformed media references before persistence", async () => {
    const { rpc } = makeClient();
    await expect(publishSiteSnapshot({
      userId, siteId: "bad-id", expectedDraftRevision: 7, expectedPublicationVersion: null,
    })).resolves.toMatchObject({ ok: false, reason: "invalid" });
    getSiteDraftForUserMock.mockResolvedValueOnce({
      id: siteId, name: "Example", slug: "example", revision: 7,
      document: { sections: [{ props: { heroImageAssetId: "not-a-uuid" } }] },
    });
    await expect(publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: null,
    })).resolves.toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps an atomic database concurrency conflict to a retryable conflict", async () => {
    makeClient({ rpcError: { code: "40001" } });
    await expect(publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: null,
    })).resolves.toMatchObject({ ok: false, reason: "conflict" });
  });

  it("maps an unpublished template registry entry to a safe publication failure", async () => {
    makeClient({ rpcError: { code: "P0001", message: "TEMPLATE_UNAVAILABLE" } });
    await expect(publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: 1,
    })).resolves.toMatchObject({ ok: false, reason: "invalid", message: expect.stringContaining("template") });
  });

  it("maps the database deletion-pending barrier to a publication conflict", async () => {
    makeClient({ rpcError: { code: "55000" } });
    await expect(publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: 1,
    })).resolves.toMatchObject({ ok: false, reason: "conflict", message: expect.stringContaining("pending deletion request") });
  });

  it("maps the database deletion-pending barrier to a rollback conflict", async () => {
    makeClient({ rpcError: { code: "55000" } });
    await expect(rollbackSitePublication({
      userId, siteId, targetPublicationVersion: 1, expectedPublicationVersion: 2,
    })).resolves.toMatchObject({ ok: false, reason: "conflict", message: expect.stringContaining("pending deletion request") });
  });

  it("lists metadata only, never snapshot contents, and scopes the site to its owner", async () => {
    const { siteQuery, historyQuery } = makeClient();
    await expect(listSitePublications(userId, siteId, 20)).resolves.toEqual([]);
    expect(siteQuery.eq).toHaveBeenNthCalledWith(2, "user_id", userId);
    expect(historyQuery.select).toHaveBeenCalledWith(expect.not.stringMatching(/(?:^|,\s*)snapshot(?:,|$)/));
    expect(historyQuery.order).toHaveBeenCalledWith("publication_version", { ascending: false });
    await expect(listSitePublications(userId, siteId, 101)).resolves.toBeNull();
  });


  it("recovers a publication that committed before its RPC response was lost", async () => {
    const { rpc } = makeClient({
      rpcError: { code: "40001", message: "serialization conflict" },
      currentPublishedVersion: 2,
      currentPublication: {
        site_id: siteId,
        publication_version: 2,
        source_draft_revision: 7,
        snapshot_checksum: checksum,
        created_at: "2026-12-21T00:00:00.000Z",
        created_by: userId,
        template_id: "tpl",
      },
    });
    await expect(publishSiteSnapshot({
      userId, siteId, expectedDraftRevision: 7, expectedPublicationVersion: 1,
    })).resolves.toMatchObject({
      ok: true,
      publication: { publication_version: 2, source_draft_revision: 7 },
    });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("paginates publication history using an exclusive version cursor", async () => {
    const { historyQuery } = makeClient();
    await expect(listSitePublications(userId, siteId, 25, 10)).resolves.toEqual([]);
    expect(historyQuery.lt).toHaveBeenCalledWith("publication_version", 10);
  });

  it("rolls back by appending a new publication version while preserving earlier history", async () => {
    const historicalRows = [
      { site_id: siteId, publication_version: 2, source_draft_revision: 7, template_id: "tpl", template_version: "1", content_schema_version: 1, snapshot_checksum: checksum, action: "rollback", based_on_publication_version: 1, created_by: userId, created_at: "2026-12-21T00:02:00.000Z" },
      { site_id: siteId, publication_version: 1, source_draft_revision: 6, template_id: "tpl", template_version: "1", content_schema_version: 1, snapshot_checksum: checksum, action: "publish", based_on_publication_version: null, created_by: userId, created_at: "2026-12-21T00:01:00.000Z" },
    ];
    const { rpc, historyQuery } = makeClient({ historyRows: historicalRows });
    const result = await rollbackSitePublication({
      userId, siteId, targetPublicationVersion: 1, expectedPublicationVersion: 1,
    });
    expect(rpc).toHaveBeenCalledWith("rollback_site_publication", {
      p_site_id: siteId, p_target_publication_version: 1, p_expected_publication_version: 1,
    });
    expect(result).toMatchObject({ ok: true, publication: { publication_version: 2 } });
    const history = await listSitePublications(userId, siteId, 25);
    expect(history?.map((entry) => entry.publication_version)).toEqual([2, 1]);
    expect(history?.[0]).toMatchObject({ action: "rollback", based_on_publication_version: 1 });
    expect(historyQuery.select).toHaveBeenCalledWith(expect.not.stringMatching(/(?:^|,\s*)snapshot(?:,|$)/));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects rollback to invalid versions", async () => {
    const { rpc } = makeClient();
    await expect(rollbackSitePublication({
      userId, siteId, targetPublicationVersion: 0, expectedPublicationVersion: null,
    })).resolves.toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });
});
