import type { SiteDocument } from "../templates/template-types";

type MediaKey = "studioMedia" | "studioMenuMedia";
function readMedia(doc: SiteDocument, key: MediaKey): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  const media = doc.metadata[key];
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
export const studioMedia = (doc: SiteDocument) => readMedia(doc, "studioMedia");
export const studioMenuMedia = (doc: SiteDocument) =>
  readMedia(doc, "studioMenuMedia");
function writeMedia(
  doc: SiteDocument,
  key: MediaKey,
  refs: Record<string, string>,
): SiteDocument {
  return {
    ...doc,
    metadata: {
      ...doc.metadata,
      [key]: Object.fromEntries(
        Object.entries(refs).map(([slot, assetId]) => [slot, { assetId }]),
      ),
    },
  };
}
function withPhoto(
  doc: SiteDocument,
  key: MediaKey,
  slot: string,
  id: string,
): SiteDocument {
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(slot)) throw Error("Invalid photo slot.");
  const refs = readMedia(doc, key);
  if (id) refs[slot] = id;
  else delete refs[slot];
  return writeMedia(doc, key, refs);
}
export const withStudioPhoto = (doc: SiteDocument, slot: string, id: string) =>
  withPhoto(doc, "studioMedia", slot, id);
export const withMenuPhoto = (doc: SiteDocument, slot: string, id: string) =>
  withPhoto(doc, "studioMenuMedia", slot, id);
export function retainMenuPhotos(doc: SiteDocument, ids: string[]) {
  const allowed = new Set(ids);
  return writeMedia(
    doc,
    "studioMenuMedia",
    Object.fromEntries(
      Object.entries(studioMenuMedia(doc)).filter(([key]) => allowed.has(key)),
    ),
  );
}
