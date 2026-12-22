import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261222034000_rental_fleet_vehicle_photos.sql", import.meta.url),
  "utf8",
);
const publicationGateMigration = readFileSync(
  new URL("../../supabase/migrations/20261222035000_require_active_entitlement_for_rental_photo_reads.sql", import.meta.url),
  "utf8",
);
const fleet = readFileSync(new URL("../../src/features/rentals/fleet.tsx", import.meta.url), "utf8");
const storefront = readFileSync(new URL("../../src/features/rentals/storefront.tsx", import.meta.url), "utf8");
const operations = readFileSync(new URL("../../src/features/rentals/operations.tsx", import.meta.url), "utf8");
const operationsCss = readFileSync(new URL("../../src/features/rentals/operations.css", import.meta.url), "utf8");

describe("RentAnything fleet vehicle photos", () => {
  it("keeps existing fleet records compatible and constrains photos to the same website", () => {
    expect(migration).toContain("ADD COLUMN photo_asset_id uuid");
    expect(migration).toContain("FOREIGN KEY (site, photo_asset_id)");
    expect(migration).toContain("REFERENCES public.site_assets(site_id, id)");
    expect(migration).toContain("ON DELETE RESTRICT");
  });

  it("requires the authenticated website owner and a live site-owned image to assign a vehicle photo", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.set_rental_resource_photo");
    expect(migration).toContain("v_owner_id IS DISTINCT FROM v_user_id");
    expect(migration).toContain("a.owner_id = v_user_id");
    expect(migration).toContain("a.deletion_token IS NULL");
    expect(migration).toContain("JOIN storage.objects o");
  });

  it("exposes only active vehicle photos on a currently published and entitled rental site", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.get_rental_resource_photos");
    expect(migration).toContain("access.valid_until > pg_catalog.now()");
    expect(migration).toContain("r.kind = 'Car'");
    expect(migration).toContain("r.active");
    expect(migration).toContain("public.get_public_site_snapshot(p_site_id)");
    expect(migration).toContain("r.photo_asset_id = p_asset_id");
  });

  it("stores bounded vehicle specifications with backwards-compatible defaults", () => {
    expect(migration).toContain("ADD COLUMN category text NOT NULL DEFAULT 'Other'");
    expect(migration).toContain("ADD COLUMN seats smallint NOT NULL DEFAULT 5");
    expect(migration).toContain("rental_resources_seats_check CHECK (seats BETWEEN 1 AND 20)");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.set_rental_resource_specs");
    expect(operations).toContain('rpc("set_rental_resource_specs"');
    expect(migration).toContain("p_seats smallint");
    expect(fleet).toContain('name="category"');
    expect(fleet).toContain('name="seats"');
    expect(fleet).toContain('name="transmission"');
    expect(fleet).toContain('name="fuelType"');
    expect(storefront).toContain("car.fuel_type");
  });
  it("keeps rental vehicle photos private after entitlement expiry or pending deletion", () => {
    expect(publicationGateMigration).toContain("public.is_site_publication_entitled(s.id)");
    expect(publicationGateMigration).toContain("NOT public.is_site_deletion_pending(s.id)");
    expect(publicationGateMigration).toContain("r.photo_asset_id = p_asset_id");
  });

  it("prevents deleting media still used by a fleet vehicle", () => {
    expect(migration).toContain("CREATE TRIGGER site_assets_retain_rental_vehicle_photos");
    expect(migration).toContain("r.photo_asset_id = OLD.id");
    expect(migration).toContain("USING ERRCODE = '23514'");
  });

  it("keeps Fleet Studio on the platform theme rather than the customer palette", () => {
    expect(fleet).toContain('className="ra fleet-studio-shell"');
    expect(operationsCss).toContain(':root[data-theme="dark"] .ra.fleet-studio-shell');
    expect(operationsCss).toContain("color-scheme: dark");
    expect(operationsCss).toContain("background: #1e293b");
  });

  it("lets customers cancel a vehicle selection before submitting a booking request", () => {
    expect(storefront).toContain("Cancel vehicle selection");
    expect(storefront).toContain('type="button"');
    expect(storefront).toContain('choose("");');
    expect(storefront).toContain('pending.current = "";');
  });

  it("refreshes saved trip statuses in bounded parallel batches", () => {
    expect(storefront).toContain("for (let offset = 0; offset < savedKeys.length; offset += 4)");
    expect(storefront).toContain("await Promise.all(batch.map(async (key): Promise<Saved> =>");
    expect(storefront).toContain("saved.push(...results)");
  });

  it("keeps Fleet Studio status and booking navigation honest on mobile", () => {
    expect(fleet).toContain("Status unavailable");
    expect(fleet).toContain("Checking status");
    expect(fleet).toContain("Booking status");
    expect(fleet).toContain("stageFilter");
    expect(fleet).toContain("window.setInterval");
    expect(fleet).toContain("window.addEventListener(\"focus\", refreshDesk)");
  });

  it("reuses the private media library and renders real photos with a neutral fallback", () => {
    expect(fleet).toContain('label="Vehicle photograph"');
    expect(fleet).toContain("setRentalResourcePhoto");
    expect(operations).toContain('rpc("set_rental_resource_photo"');
    expect(storefront).toContain('"/api/public/sites/"');
    expect(storefront).toContain("ra-photo-placeholder");
    expect(storefront).toContain("car.photo_alt || car.label");
  });
});


describe("RentAnything editor preview selection", () => {
  it("keeps one section root and one DOM id per identity and fleet section", () => {
    const renderer = readFileSync(
      new URL("../../src/features/templates/packages/rent-anything-auto/v1/Template.tsx", import.meta.url),
      "utf8",
    );
    expect(renderer).toContain('<div key={s.id} id={s.id} data-av-section-root data-av-section-id={s.id}');
    expect(renderer).toContain('<div className="ra-search">');
    expect(renderer).not.toContain('id={sectionId}');
    expect(renderer).not.toContain('  sectionId,');
    expect(renderer).not.toContain('data-av-section-type="fleet">');
    expect(renderer).not.toContain('data-av-section-type="identity"><span data-av-path="props.city"');
    expect(renderer).toContain('<span data-av-path="props.city">');
    expect(renderer).toContain('id={document.sections.find((s) => s.type === "identity")?.id}');
  });
});
