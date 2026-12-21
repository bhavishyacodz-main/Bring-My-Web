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
    const webpSignature = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(detectImageType(webpSignature)).toBe("image/webp");
    const avifFtyp = (majorBrand: string, compatibleBrands: string[]) => {
      const brands = [majorBrand, ...compatibleBrands].map((brand) => new TextEncoder().encode(brand));
      const boxSize = 16 + compatibleBrands.length * 4;
      const bytes = new Uint8Array(boxSize);
      new DataView(bytes.buffer).setUint32(0, boxSize);
      bytes.set(new TextEncoder().encode("ftyp"), 4);
      bytes.set(brands[0], 8);
      for (let index = 0; index < compatibleBrands.length; index += 1) {
        bytes.set(brands[index + 1], 16 + index * 4);
      }
      return bytes;
    };
    expect(detectImageType(avifFtyp("avif", []))).toBe("image/avif");
    expect(detectImageType(avifFtyp("mif1", ["avif"]))).toBe("image/avif");
    expect(detectImageType(avifFtyp("msf1", ["avis"]))).toBe("image/avif");
    expect(detectImageType(avifFtyp("mif1", ["heic"]))).toBeNull();
    expect(detectImageType(Uint8Array.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]))).toBeNull();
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
    expect(SITE_MEDIA_MAX_BYTES).toBe(3 * 1024 * 1024);
  });
});

describe("site media upload cleanup", () => {
  it("surfaces the database deletion-pending barrier before attempting Storage upload", async () => {
    const rpc = vi.fn(async () => ({ error: { code: "55000", message: "deletion pending" } }));
    const storageFrom = vi.fn();
    const supabase = {
      rpc,
      storage: { from: storageFrom },
    } as unknown as SupabaseClient;
    await expect(createSiteAsset({
      supabase,
      siteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      declaredType: "image/png",
      altText: "",
    })).rejects.toThrow("site-deletion-pending");
    expect(storageFrom).not.toHaveBeenCalled();
  });

  it("removes a possibly uploaded object before deleting metadata after an upload error", async () => {
    const calls: string[] = [];
    const supabase = {
      rpc: vi.fn(async (name: string) => name === "prepare_site_asset_deletion"
        ? { data: [{ deletion_token: "delete-token" }], error: null }
        : { data: true, error: null }),
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn(async () => { calls.push("upload"); return { error: { message: "network failure" } }; }),
          remove: vi.fn(async () => { calls.push("remove"); return { error: null }; }),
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
      altText: "Sample image",
    })).rejects.toThrow("upload-failed");
    expect(calls).toEqual(["upload", "remove"]);
  });

  it("retains metadata when object cleanup fails so authorization is not orphaned", async () => {
    const calls: string[] = [];
    const supabase = {
      rpc: vi.fn(async (name: string) => name === "prepare_site_asset_deletion"
        ? { data: [{ deletion_token: "delete-token" }], error: null }
        : { data: true, error: null }),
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
  });
});


describe("site media deletion ordering", () => {
  function deletionClient(storageError: { message: string; statusCode?: string } | null, rpcError: { code: string; message: string } | null = null) {
    const calls: string[] = [];
    const supabase = {
      rpc: vi.fn(async (name: string) => {
        calls.push(name);
        return name === "prepare_site_asset_deletion"
          ? { data: [{ deletion_token: "delete-token", bucket_id: "site-media", object_path: "site-id/asset-id/image.png" }], error: null }
          : { data: true, error: rpcError };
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
    return { supabase, calls };
  }

  it("retains metadata and reports failure when Storage removal fails", async () => {
    const fixture = deletionClient({ message: "storage unavailable" });
    await expect(deleteSiteAsset(
      fixture.supabase, "site-id", "asset-id",
    )).rejects.toThrow("storage-delete-failed");
    expect(fixture.calls).toEqual(["prepare_site_asset_deletion", "storage-remove"]);
  });

  it("deletes metadata only after Storage confirms object removal", async () => {
    const fixture = deletionClient(null);
    await expect(deleteSiteAsset(
      fixture.supabase, "site-id", "asset-id",
    )).resolves.toBe(true);
    expect(fixture.calls).toEqual(["prepare_site_asset_deletion", "storage-remove", "finalize_site_asset_deletion"]);
  });

  it("maps a Storage policy denial to a retained-media conflict", async () => {
    const fixture = deletionClient({ message: "row-level security policy", statusCode: "403" });
    await expect(deleteSiteAsset(
      fixture.supabase, "site-id", "asset-id",
    )).rejects.toThrow("asset-in-use");
    expect(fixture.calls).toEqual(["prepare_site_asset_deletion", "storage-remove"]);
  });

  it("keeps metadata and reports a conflict if finalization detects a retained reference", async () => {
    const fixture = deletionClient(null, { code: "23514", message: "media is retained" });
    await expect(deleteSiteAsset(
      fixture.supabase, "site-id", "asset-id",
    )).rejects.toThrow("asset-in-use");
    expect(fixture.calls).toEqual(["prepare_site_asset_deletion", "storage-remove", "finalize_site_asset_deletion"]);
  });
});
