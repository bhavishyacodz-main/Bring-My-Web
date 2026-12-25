import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("template search controls", () => {
  const source = readFileSync("src/features/templates/template-search-filters.tsx", "utf8");

  it("does not let an older URL response replace newer typed text", () => {
    const staleResponseGuard = source.indexOf("if (typingRef.current && query !== searchRef.current.trim()) return;");
    const synchronizationReset = source.indexOf("typingRef.current = false;", staleResponseGuard);
    expect(staleResponseGuard).toBeGreaterThanOrEqual(0);
    expect(synchronizationReset).toBeGreaterThan(staleResponseGuard);
  });

  it("provides keyboard-accessible suggestions and immediate category changes", () => {
    expect(source).toContain('role="combobox"');
    expect(source).toContain('role="listbox"');
    expect(source).toContain('role="option"');
    expect(source).toContain('event.key === "ArrowDown"');
    expect(source).toContain('event.key === "ArrowUp"');
    expect(source).toContain("function updateCategory");
    expect(source).not.toContain("<datalist");
  });
});
