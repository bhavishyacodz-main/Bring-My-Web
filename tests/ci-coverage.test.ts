import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const releaseBranches = [
  "work/unified-studio-replacement",
  "feature/template-engine-v2",
  "perfection-started-0.1",
  "editing-plus-web-betterment",
];

describe("manual release verification coverage", () => {
  for (const [file, jobs] of [["verify.yml", 2], ["database-verify.yml", 1]] as const) {
    it(`${file} keeps the approved branches available without automatic runs`, () => {
      const workflow = read(`.github/workflows/${file}`);
      expect(workflow).toMatch(/^on:\s*\n  workflow_dispatch:\s*\n\npermissions:/m);
      expect(workflow.match(/github\.event_name == 'workflow_dispatch'/g)).toHaveLength(jobs);
      for (const branch of releaseBranches) {
        expect(workflow.split(`github.ref == 'refs/heads/${branch}'`).length - 1).toBe(jobs);
      }
      expect(workflow).toMatch(/^permissions:\n  contents: read$/m);
      expect(workflow.match(/ref: \$\{\{ github\.sha \}\}/g)).toHaveLength(jobs);
    });
  }

  it("runs the same database contracts in CI and the consolidated checker", () => {
    const scripts = JSON.parse(read("package.json")).scripts;
    const postgres = String(scripts["test:postgres"]).split(" && ").map((command) => {
      expect(command).toMatch(/^node [^\s]+\.mjs$/);
      return command.slice(5);
    });
    const core = Array.from(read("scripts/check-all.mjs").matchAll(/process\.execPath, \["([^"\n]+\.mjs)"\]\]/g), (match) => match[1]).filter((path) => /(?:\.|-)postgres\.mjs$/.test(path));
    expect(new Set(postgres).size).toBe(postgres.length);
    expect([...new Set(core)].sort()).toEqual([...postgres].sort());
    expect(postgres).toContain("tests/instant.postgres.mjs");
    expect(postgres).toContain("tests/studio-listing.postgres.mjs");
    for (const path of postgres) expect(() => read(path)).not.toThrow();
  });

  it("regenerates route types before running a full TypeScript check", () => {
    const scripts = JSON.parse(read("package.json")).scripts;
    expect(scripts.typecheck).toBe("next typegen && tsc --noEmit --incremental false");
  });
});

describe("historical migration guard", () => {
  it("accepts unchanged historical replacements and rejects new or modified drops", async () => {
    const { createHash } = await import("node:crypto");
    const { inspectMigrationHistory } = await import("../scripts/check-migration-history.mjs");
    const sql = "DROP POLICY IF EXISTS old ON public.sites;";
    const baseline = { "old.sql": createHash("sha256").update(sql).digest("hex") };
    expect(inspectMigrationHistory({ "old.sql": sql, "new.sql": "SELECT 1;" }, baseline)).toEqual([]);
    expect(inspectMigrationHistory({ "old.sql": sql + "\nSELECT 1;" }, baseline)).not.toEqual([]);
    expect(inspectMigrationHistory({ "old.sql": sql, "new.sql": "DROP FUNCTION public.f();" }, baseline)).not.toEqual([]);
    expect(inspectMigrationHistory({ "old.sql": sql, "new.sql": "DROP TABLE public.sites;" }, baseline)).not.toEqual([]);
    expect(inspectMigrationHistory({ "old.sql": sql, "new.sql": "ALTER TABLE public.sites\nDROP COLUMN name;" }, baseline)).not.toEqual([]);
    expect(inspectMigrationHistory({ "new.sql": "SELECT 1;" }, baseline)).not.toEqual([]);
  });
});
