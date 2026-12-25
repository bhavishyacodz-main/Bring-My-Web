import { validateSiteDocument } from "@/site-studio/schema/validate-site-document.js";
import { collectSiteAssetIds } from "@/server/media/asset-references";
import { MAX_SITE_DRAFT_BYTES, measureSiteDraftBytes } from "@/features/sites/draft-size";
import { mapSiteAssetReferences } from "./original-editor-asset-refs";
import type { LegacyTemplateSchema, SiteDocument, TemplatePackage } from "./template-types";
import { validateTemplateDocument } from "./validate-template-document";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type EditorIssue = { path: string; message: string; code: string };
const issue = (path: string, message: string): EditorIssue => ({ path, message, code: "storage_contract" });

/** Preflight the same representation sent to the save API, without weakening
 * the editor's additional manifest and opaque-image-reference checks. */
export function validateOriginalEditorDraft(
  document: SiteDocument,
  manifest: LegacyTemplateSchema,
  template: TemplatePackage,
): EditorIssue[] {
  try {
    const bytes = measureSiteDraftBytes(document);
    if (bytes === null) return [issue("$", "The draft must contain valid JSON.")];
    const storageDocument = mapSiteAssetReferences(document, "storage");
    const storage = validateTemplateDocument(storageDocument, template);
    if (!storage.valid) return storage.issues.map(({ path, message }) => issue(path, message));
    const issues = validateSiteDocument(document, manifest) as EditorIssue[];
    if (issues.length) return issues;
    const storageBytes = measureSiteDraftBytes(storageDocument);
    if (storageBytes === null || storageBytes > MAX_SITE_DRAFT_BYTES) {
      return [issue("$", "The draft exceeds the 1 MB save limit. Reduce its content before saving.")];
    }
    if (collectSiteAssetIds(storageDocument).some((id) => !UUID.test(id))) {
      return [issue("$", "An image reference is invalid. Remove or replace the affected image before saving.")];
    }
    return [];
  } catch {
    return [issue("$", "The draft could not be validated. Review its content before saving.")];
  }
}
