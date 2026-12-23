import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationDirectory = resolve(process.cwd(), "supabase/migrations");

describe("Supabase migration version registry", () => {
  const migrationFiles = readdirSync(migrationDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  it("uses a valid UTC timestamp version for every migration", () => {
    const invalid = migrationFiles.filter((file) => {
      if (!/^\\d{14}_.+\\.sql$/.test(file)) return true;
      const version = file.slice(0, 14);
      const parts = [Number(version.slice(0, 4)), Number(version.slice(4, 6)) - 1,
        Number(version.slice(6, 8)), Number(version.slice(8, 10)),
        Number(version.slice(10, 12)), Number(version.slice(12, 14))];
      const date = new Date(Date.UTC(...parts));
      return date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1]
        || date.getUTCDate() !== parts[2] || date.getUTCHours() !== parts[3]
        || date.getUTCMinutes() !== parts[4] || date.getUTCSeconds() !== parts[5];
    });
    expect(invalid).toEqual([]);
  });

  it("does not assign the same version to multiple migration files", () => {
    const versions = migrationFiles.map((file) => file.slice(0, 14));
    const duplicates = [...new Set(versions.filter((version, index) => versions.indexOf(version) !== index))];
    expect(duplicates).toEqual([]);
  });
});
