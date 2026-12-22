import { describe, expect, it } from "vitest";
import { clearBioRecovery, readBioRecovery, writeBioRecovery } from "@/site-studio/packages/bio-studio/draft-recovery.js";

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe("BioStudio tab recovery", () => {
  it("recognizes an unchanged document even when JSON object key order differs", () => {
    const value = storage();
    writeBioRecovery(value, "scope", 4, { site: { title: "Example", tagline: "A" } });
    expect(readBioRecovery(value, "scope", 4, { site: { tagline: "A", title: "Example" } }).status).toBe("none");
    expect(value.getItem("scope")).toBeNull();
  });

  it("keeps recovery scoped to the exact saved revision", () => {
    const value = storage();
    writeBioRecovery(value, "scope", 4, { site: { title: "Unsaved" } });
    expect(readBioRecovery(value, "scope", 5, { site: { title: "Saved" } }).status).toBe("conflict");
  });

  it("clears a tab recovery copy after a confirmed save", () => {
    const value = storage();
    writeBioRecovery(value, "scope", 4, { site: { title: "Unsaved" } });
    expect(clearBioRecovery(value, "scope")).toBe(true);
    expect(readBioRecovery(value, "scope", 5, { site: { title: "Saved" } }).status).toBe("none");
  });
});
