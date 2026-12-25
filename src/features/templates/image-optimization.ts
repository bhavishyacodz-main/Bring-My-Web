export const MAX_IMAGE_INPUT_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_OUTPUT_BYTES = 3 * 1024 * 1024;
export const MAX_IMAGE_SOURCE_DIMENSION = 12_000;
export const MAX_IMAGE_SOURCE_PIXELS = 40_000_000;

export type ImageOptimizationProfile = {
  maxLongEdge: number;
  targetMaxBytes: number;
};

export const IMAGE_OPTIMIZATION_PROFILES: Record<string, ImageOptimizationProfile> = {
  logo: { maxLongEdge: 512, targetMaxBytes: 80 * 1024 },
  profile: { maxLongEdge: 800, targetMaxBytes: 100 * 1024 },
  hero: { maxLongEdge: 1920, targetMaxBytes: 400 * 1024 },
  gallery: { maxLongEdge: 1280, targetMaxBytes: 200 * 1024 },
  product: { maxLongEdge: 1200, targetMaxBytes: 200 * 1024 },
  service: { maxLongEdge: 1200, targetMaxBytes: 200 * 1024 },
  background: { maxLongEdge: 1920, targetMaxBytes: 350 * 1024 },
  thumbnail: { maxLongEdge: 480, targetMaxBytes: 60 * 1024 },
  general: { maxLongEdge: 1600, targetMaxBytes: 300 * 1024 },
};

const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

const FIELD_IMAGE_PROFILES: Readonly<Record<string, keyof typeof IMAGE_OPTIMIZATION_PROFILES>> = {
  logoAssetId: "logo", faviconAssetId: "logo", brandMarkAssetId: "logo",
  avatarAssetId: "profile", avatarOneAssetId: "profile", avatarTwoAssetId: "profile", avatarThreeAssetId: "profile",
  trainerAssetId: "profile", athleteAssetId: "profile", portraitAssetId: "profile",
  thumbnailAssetId: "thumbnail", backgroundAssetId: "background", backdropAssetId: "background",
  heroImageAssetId: "hero", bannerAssetId: "hero",
};

const PURPOSE_IMAGE_PROFILES: Readonly<Record<string, keyof typeof IMAGE_OPTIMIZATION_PROFILES>> = {
  header: "logo", logo: "logo", brand: "logo",
  hero: "hero", banner: "hero",
  gallery: "gallery", carousel: "gallery", vehicle: "gallery", fleet: "gallery",
  products: "product", product: "product", courses: "product", course: "product",
  services: "service", service: "service",
  background: "background", backdrop: "background",
  profile: "profile", avatar: "profile", thumbnail: "thumbnail",
};

export function getImageOptimizationProfile(purpose?: string, path?: string): ImageOptimizationProfile {
  const fieldId = String(path || "").split(".").filter(Boolean).slice(-1)[0] || "";
  const fieldProfile = FIELD_IMAGE_PROFILES[fieldId];
  if (fieldProfile) return IMAGE_OPTIMIZATION_PROFILES[fieldProfile];

  const purposeProfile = PURPOSE_IMAGE_PROFILES[String(purpose || "").toLowerCase()];
  if (purposeProfile) return IMAGE_OPTIMIZATION_PROFILES[purposeProfile];

  const hint = String(path || "").toLowerCase();
  const fallbackKey = /logo|brand.?mark/.test(hint) ? "logo"
    : /avatar|profile|portrait|trainer|athlete/.test(hint) ? "profile"
    : /thumbnail|thumb/.test(hint) ? "thumbnail"
    : /background|backdrop/.test(hint) ? "background"
    : /hero|banner/.test(hint) ? "hero"
    : /gallery|carousel|vehicle|fleet/.test(hint) ? "gallery"
    : /service/.test(hint) ? "service"
    : /product|course|item/.test(hint) ? "product"
    : "general";
  return IMAGE_OPTIMIZATION_PROFILES[fallbackKey];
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

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Image processing was cancelled.", "AbortError");
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  throwIfAborted(signal);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortHandler: (() => void) | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Image processing took too long. Choose a smaller photo and try again.")), timeoutMs);
        if (signal) {
          abortHandler = () => reject(new DOMException("Image processing was cancelled.", "AbortError"));
          signal.addEventListener("abort", abortHandler, { once: true });
        }
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && abortHandler) signal.removeEventListener("abort", abortHandler);
  }
}

function hasValidImageSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mimeType === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (mimeType === "image/avif") return bytes.length >= 16 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" && (String.fromCharCode(...bytes.slice(8, 12)) === "avif" || String.fromCharCode(...bytes.slice(8, 12)) === "avis" || String.fromCharCode(...bytes.slice(8, 12)) === "mif1");
  return false;
}

async function decodeImage(file: File, signal?: AbortSignal, timeoutMs = 15_000): Promise<DecodedImage> {
  throwIfAborted(signal);
  if (typeof createImageBitmap === "function") {
    try {
      const pending = createImageBitmap(file, { imageOrientation: "from-image" });
      let bitmap: ImageBitmap;
      try { bitmap = await withTimeout(pending, timeoutMs, signal); }
      catch (error) { void pending.then(value => value.close(), () => undefined); throw error; }
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && /took too long/.test(error.message))) throw error;
      try {
        const pending = createImageBitmap(file);
        let bitmap: ImageBitmap;
        try { bitmap = await withTimeout(pending, timeoutMs, signal); }
        catch (error) { void pending.then(value => value.close(), () => undefined); throw error; }
        return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
      } catch (error) {
        if (signal?.aborted || (error instanceof Error && /took too long/.test(error.message))) throw error;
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
    await withTimeout(image.decode(), timeoutMs, signal);
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    if (signal?.aborted || (error instanceof Error && (error.name === "AbortError" || /took too long/.test(error.message)))) throw error;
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
  options: { alreadyCropped?: boolean; signal?: AbortSignal; timeBudgetMs?: number } = {},
): Promise<OptimizedImageResult> {
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error("Choose an image between 1 byte and 20 MiB.");
  }
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Use a JPEG, PNG, WebP or AVIF image.");
  }
  const signature = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (!hasValidImageSignature(signature, file.type)) throw new Error("The file contents do not match the selected image format.");
  throwIfAborted(options.signal);
  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const timeBudgetMs = Number.isFinite(options.timeBudgetMs) ? Math.max(1000, Math.min(30_000, Number(options.timeBudgetMs))) : 15_000;
  const elapsedMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
  const checkBudget = () => {
    throwIfAborted(options.signal);
    if (elapsedMs() > timeBudgetMs) throw new Error("Image processing reached its time limit. Choose a smaller photo and try again.");
  };
  if (!Number.isSafeInteger(profile.maxLongEdge) || profile.maxLongEdge < 128 || profile.maxLongEdge > 4096) {
    throw new Error("The image optimization profile is invalid.");
  }

  const decoded = await decodeImage(file, options.signal, Math.min(timeBudgetMs, 15_000));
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
      checkBudget();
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
        checkBudget();
        const encoded = await withTimeout(canvasBlob(canvas, "image/webp", quality), Math.max(1, timeBudgetMs - elapsedMs()), options.signal);
        if (encoded?.type === "image/webp" && encoded.size > 0) {
          if (!best || encoded.size < best.blob.size) best = { blob: encoded, width, height };
          if (encoded.size <= profile.targetMaxBytes) break;
        } else {
          break;
        }
      }
      if (!best) {
        const fallbackTypes = file.type === "image/jpeg" ? ["image/jpeg", "image/png"] : ["image/png"];
        for (const fallbackType of fallbackTypes) {
          checkBudget();
          const fallbackBlob = await withTimeout(
            canvasBlob(canvas, fallbackType, fallbackType === "image/jpeg" ? 0.88 : undefined),
            Math.max(1, timeBudgetMs - elapsedMs()),
            options.signal,
          );
          if (fallbackBlob?.type === fallbackType && fallbackBlob.size > 0) {
            best = { blob: fallbackBlob, width, height };
            break;
          }
        }
      }
      if (best && best.blob.size <= profile.targetMaxBytes) break;
      canvas.width = 1;
      canvas.height = 1;
      canvas = null;
      if (edge <= minimumEdge) break;
      edge = Math.max(minimumEdge, Math.floor(edge * 0.86));
      await new Promise((resolve) => setTimeout(resolve, 0));
      checkBudget();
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
