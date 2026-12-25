import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261225161100_my_sites_unread_counts_include_zero.sql", "utf8");

describe("My Sites overview RPC migration", () => {
  it("returns owner-scoped unread counts for every owned website, including zero", () => {
    expect(migration).toContain("'unread_counts'");
    expect(migration).toContain("FROM public.sites s");
    expect(migration).toContain("LEFT JOIN public.site_enquiries e");
    expect(migration).toContain("WHERE s.user_id = v_owner");
    expect(migration).toContain("e.owner_id = v_owner");
    expect(migration).toContain("e.read_at IS NULL");
    expect(migration).toContain("e.archived_at IS NULL");
    expect(migration).toContain("pg_catalog.count(e.id)::bigint AS unread_count");
  });

  it("returns the first-publication timestamp used by the ordered aggregate", () => {
    expect(migration).toContain("ORDER BY p.template_id, p.first_published_at");
    expect(migration).toContain("SELECT template_id, entitlement_source, first_published_at");
  });

  it("keeps the overview invoker-scoped and authenticated-only", () => {
    expect(migration).toContain("SECURITY INVOKER");
    expect(migration).toContain("v_owner uuid := auth.uid()");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.get_my_sites_overview() FROM PUBLIC, anon");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.get_my_sites_overview() TO authenticated");
  });
});
