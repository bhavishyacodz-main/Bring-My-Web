import { describe, expect, it } from "vitest";
import { toSiteSummary, type SiteRecord } from "@/features/sites/site-types";

describe("site summary mapping", () => {
  it("maps the persisted site record to the feature-facing contract", () => {
    const record: SiteRecord = {
      id: "10000000-0000-4000-8000-000000000001",
      name: "Example studio",
      slug: "example-studio",
      template_id: "starter",
      status: "draft",
      updated_at: "2026-12-19T00:00:00.000Z",
    };

    expect(toSiteSummary(record)).toEqual({
      id: record.id,
      name: record.name,
      slug: record.slug,
      templateId: record.template_id,
      status: record.status,
      updatedAt: record.updated_at,
    });
  });
});
