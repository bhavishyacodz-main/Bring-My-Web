import { describe, expect, it } from "vitest";
import { assessDraftRecovery, clearDraftRecovery, createDraftRecoveryRecord, getDraftRecoveryKey, readDraftRecovery, writeDraftRecovery } from "@/features/templates/draft-recovery";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";

const template = getTemplatePackage("tpl_biostudio_v1");
if (!template) throw new Error("BioStudio fixture template is unavailable");
const document = template.defaultDocument;

describe("draft recovery", () => {
  it("creates a versioned recovery record scoped to a site", () => {
    const record = createDraftRecoveryRecord({
      siteId: "site-a", templateId: template.manifest.id, baseRevision: 4,
      document, savedAt: "2026-12-19T00:00:00.000Z",
    });
    expect(record.version).toBe(1);
    expect(record.baseRevision).toBe(4);
    expect(getDraftRecoveryKey("site-a")).not.toBe(getDraftRecoveryKey("site-b"));
  });

  it("offers recovery only when its base revision matches the current server revision", () => {
    const record = createDraftRecoveryRecord({
      siteId: "site-a", templateId: template.manifest.id, baseRevision: 4, document,
    });
    expect(assessDraftRecovery(JSON.stringify(record), {
      siteId: "site-a", templateId: template.manifest.id, currentRevision: 4,
    }).status).toBe("current");
    expect(assessDraftRecovery(JSON.stringify(record), {
      siteId: "site-a", templateId: template.manifest.id, currentRevision: 5,
    }).status).toBe("stale");
  });

  it("rejects malformed, cross-site, cross-template and invalid revision records", () => {
    const record = createDraftRecoveryRecord({
      siteId: "site-a", templateId: template.manifest.id, baseRevision: 4, document,
    });
    const assess = (value: unknown) => assessDraftRecovery(JSON.stringify(value), {
      siteId: "site-a", templateId: template.manifest.id, currentRevision: 4,
    });
    expect(assess({ ...record, siteId: "site-b" }).status).toBe("invalid");
    expect(assess({ ...record, templateId: "other-template" }).status).toBe("invalid");
    expect(assess({ ...record, baseRevision: -1 }).status).toBe("invalid");
    expect(assess({ ...record, document: null }).status).toBe("invalid");
    expect(assess("not-json").status).toBe("invalid");
    expect(assessDraftRecovery(null, {
      siteId: "site-a", templateId: template.manifest.id, currentRevision: 4,
    }).status).toBe("none");
  });
});


describe("browser reload recovery lifecycle", () => {
  function createMemoryStorage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
  }

  it("restores a validated unsaved snapshot after a simulated browser reload", () => {
    const storage = createMemoryStorage();
    const unsaved = structuredClone(document);
    unsaved.site.title = "Unsaved edit recovered after reload";
    const record = createDraftRecoveryRecord({
      siteId: "site-reload",
      templateId: template.manifest.id,
      baseRevision: 7,
      document: unsaved,
      savedAt: "2026-12-19T07:00:00.000Z",
    });

    // First editor instance writes before the same tab is reloaded.
    writeDraftRecovery(storage, record);

    // A fresh editor instance reads the same persisted browser storage.
    const afterReload = readDraftRecovery(storage, {
      siteId: "site-reload",
      templateId: template.manifest.id,
      currentRevision: 7,
    }, (candidate) => validateTemplateDocument(candidate, template).valid);

    expect(afterReload.status).toBe("current");
    if (afterReload.status !== "current") throw new Error("Expected a current recovery record");
    expect(afterReload.record.document.site.title).toBe("Unsaved edit recovered after reload");
    expect(afterReload.record.baseRevision).toBe(7);
  });

  it("never offers an old snapshot after another save advances the server revision", () => {
    const storage = createMemoryStorage();
    const unsaved = structuredClone(document);
    unsaved.site.title = "Older unsaved browser edit";
    writeDraftRecovery(storage, createDraftRecoveryRecord({
      siteId: "site-stale",
      templateId: template.manifest.id,
      baseRevision: 7,
      document: unsaved,
    }));

    // Another tab/user save advances the authenticated server draft to revision 8.
    const afterReload = readDraftRecovery(storage, {
      siteId: "site-stale",
      templateId: template.manifest.id,
      currentRevision: 8,
    }, (candidate) => validateTemplateDocument(candidate, template).valid);

    expect(afterReload.status).toBe("stale");
    if (afterReload.status !== "stale") throw new Error("Expected a stale recovery record");
    expect(afterReload.record.baseRevision).toBe(7);
    expect(afterReload.record.document.site.title).toBe("Older unsaved browser edit");
  });

  it("clears browser recovery after a successful server save", () => {
    const storage = createMemoryStorage();
    const record = createDraftRecoveryRecord({
      siteId: "site-saved",
      templateId: template.manifest.id,
      baseRevision: 8,
      document,
    });
    writeDraftRecovery(storage, record);
    clearDraftRecovery(storage, "site-saved");
    expect(readDraftRecovery(storage, {
      siteId: "site-saved",
      templateId: template.manifest.id,
      currentRevision: 9,
    }, () => true).status).toBe("none");
  });

  it("removes a schema-invalid persisted snapshot instead of offering it", () => {
    const storage = createMemoryStorage();
    const record = createDraftRecoveryRecord({
      siteId: "site-invalid",
      templateId: template.manifest.id,
      baseRevision: 2,
      document,
    });
    writeDraftRecovery(storage, record);
    const invalid = readDraftRecovery(storage, {
      siteId: "site-invalid",
      templateId: template.manifest.id,
      currentRevision: 2,
    }, () => false);
    expect(invalid.status).toBe("invalid");
    expect(storage.getItem(getDraftRecoveryKey("site-invalid"))).toBeNull();
  });
  it("keeps recovery snapshots isolated when tabs have separate storage areas", () => {
    const firstTabStorage = createMemoryStorage();
    const secondTabStorage = createMemoryStorage();
    const firstTabDocument = structuredClone(document);
    firstTabDocument.site.title = "First tab unsaved edit";
    const secondTabDocument = structuredClone(document);
    secondTabDocument.site.title = "Second tab unsaved edit";

    writeDraftRecovery(firstTabStorage, createDraftRecoveryRecord({
      siteId: "site-multitab", templateId: template.manifest.id, baseRevision: 11, document: firstTabDocument,
    }));
    writeDraftRecovery(secondTabStorage, createDraftRecoveryRecord({
      siteId: "site-multitab", templateId: template.manifest.id, baseRevision: 11, document: secondTabDocument,
    }));

    const firstTabRecovery = readDraftRecovery(firstTabStorage, {
      siteId: "site-multitab", templateId: template.manifest.id, currentRevision: 11,
    }, (candidate) => validateTemplateDocument(candidate, template).valid);
    const secondTabRecovery = readDraftRecovery(secondTabStorage, {
      siteId: "site-multitab", templateId: template.manifest.id, currentRevision: 11,
    }, (candidate) => validateTemplateDocument(candidate, template).valid);

    expect(firstTabRecovery.status).toBe("current");
    expect(secondTabRecovery.status).toBe("current");
    if (firstTabRecovery.status !== "current" || secondTabRecovery.status !== "current") throw new Error("Expected independent current tab snapshots");
    expect(firstTabRecovery.record.document.site.title).toBe("First tab unsaved edit");
    expect(secondTabRecovery.record.document.site.title).toBe("Second tab unsaved edit");
  });

});
