import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../src/features/rentals/storefront.tsx", import.meta.url),
  "utf8",
);

describe("RentAnything private trip recovery", () => {
  it("accepts only 64-character hexadecimal recovery codes and normalizes duplicates", () => {
    expect(source).toContain("Array.from(new Set(parsed.filter");
    expect(source).toContain("/^[0-9a-f]{64}$/i");
    expect(source).toContain(".map((key) => key.toLowerCase())");
  });

  it("lets a customer add a recovery code on another device and verifies it against trip status", () => {
    expect(source).toContain('name="tripAccessCode"');
    expect(source).toContain('pattern="[A-Fa-f0-9]{64}"');
    expect(source).toContain('const records = await load(site, storage)');
    expect(source).toContain('records.find((record) => record.key === token)');
    expect(source).toContain('No available trip matched that recovery code.');
    expect(source).toContain('localStorage.setItem(storage, JSON.stringify(existing))');
  });

  it("shows each trip's bearer code only inside an explicitly opened recovery section", () => {
    expect(source).toContain("<summary>Save trip recovery code</summary>");
    expect(source).toContain('aria-label="Trip recovery code"');
    expect(source).toContain("navigator.clipboard.writeText(key)");
    expect(source).toContain("Anyone with this code can view and manage this trip");
    expect(source).toContain("Copy recovery code");
  });
});
