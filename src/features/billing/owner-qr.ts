// Never resolve an authenticator secret as a relative URL or send it to an image optimizer.
export function ownerQrSource(value: string | undefined): string {
  const source = value?.trim() ?? "";
  const svg = source.replace(/^data:image\/svg\+xml(?:;utf-?8|;charset=utf-?8)?,/i, "").trim();
  if (svg.startsWith("<svg") || svg.startsWith("<?xml")) {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }
  if (/^data:image\/svg\+xml[;,]/i.test(source)) return source;
  return "";
}
