import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getImageOptimizationProfile,
  IMAGE_OPTIMIZATION_PROFILES,
  MAX_IMAGE_INPUT_BYTES,
  MAX_IMAGE_OUTPUT_BYTES,
  optimizeImageFile,
} from "@/features/templates/image-optimization";

afterEach(() => vi.unstubAllGlobals());

describe("universal image optimization profiles", () => {
  it("provides purpose-specific resolution and target size profiles", () => {
    expect(IMAGE_OPTIMIZATION_PROFILES.logo).toEqual({ maxLongEdge: 512, targetMaxBytes: 80 * 1024 });
    expect(IMAGE_OPTIMIZATION_PROFILES.profile.maxLongEdge).toBe(800);
    expect(IMAGE_OPTIMIZATION_PROFILES.hero.maxLongEdge).toBe(1920);
    expect(IMAGE_OPTIMIZATION_PROFILES.gallery.maxLongEdge).toBe(1280);
    expect(IMAGE_OPTIMIZATION_PROFILES.product.maxLongEdge).toBe(1200);
    expect(IMAGE_OPTIMIZATION_PROFILES.service.maxLongEdge).toBe(1200);
    expect(IMAGE_OPTIMIZATION_PROFILES.background.maxLongEdge).toBe(1920);
    expect(IMAGE_OPTIMIZATION_PROFILES.thumbnail.maxLongEdge).toBe(480);
    expect(IMAGE_OPTIMIZATION_PROFILES.general.maxLongEdge).toBe(1600);
  });

  it("maps common template image fields to the intended profile", () => {
    expect(getImageOptimizationProfile("header", "logoAssetId")).toBe(IMAGE_OPTIMIZATION_PROFILES.logo);
    expect(getImageOptimizationProfile("profile", "avatarAssetId")).toBe(IMAGE_OPTIMIZATION_PROFILES.profile);
    expect(getImageOptimizationProfile("hero", "imageAssetId")).toBe(IMAGE_OPTIMIZATION_PROFILES.hero);
    expect(getImageOptimizationProfile("gallery", "items")).toBe(IMAGE_OPTIMIZATION_PROFILES.gallery);
    expect(getImageOptimizationProfile("products", "items")).toBe(IMAGE_OPTIMIZATION_PROFILES.product);
    expect(getImageOptimizationProfile("services", "items")).toBe(IMAGE_OPTIMIZATION_PROFILES.service);
    expect(getImageOptimizationProfile("page", "backgroundAssetId")).toBe(IMAGE_OPTIMIZATION_PROFILES.background);
    expect(getImageOptimizationProfile("image", "thumbnailAssetId")).toBe(IMAGE_OPTIMIZATION_PROFILES.thumbnail);
    expect(getImageOptimizationProfile("unknown", "assetId")).toBe(IMAGE_OPTIMIZATION_PROFILES.general);
  });

  it("defines a 20 MiB original input ceiling and a strict 3 MiB output ceiling", () => {
    expect(MAX_IMAGE_INPUT_BYTES).toBe(20 * 1024 * 1024);
    expect(MAX_IMAGE_OUTPUT_BYTES).toBe(3 * 1024 * 1024);
  });

  it("keeps a small already-optimized WebP unchanged without another lossy encode", async () => {
    const file = new File([new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), new Uint8Array(60 * 1024)], "already-optimized.webp", { type: "image/webp" });
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 600, close })));
    const result = await optimizeImageFile(file, IMAGE_OPTIMIZATION_PROFILES.general);
    expect(result.file).toBe(file);
    expect(result.unchanged).toBe(true);
    expect(result.optimizedBytes).toBe(file.size);
    expect(close).toHaveBeenCalledOnce();
  });

  it("compresses a large decoded source to WebP and releases the bitmap and canvas", async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff]), new Uint8Array(2 * 1024 * 1024)], "camera-photo.jpg", { type: "image/jpeg" });
    const close = vi.fn();
    const bitmap = { width: 4000, height: 3000, close };
    class FakeOffscreenCanvas {
      width: number;
      height: number;
      constructor(width: number, height: number) { this.width = width; this.height = height; }
      getContext() { return { imageSmoothingEnabled: false, imageSmoothingQuality: "low", drawImage: vi.fn() }; }
      async convertToBlob() { return new Blob([new Uint8Array(180 * 1024)], { type: "image/webp" }); }
    }
    vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    const result = await optimizeImageFile(file, IMAGE_OPTIMIZATION_PROFILES.hero);
    expect(result.file.type).toBe("image/webp");
    expect(result.file.size).toBe(180 * 1024);
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1440);
    expect(result.savedPercent).toBeGreaterThan(80);
    expect(result.unchanged).toBe(false);
    expect(close).toHaveBeenCalledOnce();
  });

  it("falls back to JPEG when WebP encoding is unavailable for a JPEG source", async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff]), new Uint8Array(2 * 1024 * 1024)], "camera-photo.jpg", { type: "image/jpeg" });
    class FallbackCanvas {
      width: number;
      height: number;
      constructor(width: number, height: number) { this.width = width; this.height = height; }
      getContext() { return { imageSmoothingEnabled: false, imageSmoothingQuality: "low", drawImage: vi.fn() }; }
      async convertToBlob(options: { type?: string }) {
        return new Blob([new Uint8Array(180 * 1024)], { type: options.type === "image/jpeg" ? "image/jpeg" : "image/png" });
      }
    }
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })));
    vi.stubGlobal("OffscreenCanvas", FallbackCanvas);
    const result = await optimizeImageFile(file, IMAGE_OPTIMIZATION_PROFILES.hero);
    expect(result.file.type).toBe("image/jpeg");
    expect(result.file.size).toBe(180 * 1024);
  });

  it("rejects a mismatched file signature before attempting to decode", async () => {
    const decoder = vi.fn();
    vi.stubGlobal("createImageBitmap", decoder);
    const disguised = new File(["not a jpeg"], "photo.jpg", { type: "image/jpeg" });
    await expect(optimizeImageFile(disguised)).rejects.toThrow("file contents do not match");
    expect(decoder).not.toHaveBeenCalled();
  });

  it("honours an already-aborted processing signal before decoding", async () => {
    const decoder = vi.fn();
    vi.stubGlobal("createImageBitmap", decoder);
    const controller = new AbortController();
    controller.abort();
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "photo.jpg", { type: "image/jpeg" });
    await expect(optimizeImageFile(file, IMAGE_OPTIMIZATION_PROFILES.general, { signal: controller.signal }))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(decoder).not.toHaveBeenCalled();
  });

  it("rejects unsupported MIME types and oversized original inputs before decoding", async () => {
    const decoder = vi.fn();
    vi.stubGlobal("createImageBitmap", decoder);
    const unsupported = new File(["x"], "vector.svg", { type: "image/svg+xml" });
    await expect(optimizeImageFile(unsupported)).rejects.toThrow("Use a JPEG, PNG, WebP or AVIF image.");
    const oversized = new File([new Uint8Array(MAX_IMAGE_INPUT_BYTES + 1)], "too-large.jpg", { type: "image/jpeg" });
    await expect(optimizeImageFile(oversized)).rejects.toThrow("20 MiB");
    expect(decoder).not.toHaveBeenCalled();
  });
});
