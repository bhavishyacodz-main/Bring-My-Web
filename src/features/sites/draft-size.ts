export const MAX_SITE_DRAFT_BYTES = 1_000_000;
export const SITE_DRAFT_WARNING_BYTES = 900_000;

export function measureSiteDraftBytes(document: unknown): number | null {
  try {
    const encoded = JSON.stringify(document);
    if (typeof encoded !== "string") return null;
    return new TextEncoder().encode(encoded).byteLength;
  } catch {
    return null;
  }
}
