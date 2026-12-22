import type { SiteDocument } from "./template-types";

export interface DraftRecoveryRecord {
  version: 1;
  siteId: string;
  templateId: string;
  baseRevision: number;
  savedAt: string;
  document: SiteDocument;
}

export type DraftRecoveryAssessment =
  | { status: "none" }
  | { status: "invalid" }
  | { status: "current"; record: DraftRecoveryRecord }
  | { status: "stale"; record: DraftRecoveryRecord };

export function getDraftRecoveryKey(siteId: string): string {
  return "bringmyweb:draft-recovery:" + siteId;
}

export function createDraftRecoveryRecord(input: {
  siteId: string;
  templateId: string;
  baseRevision: number;
  document: SiteDocument;
  savedAt?: string;
}): DraftRecoveryRecord {
  if (!input.siteId || !input.templateId || !Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0) {
    throw new Error("Draft recovery metadata is invalid.");
  }
  return {
    version: 1,
    siteId: input.siteId,
    templateId: input.templateId,
    baseRevision: input.baseRevision,
    savedAt: input.savedAt ?? new Date().toISOString(),
    document: JSON.parse(JSON.stringify(input.document)) as SiteDocument,
  };
}

export function assessDraftRecovery(
  raw: string | null,
  expected: { siteId: string; templateId: string; currentRevision: number },
): DraftRecoveryAssessment {
  if (raw === null) return { status: "none" };
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { status: "invalid" };
    const record = value as Partial<DraftRecoveryRecord>;
    if (record.version !== 1 || record.siteId !== expected.siteId ||
        record.templateId !== expected.templateId ||
        !Number.isSafeInteger(record.baseRevision) || Number(record.baseRevision) < 0 ||
        typeof record.savedAt !== "string" || !Number.isFinite(Date.parse(record.savedAt)) ||
        !record.document || typeof record.document !== "object" || Array.isArray(record.document)) {
      return { status: "invalid" };
    }
    const normalized = record as DraftRecoveryRecord;
    return normalized.baseRevision === expected.currentRevision
      ? { status: "current", record: normalized }
      : { status: "stale", record: normalized };
  } catch {
    return { status: "invalid" };
  }
}


export interface DraftRecoveryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Re-read the browser snapshot on each editor mount, as after a reload. */
export function readDraftRecovery(
  storage: Pick<DraftRecoveryStorage, "getItem" | "removeItem">,
  expected: { siteId: string; templateId: string; currentRevision: number },
  validateDocument: (document: SiteDocument) => boolean,
): DraftRecoveryAssessment {
  const key = getDraftRecoveryKey(expected.siteId);
  const assessment = assessDraftRecovery(storage.getItem(key), expected);
  if (assessment.status === "invalid") {
    storage.removeItem(key);
    return assessment;
  }
  if ((assessment.status === "current" || assessment.status === "stale") &&
      !validateDocument(assessment.record.document)) {
    storage.removeItem(key);
    return { status: "invalid" };
  }
  return assessment;
}

export function writeDraftRecovery(
  storage: Pick<DraftRecoveryStorage, "setItem">,
  record: DraftRecoveryRecord,
): void {
  storage.setItem(getDraftRecoveryKey(record.siteId), JSON.stringify(record));
}

export function clearDraftRecovery(
  storage: Pick<DraftRecoveryStorage, "removeItem">,
  siteId: string,
): void {
  storage.removeItem(getDraftRecoveryKey(siteId));
}
