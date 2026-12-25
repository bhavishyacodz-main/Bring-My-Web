// Normalized crop positioning; source and output bounds are enforced before canvas work.
export const MAX_CROP_SOURCE_DIMENSION = 12000;
export const MAX_CROP_SOURCE_PIXELS = 40000000;

export function cropGeometry(width, height, ratio, zoom = 1, x = .5, y = .5, rotation = 0) {
  if (![width, height, ratio, zoom, x, y, rotation].every(Number.isFinite) ||
      !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width <= 0 || height <= 0 ||
      width > MAX_CROP_SOURCE_DIMENSION || height > MAX_CROP_SOURCE_DIMENSION ||
      width * height > MAX_CROP_SOURCE_PIXELS ||
      ratio <= 0 || ratio > 10 || zoom < 1 || zoom > 3 ||
      x < 0 || x > 1 || y < 0 || y > 1 ||
      ![0, 90, 180, 270].includes(rotation)) {
    throw new Error("Invalid or oversized crop geometry");
  }
  const sideways = rotation === 90 || rotation === 270;
  const w = sideways ? height : width;
  const h = sideways ? width : height;
  const cw = Math.min(w, h * ratio) / zoom;
  const ch = cw / ratio;
  return {
    width: w,
    height: h,
    cw,
    ch,
    sx: (w - cw) * x,
    sy: (h - ch) * y,
  };
}

export function bioFrameRatio(document, sectionType, path, sectionId) {
  if (sectionType === "header" || /logo/i.test(path || "")) return 1;
  const matches = Array.isArray(document?.sections)
    ? document.sections.filter((section) => section?.type === sectionType)
    : [];
  // Prefer stable section identity. A type-only fallback is safe only when
  // exactly one matching section exists.
  const section = sectionId
    ? matches.find((candidate) => candidate.id === sectionId)
    : matches.length === 1 ? matches[0] : undefined;
  const layout = section?.props?.layoutVariant;
  if (sectionType === "hero") return ["banner", "full-bleed"].includes(layout) ? 16 / 9 : layout === "minimal" ? 2 : 1;
  if (sectionType === "about") return layout === "wide" ? 16 / 9 : layout === "minimal" ? 3 : 1;

  const itemId = /\.items\.@([^.]+)\./.exec(path || "")?.[1];
  const items = Array.isArray(section?.props?.items) ? section.props.items : [];
  const itemIndex = itemId ? items.findIndex((item) => item?.id === itemId) : -1;
  const featuredItem = itemIndex === 0;
  if (sectionType === "services") return layout === "image-cards" ? 4 / 3 : layout === "featured" && featuredItem ? 16 / 9 : 1;
  if (sectionType === "products") {
    const style = document?.metadata?.bioDesign?.products;
    return style === "wide" || style === "bento" && featuredItem ? 16 / 9 : 1;
  }
  return 1;
}

// Fit preserves the entire rotated photo with transparent margins.
// Fill crops to the selected frame. Both modes use one uniform scale so output
// rounding can never stretch the image.
export function photoFramePlan(width, height, ratio, zoom = 1, x = .5, y = .5, rotation = 0, mode = "fill", limit = 1200) {
  if (!["fit", "fill"].includes(mode) || !Number.isSafeInteger(limit) || limit < 1 || limit > 4096) {
    throw new Error("Invalid photo frame");
  }

  const g = mode === "fit"
    ? cropGeometry(width, height, ratio, 1, Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : .5, Number.isFinite(y) ? Math.max(0, Math.min(1, y)) : .5, rotation)
    : cropGeometry(width, height, ratio, zoom, x, y, rotation);

  const max = mode === "fit"
    ? Math.min(limit, Math.max(g.width, g.height))
    : Math.min(limit, Math.max(g.cw, g.ch));
  const outputWidth = Math.max(1, Math.round(max * Math.min(1, ratio)));
  const outputHeight = Math.max(1, Math.round(max * Math.min(1, 1 / ratio)));

  if (mode === "fit") {
    const fitZoom = Number.isFinite(zoom) ? Math.max(0.5, Math.min(1, zoom)) : 1;
    const scale = Math.min(outputWidth / g.width, outputHeight / g.height) * fitZoom;
    return {
      ...g,
      outputWidth,
      outputHeight,
      scaleX: scale,
      scaleY: scale,
      offsetX: (outputWidth / scale - g.width) * x,
      offsetY: (outputHeight / scale - g.height) * y,
    };
  }

  const scale = Math.min(outputWidth / g.cw, outputHeight / g.ch);
  return {
    ...g,
    outputWidth,
    outputHeight,
    scaleX: scale,
    scaleY: scale,
    offsetX: -g.sx + (outputWidth / scale - g.cw) / 2,
    offsetY: -g.sy + (outputHeight / scale - g.ch) / 2,
  };
}
