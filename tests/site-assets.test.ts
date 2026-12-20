import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
vi.mock("server-only", () => ({}));
import {
  detectImageType,
  mediaObjectPath,
  SITE_MEDIA_BUCKET,
  SITE_MEDIA_MAX_BYTES,
  createSiteAsset,
  deleteSiteAsset,
} from "@/server/media/site-assets";

describe("site-scoped media primitives", () => {
  it("detects supported formats from file signatures, not extensions", () => {
    expect(detectImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]))).toBe("image/jpeg");
    expect(detectImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectImageType(Uint8Array.from([..."RIFF"].map((x) => x.charCodeAt(0)).concat([0, 0, 0, 0], [..."WEBP"].map((x) => x.charCodeAt(0))))).toBe("image/webp");
    expect(detectImageType(Uint8Array.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]))).toBe("image/avif");
  });

  it("rejects unsupported and truncated file signatures", () => {
    expect(detectImageType(new Uint8Array())).toBeNull();
    expect(detectImageType(new TextEncoder().encode("<svg></svg>"))).toBeNull();
    expect(detectImageType(new TextEncoder().encode("not really a jpeg"))).toBeNull();
  });

  it("uses opaque site/asset-scoped object paths and canonical extensions", () => {
    const siteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    expect(mediaObjectPath(siteId, assetId, "image/jpeg")).toBe(siteId + "/" + assetId + "/image.jpg");
    expect(mediaObjectPath(siteId, assetId, "image/webp")).toBe(siteId + "/" + assetId + "/image.webp");
    expect(SITE_MEDIA_BUCKET).toBe("site-media");
    expect(SITE_MEDIA_MAX_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe("site media upload cleanup", () => {
  it("removes a possibly uploaded object before deleting metadata after an upload error", async () => {
    const calls: string[] = [];
    const query = {
      insert: vi.fn(async () => ({ error: null })),
      delete: vi.fn(() => query),
      eq: vi.fn(() => query),
      then: undefined as unknown,
    };
    const supabase = {
      from: vi.fn(() => query),
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn(async () => { calls.push("upload"); return { error: { message: "network failure" } }; }),
          remove: vi.fn(async () => { calls.push("remove"); return { error: null }; }),
          createSignedUrl: vi.fn(),
        })),
      },
    } as unknown as SupabaseClient;
    // Supabase query builders are thenables; model the final delete result.
    Object.defineProperty(query, "then", {
      value: (resolve: (value: { error: null }) => unknown) => resolve({ error: null }),
    });
    await expect(createSiteAsset({
      supabase,
      siteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      declaredType: "image/png",
      altText: "Sample image",
    })).rejects.toThrow("upload-failed");
    expect(calls).toEqual(["upload", "remove"]);
  });

  it("retains metadata when object cleanup fails so authorization is not orphaned", async () => {
    const calls: string[] = [];
    const query = {
      insert: vi.fn(async () => ({ error: null })),
      delete: vi.fn(() => query),
      eq: vi.fn(() => query),
      then: undefined as unknown,
    };
    const supabase = {
      from: vi.fn(() => query),
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn(async () => ({ error: { message: "ambiguous upload failure" } })),
          remove: vi.fn(async () => { calls.push("remove"); return { error: { message: "cleanup unavailable" } }; }),
          createSignedUrl: vi.fn(),
        })),
      },
    } as unknown as SupabaseClient;
    await expect(createSiteAsset({
      supabase,
      siteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      declaredType: "image/png",
      altText: "",
    })).rejects.toThrow("upload-failed-cleanup-pending");
    expect(calls).toEqual(["remove"]);
    expect(query.delete).not.toHaveBeenCalled();
  });
});


describe("site media deletion ordering", () => {
  function deletionClient(storageError: { message: string } | null) {
    const calls: string[] = [];
    const selectQuery = {
      select: vi.fn(() => selectQuery),
      eq: vi.fn(() => selectQuery),
      maybeSingle: vi.fn(async () => ({ data: { id: "asset-id", object_path: "site-id/asset-id/image.png" }, error: null })),
    };
    const deleteQuery = {
      delete: vi.fn(() => deleteQuery),
      eq: vi.fn(() => deleteQuery),
      then: (resolve: (value: { error: null }) => unknown) => resolve({ error: null }),
    };
    const supabase = {
      from: vi.fn(() => {
        calls.push("metadata-query");
        return selectQuery;
      }),
      storage: {
        from: vi.fn(() => ({
          remove: vi.fn(async () => {
            calls.push("storage-remove");
            return { data: null, error: storageError };
          }),
        })),
      },
    } as unknown as SupabaseClient;
    const originalFrom = supabase.from.bind(supabase);
    supabase.from = vi.fn((table: string) => {
      calls.push(table === "site_assets" ? "site-assets" : table);
      if (calls.filter((call) => call === "site-assets").length === 1) return selectQuery as never;
      return deleteQuery as never;
    }) as typeof supabase.from;
    void originalFrom;
    return { supabase, calls, deleteQuery };
  }

  it("retains metadata and reports failure when Storage removal fails", async () => {
    const fixture = deletionClient({ message: "storage unavailable" });
    await expect(deleteSiteAsset(
      fixture.supabase, "site-id", "owner-id", "asset-id",
    )).rejects.toThrow("storage-delete-failed");
    expect(fixture.calls).toEqual(["site-assets", "storage-remove"]);
    expect(fixture.deleteQuery.delete).not.toHaveBeenCalled();
  });

  it("deletes metadata only after Storage confirms object removal", async () => {
    const fixture = deletionClient(null);
    await expect(deleteSiteAsset(
      fixture.supabase, "site-id", "owner-id", "asset-id",
    )).resolves.toBe(true);
    expect(fixture.calls).toEqual(["site-assets", "storage-remove", "site-assets"]);
    expect(fixture.deleteQuery.delete).toHaveBeenCalledOnce();
  });
});
