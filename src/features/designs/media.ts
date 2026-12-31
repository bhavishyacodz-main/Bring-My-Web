import type { SiteDocument } from "../templates/template-types";

export function studioMedia(doc: SiteDocument): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  const media = doc.metadata.studioMedia;
  if (media && typeof media === "object" && !Array.isArray(media)) {
    for (const [slot, ref] of Object.entries(media)) {
      if (
        /^[a-z][a-z0-9-]{0,39}$/.test(slot) &&
        ref &&
        typeof ref === "object" &&
        !Array.isArray(ref) &&
        typeof ref.assetId === "string"
      )
        result[slot] = ref.assetId;
    }
  }
  return result;
}
export function withStudioPhoto(
  doc: SiteDocument,
  slot: string,
  id: string,
): SiteDocument {
  const refs = studioMedia(doc);
  if (id) refs[slot] = id;
  else delete refs[slot];
  return {
    ...doc,
    metadata: {
      ...doc.metadata,
      studioMedia: Object.fromEntries(
        Object.entries(refs).map(([key, assetId]) => [key, { assetId }]),
      ),
    },
  };
}
