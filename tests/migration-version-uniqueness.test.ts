import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationDirectory = resolve(process.cwd(), "supabase/migrations");
// Keep in sync with scripts/check-dead-code.mjs: these versions are already applied and must not be renamed.
const legacyAppliedVersions = new Set(["20261222006000", "20261222007000", "20261222008000", "20261222009000", "20261222016000", "20261222017000", "20261222018000", "20261222019000", "20261222026000", "20261222028000", "20261222036000", "20261222037000", "20261222038000"]);

describe("Supabase migration version registry", () => {
  const migrationFiles = readdirSync(migrationDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  it("uses a 14-digit version prefix for every migration", () => {
    const invalid = migrationFiles.filter((file) => !/^\d{14}_.+\.sql$/.test(file));
    expect(invalid).toEqual([]);
  });

  it("does not assign the same version to multiple migration files", () => {
    const versions = migrationFiles.map((file) => file.slice(0, 14));
    const duplicates = [...new Set(versions.filter((version, index) => versions.indexOf(version) !== index))];
    expect(duplicates).toEqual([]);
  });

  it("uses a real UTC calendar timestamp for every migration version", () => {
    const invalid = migrationFiles.filter((file) => {
      const version = file.slice(0, 14);
      if (legacyAppliedVersions.has(version)) return false;
      const year = Number(version.slice(0, 4));
      const month = Number(version.slice(4, 6));
      const day = Number(version.slice(6, 8));
      const hour = Number(version.slice(8, 10));
      const minute = Number(version.slice(10, 12));
      const second = Number(version.slice(12, 14));
      const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
      return date.getUTCFullYear() !== year
        || date.getUTCMonth() !== month - 1
        || date.getUTCDate() !== day
        || hour >= 24 || minute >= 60 || second >= 60;
    });
    expect(invalid).toEqual([]);
  });
});
