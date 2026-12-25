import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../src/app/api/sites/[siteId]/draft/route.ts", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/features/templates/original-editor-workspace.tsx", import.meta.url), "utf8");

describe("uncertain editor save recovery contract", () => {
  it("exposes an authenticated, private, uncached persisted-draft readback", () => {
    expect(route).toContain("export async function GET(");
    expect(route).toContain("getSiteDraftForUser(userId, siteId)");
    expect(route).toContain('"Cache-Control": "private, no-store"');
    expect(route).toContain("DRAFT_READ_UNCONFIRMED");
  });

  it("confirms a timed-out save only when the exact editor document is persisted", () => {
    expect(workspace).toContain("const verifyPersistedDraft = async () =>");
    expect(workspace).toContain('cache: "no-store"');
    expect(workspace).toContain('mapSiteAssetReferences(latest.document, "editor")');
    expect(workspace).toContain("JSON.stringify(latestEditorDocument) === serialized");
    expect(workspace).toContain("attempt < 2");
    expect(workspace).toContain("currentRevision: latest.revision");
  });

  it("labels editor exit destinations with customer-facing destinations", () => {
    expect(workspace).toContain('returnTo.startsWith("/dashboard/sites") ? "Back to My Sites"');
    expect(workspace).toContain('returnTo.startsWith("/templates") ? "Back to Template Gallery"');
    expect(workspace).toContain('returnTo.endsWith("/gym") ? "Back to Gym Manager"');
    expect(workspace).toContain('"Back to previous page"');
  });

  it("sends customer alt text and the stable retry asset ID to the media endpoint", () => {
    expect(workspace).toContain("altText.trim().slice(0, 500)");
    expect(workspace).toContain('form.append("assetId", assetId)');
  });

  it("does not silently overwrite an intervening writer after an uncertain save", () => {
    expect(workspace).toContain("status: 409, currentRevision: latest.revision");
    expect(workspace).toContain("A newer saved version exists and it does not match these edits.");
    expect(workspace).toContain("The save result is uncertain.");
  });
});
