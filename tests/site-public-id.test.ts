import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { toSiteSummary, type SiteRecord } from "@/features/sites/site-types";

const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222033000_public_site_identifiers.sql"), "utf8");

describe("public website identifiers", () => {
  it("maps the permanent public identifier separately from the internal UUID", () => {
    const record: SiteRecord = {
      id: "10000000-0000-4000-8000-000000000001",
      public_id: "BMW-WEB-01234567-89AB-4CDE-8FAB-0123456789AB",
      name: "Example studio",
      slug: "example-studio",
      template_id: "starter",
      status: "draft",
      updated_at: "2026-12-19T00:00:00.000Z",
    };
    expect(toSiteSummary(record)).toMatchObject({
      id: record.id,
      publicId: record.public_id,
    });
    expect(toSiteSummary(record).publicId).not.toBe(record.id);
  });

  it("backfills existing websites and enforces a permanent globally unique format", () => {
    expect(migration).toContain("UPDATE public.sites");
    expect(migration).toContain("gen_random_uuid()");
    expect(migration).toContain("ALTER COLUMN public_id SET NOT NULL");
    expect(migration).toContain("sites_public_id_unique UNIQUE (public_id)");
    expect(migration).toContain("BMW-WEB-[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}");
  });
});
