import { validateSiteDocument } from "../schema/validate-site-document.js";

function jsonValueIssue(value, path = "$", active = new WeakSet()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return null;
  if (typeof value === "number") return Number.isFinite(value) ? null : { path, code: "non_finite_number", message: "Draft values must contain only finite numbers." };
  if (typeof value !== "object") return { path, code: "non_json_value", message: "Draft values must be JSON-compatible; functions, undefined, symbols and BigInt are not allowed." };
  if (active.has(value)) return { path, code: "circular_value", message: "Draft values cannot contain circular references." };
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    return { path, code: "non_plain_object", message: "Draft objects must be plain JSON objects." };
  }
  active.add(value);
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, index)) {
        active.delete(value);
        return { path: path + "[" + index + "]", code: "sparse_array", message: "Draft arrays cannot contain missing entries." };
      }
      const issue = jsonValueIssue(value[index], path + "[" + index + "]", active);
      if (issue) { active.delete(value); return issue; }
    }
  } else {
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") {
        active.delete(value);
        return { path, code: "symbol_key", message: "Draft objects cannot contain symbol keys." };
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value")) {
        active.delete(value);
        return { path: path + "." + key, code: "accessor_property", message: "Draft objects cannot contain getter or setter properties." };
      }
      const issue = jsonValueIssue(descriptor.value, path + "." + key, active);
      if (issue) { active.delete(value); return issue; }
    }
  }
  active.delete(value);
  return null;
}

/**
 * Validate and detach an editor document before handing it to a persistence adapter.
 * This function performs no network, storage, database or authentication operations.
 */
export function prepareDraftDocument(document, manifest) {
  const jsonIssue = jsonValueIssue(document);
  if (jsonIssue) return { ok: false, issues: [jsonIssue] };
  const issues = validateSiteDocument(document, manifest);
  if (issues.length) return { ok: false, issues };
  return { ok: true, document: JSON.parse(JSON.stringify(document)), issues: [] };
}

/**
 * Identifies the stable stale-revision outcome defined by the database contract.
 * The adapter must preserve the server error code/message rather than retrying.
 */
export function isDraftRevisionConflict(error) {
  return Boolean(error && ((error.code === "40001" && error.message === "site_draft_revision_conflict") || error.status === 409));
}

/**
 * Creates an adapter-backed draft boundary. The adapter is supplied by the host;
 * this module deliberately ships with no database or Supabase implementation.
 *
 * Adapter contract:
 * - loadDraft(draftId) -> { draftId, revision, packageId, packageVersion, schemaVersion, document } | null
 * - saveDraft({ draftId, revision, packageId, packageVersion, schemaVersion, document })
 *   -> { draftId, revision: revision + 1, packageId, packageVersion, schemaVersion, document? }
 *
 * draftId is a Site Studio-owned identifier and must not reference a legacy event.
 * The adapter maps metadata to the Site Studio RPC contract and preserves server
 * errors unchanged. Revision comparison must be atomic on the server; this client
 * boundary never retries.
 */
export function createDraftService(adapter, manifest) {
  if (!adapter || typeof adapter.loadDraft !== "function" || typeof adapter.saveDraft !== "function") {
    throw new TypeError("A draft adapter with loadDraft and saveDraft methods is required.");
  }
  if (!manifest || typeof manifest !== "object") throw new TypeError("A package manifest is required.");
  const packageIdentity = {
    packageId: manifest.packageId,
    packageVersion: manifest.packageVersion,
    schemaVersion: manifest.documentSchemaVersion
  };
  if (typeof packageIdentity.packageId !== "string" || typeof packageIdentity.packageVersion !== "string" || !Number.isInteger(packageIdentity.schemaVersion)) {
    throw new TypeError("The package manifest has an invalid persistence identity.");
  }

  const assertPackageIdentity = (result) => {
    if (result.packageId !== packageIdentity.packageId || result.packageVersion !== packageIdentity.packageVersion || result.schemaVersion !== packageIdentity.schemaVersion) {
      throw new Error("Draft adapter package identity does not match the selected package release.");
    }
  };

  return Object.freeze({
    async loadDraft(draftId) {
      if (typeof draftId !== "string" || !draftId.trim()) throw new TypeError("draftId must be a non-empty string.");
      const result = await adapter.loadDraft(draftId);
      if (result === null) return null;
      if (!result || result.draftId !== draftId || !Number.isInteger(result.revision) || result.revision < 1) {
        throw new Error("Draft adapter returned an invalid draft envelope.");
      }
      assertPackageIdentity(result);
      const prepared = prepareDraftDocument(result.document, manifest);
      if (!prepared.ok) {
        const error = new Error("Stored draft failed package validation.");
        error.issues = prepared.issues;
        throw error;
      }
      return { draftId, revision: result.revision, document: prepared.document };
    },

    async saveDraft({ draftId, revision, document }) {
      if (typeof draftId !== "string" || !draftId.trim()) throw new TypeError("draftId must be a non-empty string.");
      if (!Number.isInteger(revision) || revision < 0) throw new TypeError("revision must be a non-negative integer.");
      const prepared = prepareDraftDocument(document, manifest);
      if (!prepared.ok) return { ok: false, issues: prepared.issues };
      const result = await adapter.saveDraft({ draftId, revision, ...packageIdentity, document: prepared.document });
      if (!result || result.draftId !== draftId || !Number.isInteger(result.revision) || result.revision !== revision + 1) {
        throw new Error("Draft adapter returned an invalid save result or non-consecutive revision.");
      }
      assertPackageIdentity(result);
      const returnedDocument = result.document === undefined ? prepared.document : result.document;
      const verifiedResult = prepareDraftDocument(returnedDocument, manifest);
      if (!verifiedResult.ok) {
        const error = new Error("Draft adapter returned a document that failed package validation.");
        error.issues = verifiedResult.issues;
        throw error;
      }
      return { ok: true, draftId, revision: result.revision, document: verifiedResult.document, issues: [] };
    }
  });
}
