const SAMPLE_EDGE = 96;
const MAX_DECODE_MS = 10_000;

export function classifyImageTransparency(rgba, width, height) {
  if (!rgba || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || rgba.length !== width * height * 4) return "unknown";
  let transparent = 0;
  let edgeTransparent = 0;
  let edgeSamples = 0;
  let semiTransparent = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = rgba[(y * width + x) * 4 + 3];
      const isEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      if (alpha <= 16) {
        transparent += 1;
        if (isEdge) edgeTransparent += 1;
      } else if (alpha < 240) {
        semiTransparent += 1;
      }
      if (isEdge) edgeSamples += 1;
    }
  }
  const total = width * height;
  const transparentRatio = transparent / total;
  const edgeRatio = edgeSamples ? edgeTransparent / edgeSamples : 0;
  if (transparentRatio >= 0.08 && edgeRatio >= 0.12) return "transparent";
  if (transparentRatio <= 0.01 && edgeRatio <= 0.02 && semiTransparent / total <= 0.02) return "opaque";
  return "unknown";
}

function withTimeout(promise) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Image analysis timed out.")), MAX_DECODE_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function loadImageSource(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const pending = createImageBitmap(file, { imageOrientation: "from-image" });
      try { return await withTimeout(pending); }
      catch (error) { void pending.then(bitmap => bitmap.close?.(), () => undefined); throw error; }
    } catch {
      // Fall back to the browser image decoder below.
    }
  }
  if (typeof Image === "undefined" || typeof URL === "undefined") return null;
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  try {
    await withTimeout(new Promise((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Image could not be decoded."));
      image.src = objectUrl;
    }));
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(objectUrl) };
  } catch {
    URL.revokeObjectURL(objectUrl);
    return null;
  }
}

export async function detectImageTransparency(file) {
  if (!file || !["image/png", "image/webp", "image/avif"].includes(file.type)) return "opaque";
  const decoded = await loadImageSource(file);
  if (!decoded) return "unknown";
  try {
    const width = decoded.width;
    const height = decoded.height;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
        width > 12_000 || height > 12_000 || width * height > 40_000_000) return "unknown";
    const scale = Math.min(1, SAMPLE_EDGE / Math.max(width, height));
    const sampleWidth = Math.max(1, Math.round(width * scale));
    const sampleHeight = Math.max(1, Math.round(height * scale));
    const canvas = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(sampleWidth, sampleHeight)
      : typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (!canvas) return "unknown";
    canvas.width = sampleWidth;
    canvas.height = sampleHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "unknown";
    context.drawImage(decoded.source, 0, 0, sampleWidth, sampleHeight);
    return classifyImageTransparency(context.getImageData(0, 0, sampleWidth, sampleHeight).data, sampleWidth, sampleHeight);
  } catch {
    return "unknown";
  } finally {
    decoded.close?.();
  }
}
