import { describe, expect, it } from "vitest";
import {
  MAX_SITE_DRAFT_BYTES,
  SITE_DRAFT_WARNING_BYTES,
  measureSiteDraftBytes,
} from "@/features/sites/draft-size";

describe("site draft size contract", () => {
  it("measures UTF-8 JSON bytes rather than JavaScript character count", () => {
    expect(measureSiteDraftBytes({ title: "café" })).toBe(new TextEncoder().encode(JSON.stringify({ title: "café" })).byteLength);
  });

  it("shares the one-megabyte server limit and earlier warning threshold", () => {
    expect(MAX_SITE_DRAFT_BYTES).toBe(1_000_000);
    expect(SITE_DRAFT_WARNING_BYTES).toBeLessThan(MAX_SITE_DRAFT_BYTES);
  });

  it("rejects values that cannot be serialized as JSON", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(measureSiteDraftBytes(circular)).toBeNull();
    expect(measureSiteDraftBytes(undefined)).toBeNull();
  });
});
