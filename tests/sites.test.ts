import { describe, expect, it } from "vitest";
import { toSiteSummary, type SiteRecord } from "@/features/sites/site-types";

describe("site summary mapping", () => {
  it("maps the persisted site record to the feature-facing contract", () => {
    const record: SiteRecord = {
      id: "10000000-0000-4000-8000-000000000001",
      public_id: "BMW-WEB-01234567-89AB-4CDE-8FAB-0123456789AB",
      name: "Example studio",
      slug: "example-studio",
      template_id: "starter",
      status: "draft",
      updated_at: "2026-12-19T00:00:00.000Z",
    };

    expect(toSiteSummary(record)).toEqual({
      id: record.id,
      publicId: record.public_id,
      publicSlug: "example-studio-01234567",
      name: record.name,
      slug: record.slug,
      templateId: record.template_id,
      status: record.status,
      updatedAt: record.updated_at,
      publishedVersion: null,
    });
  });

  it("marks a site live from its immutable publication pointer", () => {
    const record: SiteRecord = {
      id: "20000000-0000-4000-8000-000000000002",
      public_id: "BMW-WEB-11234567-89AB-4CDE-8FAB-0123456789AB",
      name: "Published academy",
      slug: "published-academy",
      template_id: "tpl_skillbridge_education_v1",
      status: "draft",
      updated_at: "2026-12-21T00:00:00.000Z",
      published_version: 3,
    };
    expect(toSiteSummary(record).status).toBe("published");
  });
});
