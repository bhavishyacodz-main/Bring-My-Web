import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261222027000_public_published_site_media_access.sql"),
  "utf8",
);

describe("public published media Storage policy", () => {
  it("keeps the site-media bucket private and grants anonymous reads only through the public asset gate", () => {
    expect(migration).toContain("CREATE POLICY site_media_select_published");
    expect(migration).toContain("ON storage.objects");
    expect(migration).toContain("FOR SELECT");
    expect(migration).toContain("TO anon");
    expect(migration).toContain("bucket_id = 'site-media'");
    expect(migration).toContain("public.is_public_site_asset(");
    expect(migration).toContain("ELSE false");
  });

  it("validates the object path before casting site and asset IDs", () => {
    expect(migration).toContain("split_part(name, '/', 1) ~*");
    expect(migration).toContain("split_part(name, '/', 2) ~*");
    expect(migration).toContain("split_part(name, '/', 3) ~ '^image\\.(jpg|png|webp|avif)$'");
    expect(migration).toContain("split_part(name, '/', 4) = ''");
    expect(migration).toContain("THEN public.is_public_site_asset(");
  });
});
