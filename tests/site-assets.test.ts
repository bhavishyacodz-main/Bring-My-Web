import { describe, expect, it } from "vitest";
import {
  detectImageType,
  mediaObjectPath,
  SITE_MEDIA_BUCKET,
  SITE_MEDIA_MAX_BYTES,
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
