import { describe, expect, it } from "vitest";
import { assessDraftRecovery, createDraftRecoveryRecord, getDraftRecoveryKey } from "@/features/templates/draft-recovery";
import { getTemplatePackage } from "@/features/templates/template-registry";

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
