export const MAX_IMAGE_INPUT_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_OUTPUT_BYTES = 3 * 1024 * 1024;
export const MAX_IMAGE_SOURCE_DIMENSION = 12_000;
export const MAX_IMAGE_SOURCE_PIXELS = 40_000_000;

export type ImageOptimizationProfile = {
  maxLongEdge: number;
  targetMinBytes: number;
  targetMaxBytes: number;
};

export const IMAGE_OPTIMIZATION_PROFILES: Record<string, ImageOptimizationProfile> = {
  logo: { maxLongEdge: 512, targetMinBytes: 30 * 1024, targetMaxBytes: 80 * 1024 },
  profile: { maxLongEdge: 800, targetMinBytes: 50 * 1024, targetMaxBytes: 100 * 1024 },
  hero: { maxLongEdge: 1920, targetMinBytes: 250 * 1024, targetMaxBytes: 400 * 1024 },
  gallery: { maxLongEdge: 1280, targetMinBytes: 100 * 1024, targetMaxBytes: 200 * 1024 },
  product: { maxLongEdge: 1200, targetMinBytes: 100 * 1024, targetMaxBytes: 200 * 1024 },
  service: { maxLongEdge: 1200, targetMinBytes: 100 * 1024, targetMaxBytes: 200 * 1024 },
  background: { maxLongEdge: 1920, targetMinBytes: 200 * 1024, targetMaxBytes: 350 * 1024 },
  thumbnail: { maxLongEdge: 480, targetMinBytes: 20 * 1024, targetMaxBytes: 60 * 1024 },
  general: { maxLongEdge: 1600, targetMinBytes: 150 * 1024, targetMaxBytes: 300 * 1024 },
};

const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export function getImageOptimizationProfile(purpose?: string, path?: string): ImageOptimizationProfile {
  const hint = (String(purpose || "") + " " + String(path || "")).toLowerCase();
  const key = /logo|brand.?mark/.test(hint) ? "logo"
    : /avatar|profile|portrait/.test(hint) ? "profile"
    : /thumbnail|thumb/.test(hint) ? "thumbnail"
    : /background|backdrop/.test(hint) ? "background"
    : /hero|banner/.test(hint) ? "hero"
    : /gallery|carousel|vehicle|fleet/.test(hint) ? "gallery"
    : /product|course|item/.test(hint) ? "product"
    : /service/.test(hint) ? "service"
    : "general";
  return IMAGE_OPTIMIZATION_PROFILES[key];
}

export type OptimizedImageResult = {
  file: File;
  originalBytes: number;
  optimizedBytes: number;
  width: number;
  height: number;
  mimeType: string;
  savedPercent: number;
  unchanged: boolean;
};

type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close?: () => void;
  release?: () => void;
};

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      try {
        const bitmap = await createImageBitmap(file);
        return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
      } catch {
        // Fall through to the broadly supported HTMLImageElement decoder.
      }
    }
  }
  if (typeof document === "undefined" || typeof URL === "undefined") {
    throw new Error("This browser cannot safely decode the selected image.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = objectUrl;
    await image.decode();
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw new Error("The selected file is not a readable image.", { cause: error });
  }
}

function canvasBlob(canvas: HTMLCanvasElement | OffscreenCanvas, type: string, quality?: number): Promise<Blob | null> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function createCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  if (typeof document === "undefined") throw new Error("Image optimization is unavailable in this browser.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function outputName(name: string, mimeType: string): string {
  const base = name.replace(/\.[^.]*$/, "") || "image";
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1] || "webp";
  return base + "." + extension;
}

function unchanged(file: File, width: number, height: number): OptimizedImageResult {
  return {
    file, originalBytes: file.size, optimizedBytes: file.size, width, height,
    mimeType: file.type, savedPercent: 0, unchanged: true,
  };
}

export async function optimizeImageFile(
  file: File,
  profile: ImageOptimizationProfile = IMAGE_OPTIMIZATION_PROFILES.general,
  options: { alreadyCropped?: boolean } = {},
): Promise<OptimizedImageResult> {
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error("Choose an image between 1 byte and 20 MiB.");
  }
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Use a JPEG, PNG, WebP or AVIF image.");
  }
  if (!Number.isSafeInteger(profile.maxLongEdge) || profile.maxLongEdge < 128 || profile.maxLongEdge > 4096) {
    throw new Error("The image optimization profile is invalid.");
  }

  const decoded = await decodeImage(file);
  let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  try {
    const { width: sourceWidth, height: sourceHeight } = decoded;
    if (!Number.isSafeInteger(sourceWidth) || !Number.isSafeInteger(sourceHeight) ||
        sourceWidth < 1 || sourceHeight < 1 || sourceWidth > MAX_IMAGE_SOURCE_DIMENSION ||
        sourceHeight > MAX_IMAGE_SOURCE_DIMENSION || sourceWidth * sourceHeight > MAX_IMAGE_SOURCE_PIXELS) {
      throw new Error("This photo is too large to process safely. Choose a smaller or lower-resolution image.");
    }
    const sourceEdge = Math.max(sourceWidth, sourceHeight);
    if (sourceEdge <= profile.maxLongEdge && file.size <= MAX_IMAGE_OUTPUT_BYTES &&
        (file.size <= profile.targetMaxBytes || (options.alreadyCropped && file.type === "image/webp"))) {
      return unchanged(file, sourceWidth, sourceHeight);
    }

    let edge = Math.min(sourceEdge, profile.maxLongEdge);
    const minimumEdge = Math.min(edge, Math.max(640, Math.min(profile.maxLongEdge, 960)));
    let best: { blob: Blob; width: number; height: number } | null = null;
    const qualities = [0.96, 0.94, 0.92, 0.90, 0.88];

    for (let pass = 0; pass < 5; pass += 1) {
      const scale = Math.min(1, edge / sourceEdge);
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      canvas = createCanvas(width, height);
      const context = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
      if (!context) throw new Error("Image optimization is unavailable in this browser.");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(decoded.source, 0, 0, width, height);

      for (const quality of qualities) {
        const encoded = await canvasBlob(canvas, "image/webp", quality);
        if (encoded?.type === "image/webp" && encoded.size > 0) {
          if (!best || encoded.size < best.blob.size) best = { blob: encoded, width, height };
          if (encoded.size <= profile.targetMaxBytes) break;
        } else {
          break;
        }
      }
      if (best && best.blob.size <= profile.targetMaxBytes) break;
      canvas.width = 1;
      canvas.height = 1;
      canvas = null;
      if (edge <= minimumEdge) break;
      edge = Math.max(minimumEdge, Math.floor(edge * 0.86));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (!best || best.blob.size > MAX_IMAGE_OUTPUT_BYTES) {
      // Keep a small PNG lossless when WebP encoding is unavailable.
      if (file.size <= MAX_IMAGE_OUTPUT_BYTES && sourceEdge <= profile.maxLongEdge) {
        return unchanged(file, sourceWidth, sourceHeight);
      }
      throw new Error("This image cannot be optimized below the 3 MiB storage limit without excessive quality loss. Try a smaller image.");
    }

    if (best.blob.size > file.size * 1.02 && file.size <= MAX_IMAGE_OUTPUT_BYTES &&
        sourceEdge <= profile.maxLongEdge) return unchanged(file, sourceWidth, sourceHeight);

    const optimized = new File([best.blob], outputName(file.name, best.blob.type), {
      type: best.blob.type, lastModified: file.lastModified,
    });
    return {
      file: optimized, originalBytes: file.size, optimizedBytes: optimized.size,
      width: best.width, height: best.height, mimeType: best.blob.type,
      savedPercent: Math.max(0, Math.round((1 - optimized.size / file.size) * 100)), unchanged: false,
    };
  } finally {
    if (canvas) { canvas.width = 1; canvas.height = 1; }
    decoded.close?.();
    decoded.release?.();
  }
}
