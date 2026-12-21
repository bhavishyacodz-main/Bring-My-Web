import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261222037000_sync_rental_access_with_account_overrides.sql", import.meta.url),
  "utf8",
);

describe("RentAnything publishing entitlement synchronization", () => {
  it("maps permanent account overrides to an infinite rental access expiry", () => {
    expect(migration).toContain("COALESCE(o.expires_at, 'infinity'::timestamptz)");
    expect(migration).toContain("COALESCE(v_valid_until, '-infinity'::timestamptz)");
    expect(migration).toContain("public.site_publish_account_overrides");
  });

  it("recalculates rental access when account overrides or site entitlements change", () => {
    expect(migration).toContain("site_publish_account_overrides_sync_rental_access");
    expect(migration).toContain("AFTER INSERT OR DELETE OR UPDATE OF owner_id, starts_at, expires_at");
    expect(migration).toContain("site_publish_entitlements_sync_rental_access");
    expect(migration).toContain("AFTER INSERT OR DELETE OR UPDATE OF site_id, owner_id, starts_at, expires_at");
  });

  it("covers new RentAnything sites and backfills existing rental sites", () => {
    expect(migration).toContain("sites_sync_rental_access_entitlement");
    expect(migration).toContain("AFTER INSERT OR UPDATE OF user_id, template_id");
    expect(migration).toContain("WHERE s.template_id = 'tpl_rentanything_auto_v1'");
    expect(migration).toContain("PERFORM rental.refresh_site_access_entitlement(v_site_id)");
  });

  it("keeps internal synchronization functions unavailable as direct client RPCs", () => {
    expect(migration).toContain("REVOKE ALL ON FUNCTION rental.refresh_site_access_entitlement(uuid)");
    expect(migration).toContain("FROM PUBLIC, anon, authenticated, service_role");
  });
});
