import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));

import { saveSiteDraft } from "@/server/sites/save-site-draft";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { cloneTemplateDefaultDocument } from "@/features/templates/validate-template-document";

const template = getTemplatePackage("bio-studio")!;
const siteId = "10000000-0000-4000-8000-000000000001";
const updatedAt = "2026-12-20T00:00:00.000Z";

function configureClient(
  site: Record<string, unknown>,
  rpcData: unknown = [{
    id: siteId,
    revision: 4,
    updated_at: updatedAt,
  }],
  latestSite: Record<string, unknown> = site,
) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  };
  query.maybeSingle.mockResolvedValueOnce({ data: site, error: null });
  query.maybeSingle.mockResolvedValue({ data: latestSite, error: null });
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  const assetQuery = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    then: vi.fn((resolve: (value: { data: Array<{ id: string }>; error: null }) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve)),
  };
  assetQuery.select.mockReturnValue(assetQuery);
  assetQuery.eq.mockReturnValue(assetQuery);
  assetQuery.in.mockReturnValue(assetQuery);
  const rpc = vi.fn().mockResolvedValue({ data: rpcData, error: null });
  createClientMock.mockResolvedValue({
    from: vi.fn((table: string) => table === "sites" ? query : assetQuery),
    rpc,
  });
  return { query, assetQuery, rpc };
}

function siteRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: siteId,
    template_id: template.manifest.id,
    template_version: template.manifest.version,
    content_schema_version: template.manifest.documentSchemaVersion,
    revision: 3,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("saveSiteDraft version and revision contract", () => {
  it("rejects malformed site IDs before creating a database client", async () => {
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId: "not-a-uuid",
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("upgrades a supported legacy launch site on its first successful save", async () => {
    const { rpc } = configureClient(siteRecord({ template_version: "1.0.0", content_schema_version: 1 }));
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });

    expect(rpc).toHaveBeenCalledWith("save_site_draft", expect.objectContaining({
      p_site_id: siteId,
      p_expected_revision: 3,
      p_content_schema_version: 2,
    }));
    expect(result).toEqual({ ok: true, siteId, revision: 4, updatedAt });
  });

  it("rejects unsupported legacy template versions before RPC", async () => {
    const { rpc } = configureClient(siteRecord({ template_version: "0.9.0", content_schema_version: 1 }));
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });

    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("saves only against the exact package schema version and confirms the next revision", async () => {
    const { rpc } = configureClient(siteRecord());
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });

    expect(rpc).toHaveBeenCalledWith("save_site_draft", expect.objectContaining({
      p_site_id: siteId,
      p_expected_revision: 3,
      p_content_schema_version: template.manifest.documentSchemaVersion,
    }));
    expect(result).toEqual({
      ok: true,
      siteId,
      revision: 4,
      updatedAt,
    });
  });


  it("confirms a save whose database response was lost when the exact next revision is present", async () => {
    const document = cloneTemplateDefaultDocument(template);
    const { rpc } = configureClient(
      siteRecord(),
      null,
      siteRecord({ revision: 4, draft_content: document, updated_at: updatedAt }),
    );
    rpc.mockResolvedValueOnce({ data: null, error: { code: "ECONNRESET" } });

    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document,
    });

    expect(result).toEqual({ ok: true, siteId, revision: 4, updatedAt });
  });

  it("treats a retry with the previous revision as successful only when its exact document was saved", async () => {
    const document = cloneTemplateDefaultDocument(template);
    const { rpc } = configureClient(siteRecord({
      revision: 4,
      draft_content: document,
      updated_at: updatedAt,
    }));
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document,
    });

    expect(result).toEqual({ ok: true, siteId, revision: 4, updatedAt });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not call the RPC when the caller's revision is stale", async () => {
    const { rpc } = configureClient(siteRecord({ revision: 5 }));
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });

    expect(result).toMatchObject({ ok: false, reason: "conflict", currentRevision: 5 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps a published-schema validation failure to a safe invalid-draft result", async () => {
    const { rpc } = configureClient(siteRecord());
    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023" } });
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(result).toHaveProperty("message", expect.stringContaining("published template"));
  });

  it("maps the database deletion-pending write barrier to a retryable conflict", async () => {
    const { rpc } = configureClient(siteRecord());
    rpc.mockResolvedValueOnce({ data: null, error: { code: "55000" } });
    const result = await saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    });
    expect(result).toMatchObject({ ok: false, reason: "conflict" });
    expect(result).toHaveProperty("message", expect.stringContaining("pending deletion request"));
  });

  it("rejects a persistence response that skips revisions or identifies another site", async () => {
    configureClient(siteRecord(), [{
      id: "20000000-0000-4000-8000-000000000002",
      revision: 5,
      updated_at: updatedAt,
    }]);

    await expect(saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    })).rejects.toThrow("The saved draft revision could not be confirmed.");
  });

  it("rejects an unsafe revision returned by the persistence layer", async () => {
    configureClient(siteRecord(), [{
      id: siteId,
      revision: Number.MAX_SAFE_INTEGER + 1,
      updated_at: updatedAt,
    }]);

    await expect(saveSiteDraft({
      userId: "synthetic-user",
      siteId,
      expectedRevision: 3,
      document: cloneTemplateDefaultDocument(template),
    })).rejects.toThrow("The saved draft revision could not be confirmed.");
  });
});


describe("site-scoped media references", () => {
  it("collects unique non-empty asset IDs from nested document fields", () => {
    expect(collectSiteAssetIds({ logoAssetId: "asset-a", sections: [{ props: { items: [{ assetId: "asset-b" }, { assetId: "asset-a" }, { assetId: "" }] } }] })).toEqual(["asset-a", "asset-b"]);
  });

  it("rejects a draft that references an asset not owned by the current site", async () => {
    const document = cloneTemplateDefaultDocument(template);
    const imageSection = document.sections.find((section) => Array.isArray(section.props.items));
    expect(imageSection).toBeDefined();
    const items = imageSection!.props.items as Array<Record<string, unknown>>;
    items[0].assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const { assetQuery, rpc } = configureClient(siteRecord());
    const result = await saveSiteDraft({ userId: "synthetic-user", siteId, expectedRevision: 3, document });
    expect(assetQuery.eq).toHaveBeenCalledWith("site_id", siteId);
    expect(assetQuery.in).toHaveBeenCalledWith("id", ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"]);
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects malformed asset identifiers before querying the database", async () => {
    const document = cloneTemplateDefaultDocument(template);
    const imageSection = document.sections.find((section) => Array.isArray(section.props.items));
    const items = imageSection!.props.items as Array<Record<string, unknown>>;
    items[0].assetId = "not-a-uuid";
    const { assetQuery, rpc } = configureClient(siteRecord());
    const result = await saveSiteDraft({ userId: "synthetic-user", siteId, expectedRevision: 3, document });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(assetQuery.in).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

});
