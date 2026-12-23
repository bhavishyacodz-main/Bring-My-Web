import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationDirectory = resolve(process.cwd(), "supabase/migrations");

describe("Supabase migration version registry", () => {
  const migrationFiles = readdirSync(migrationDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  it("uses a 14-digit timestamp version for every migration", () => {
    const invalid = migrationFiles.filter((file) => !/^\\d{14}_.+\\.sql$/.test(file));
    expect(invalid).toEqual([]);
  });

  it("does not assign the same version to multiple migration files", () => {
    const versions = migrationFiles.map((file) => file.slice(0, 14));
    const duplicates = [...new Set(versions.filter((version, index) => versions.indexOf(version) !== index))];
    expect(duplicates).toEqual([]);
  });
});
