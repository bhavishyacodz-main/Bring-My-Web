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

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const prepared = [{ deletion_token: "token-1", bucket_id: "site-media", object_path: "site-id/asset-id/image.png" }];

describe("site-scoped media primitives", () => {
  it("detects supported formats from file signatures, not extensions", () => {
    expect(detectImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]))).toBe("image/jpeg");
    expect(detectImageType(png)).toBe("image/png");
    const webpSignature = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(detectImageType(webpSignature)).toBe("image/webp");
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
  function uploadClients(storageError: { message: string } | null) {
    const calls: string[] = [];
    const query = { insert: vi.fn(async () => ({ error: null })) };
    const supabase = {
      from: vi.fn(() => query),
      rpc: vi.fn(async (name: string) => {
        calls.push(name);
        return name === "prepare_site_asset_deletion"
          ? { data: prepared, error: null }
          : { data: true, error: null };
      }),
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn(async () => { calls.push("upload"); return { error: { message: "network failure" } }; }),
          createSignedUrl: vi.fn(),
        })),
      },
    } as unknown as SupabaseClient;
    const storageAdmin = {
      storage: {
        from: vi.fn(() => ({
          remove: vi.fn(async () => { calls.push("storage-remove"); return { data: null, error: storageError }; }),
        })),
      },
    } as unknown as SupabaseClient;
    return { supabase, storageAdmin, calls };
  }

  it("prepares deletion, removes the ambiguous object through Storage, then finalizes metadata", async () => {
    const fixture = uploadClients(null);
    await expect(createSiteAsset({
      supabase: fixture.supabase,
      storageAdmin: fixture.storageAdmin,
      siteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      bytes: png,
      declaredType: "image/png",
      altText: "Sample image",
    })).rejects.toThrow("upload-failed");
    expect(fixture.calls).toEqual([
      "upload",
      "prepare_site_asset_deletion",
      "storage-remove",
      "finalize_site_asset_deletion",
    ]);
  });

  it("retains metadata and a deletion token when Storage cleanup fails", async () => {
    const fixture = uploadClients({ message: "cleanup unavailable" });
    let thrown: (Error & { assetId?: string }) | undefined;
    try {
      await createSiteAsset({
        supabase: fixture.supabase,
        storageAdmin: fixture.storageAdmin,
        siteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        bytes: png,
        declaredType: "image/png",
        altText: "",
      });
    } catch (error) {
      thrown = error as Error & { assetId?: string };
    }
    expect(thrown?.message).toBe("upload-failed-cleanup-pending");
    expect(thrown?.assetId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(fixture.calls).toEqual(["upload", "prepare_site_asset_deletion", "storage-remove"]);
  });
});

describe("site media deletion lifecycle", () => {
  function deletionClients(options: {
    prepareError?: { code: string; message: string } | null;
    storageError?: { message: string } | null;
    finalizeError?: { message: string } | null;
  } = {}) {
    const calls: string[] = [];
    const supabase = {
      rpc: vi.fn(async (name: string) => {
        calls.push(name);
        if (name === "prepare_site_asset_deletion") {
          return options.prepareError
            ? { data: null, error: options.prepareError }
            : { data: prepared, error: null };
        }
        return options.finalizeError
          ? { data: null, error: options.finalizeError }
          : { data: true, error: null };
      }),
    } as unknown as SupabaseClient;
    const storageAdmin = {
      storage: {
        from: vi.fn(() => ({
          remove: vi.fn(async () => {
            calls.push("storage-remove");
            return { data: null, error: options.storageError ?? null };
          }),
        })),
      },
    } as unknown as SupabaseClient;
    return { supabase, storageAdmin, calls };
  }

  it("refuses a saved-draft reference before contacting Storage", async () => {
    const fixture = deletionClients({ prepareError: { code: "23514", message: "referenced" } });
    await expect(deleteSiteAsset(fixture.supabase, fixture.storageAdmin, "site-id", "asset-id"))
      .rejects.toThrow("asset-referenced");
    expect(fixture.calls).toEqual(["prepare_site_asset_deletion"]);
  });

  it("retains metadata and the deletion token if Storage removal fails", async () => {
    const fixture = deletionClients({ storageError: { message: "storage unavailable" } });
    await expect(deleteSiteAsset(fixture.supabase, fixture.storageAdmin, "site-id", "asset-id"))
      .rejects.toThrow("storage-delete-failed");
    expect(fixture.calls).toEqual(["prepare_site_asset_deletion", "storage-remove"]);
  });

  it("finalizes metadata only after Storage confirms object removal", async () => {
    const fixture = deletionClients();
    await expect(deleteSiteAsset(fixture.supabase, fixture.storageAdmin, "site-id", "asset-id"))
      .resolves.toBe(true);
    expect(fixture.calls).toEqual([
      "prepare_site_asset_deletion",
      "storage-remove",
      "finalize_site_asset_deletion",
    ]);
  });
});
