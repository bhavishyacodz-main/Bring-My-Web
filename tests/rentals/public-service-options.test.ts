import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261222038000_public_rental_service_options.sql", import.meta.url),
  "utf8",
);
const storefront = readFileSync(
  new URL("../../src/features/rentals/storefront.tsx", import.meta.url),
  "utf8",
);

describe("RentAnything public service availability", () => {
  it("returns only service flags and public readiness, never customer or fleet records", () => {
    expect(migration).toContain("'options'");
    expect(migration).toContain("'selfDrive',a.self_drive");
    expect(migration).toContain("'chauffeur',a.chauffeur");
    expect(migration).toContain("'accepting',a.accepting");
    expect(migration).toContain("'live',live");
    const optionsStart = migration.indexOf("if op='options' and not staff then");
    const optionsEnd = migration.indexOf("end if;", optionsStart);
    const optionsBranch = migration.slice(optionsStart, optionsEnd);
    expect(optionsBranch).not.toContain("jsonb_agg");
  });

  it("shows only service types enabled by Fleet Studio", () => {
    expect(storefront).toContain('command<unknown>(site, "options"');
    expect(storefront).toContain("serviceOptions?.selfDrive");
    expect(storefront).toContain("serviceOptions?.chauffeur");
    expect(storefront).not.toContain('<option>Self-drive</option>');
    expect(storefront).toContain("disabled={!canSearch || serviceOptionsLoading}");
    expect(storefront).toContain("Booking requests are currently paused.");
  });
});
