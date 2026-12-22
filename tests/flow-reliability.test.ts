import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { clearFlowContext, readFlowContext, writeFlowContext } from "@/site-studio/editor/flow-reliability.js";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

const document = { sections: [{ id: "hero", type: "hero" }, { id: "contact", type: "contact" }] };

describe("editor navigation recovery context", () => {
  it("clears only the explicitly discarded website's navigation context", () => {
    const storage = memoryStorage();
    writeFlowContext(storage, "site-a", { device: "mobile", section: "hero", panel: "hub", scroll: 240 }, document);
    writeFlowContext(storage, "site-b", { device: "desktop", section: "contact", panel: "settings", scroll: 0 }, document);

    expect(clearFlowContext(storage, "site-a")).toBe(true);
    expect(readFlowContext(storage, "site-a", document)).toBeNull();
    expect(readFlowContext(storage, "site-b", document)).toEqual({
      device: "desktop", section: "contact", panel: "settings", scroll: 0,
    });
  });

  it("treats an empty recovery scope as a safe no-op", () => {
    expect(clearFlowContext(memoryStorage(), "")).toBe(true);
  });
});

it("preserves tablet preview mode when restoring navigation context", () => {
  const storage = memoryStorage();
  writeFlowContext(storage, "site-tablet", { device: "tablet", section: "hero", panel: "hub", scroll: 120 }, document);
  expect(readFlowContext(storage, "site-tablet", document)).toEqual({
    device: "tablet", section: "hero", panel: "hub", scroll: 120,
  });
});

it("warns before leaving the editor whenever saves, uploads or edits remain unconfirmed", () => {
  const source = readFileSync(new URL("../src/site-studio/editor/EasyEditingTemplateEditor.jsx", import.meta.url), "utf8");
  expect(source).toContain("if(!setupEnabled||(!uploading&&!saving&&!isDirty))return;");
  expect(source).toContain("window.addEventListener(\"beforeunload\",warn)");
});
