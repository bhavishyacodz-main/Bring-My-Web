import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261225185000_my_sites_site_rename.sql", "utf8");

describe("My Sites rename database contract", () => {
  it("uses a narrow authenticated RPC instead of exposing general site updates", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.rename_site(");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = ''");
    expect(migration).toContain("v_owner uuid := auth.uid()");
    expect(migration).toContain("s.user_id = v_owner");
    expect(migration).toContain("FOR UPDATE");
    expect(migration).toContain("public.is_site_deletion_pending(p_site_id)");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.rename_site(uuid, text) FROM PUBLIC, anon");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.rename_site(uuid, text) TO authenticated");
  });

  it("limits changes to the display name and preserves the public identity", () => {
    expect(migration).toContain("SET name = v_name");
    expect(migration).not.toMatch(/SET\s+(?:slug|public_id|template_id)\s*=/i);
    expect(migration).toContain("Website name must contain 1 to 80 printable characters");
  });
});
