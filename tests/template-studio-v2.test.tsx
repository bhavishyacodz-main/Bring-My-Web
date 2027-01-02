import { expect, it } from "vitest";
import { contentCheck } from "@/features/designs/content-check";
import {
  buildPrompt,
  initialBrief,
  levels,
} from "@/features/designs/template-brief";
import {
  cleanSource,
  importReport,
  shellSource,
} from "@/features/designs/import-report";
import { sdkPrompt } from "@/features/designs/sdk-prompt";

it("keeps original page and field indexes when skipping optional fields", () => {
  const result = contentCheck([
    {
      slug: "home",
      title: "Home",
      fields: [{ tag: "p", required: true, text: "OK" }],
    },
    {
      slug: "next",
      title: "Next",
      fields: [{ tag: "p" }, { tag: "p", text: " ", required: true }],
    },
  ]);
  expect(result).toMatchObject({
    total: 2,
    filled: 1,
    missing: [{ index: 1, page: { slug: "next" } }],
  });
});

it("locates broken JSON inside fenced source without adding source to repair instructions", () => {
  const raw = '  ```json\n{"message":"private"\n]\n```';
  const error = new SyntaxError(
    "Expected comma at position " + cleanSource(raw).indexOf("]"),
  );
  const result = importReport(raw, error);
  expect(result.at).toBe(raw.indexOf("]"));
  expect(result.location).toBe("Line 3, column 1");
  expect(result.repair).not.toContain("private");
  expect(importReport(raw, new Error("Invalid layout")).at).toBeUndefined();
});

it("identifies framework dependencies without treating standard HTML as a shell", () => {
  expect(shellSource("<div>/_next/static/chunks/a.js</div>")).toBe(false);
  expect(
    shellSource(
      '<script src="/_next/static/chunks/a.js"></script>self.__next_f',
    ),
  ).toBe(true);
});

it("separates planning from SDK generation at every level", () => {
  levels.forEach((_, level) => {
    const output = buildPrompt({
      ...initialBrief,
      level,
      brief: "Test brief",
      finish: "Luxury",
    });
    expect(output).toContain("Test brief");
    expect(output).toContain("Luxury");
    if (level < 5) expect(output).toContain(sdkPrompt);
    else {
      expect(output).toContain("technical plan");
      expect(output).not.toContain(sdkPrompt);
    }
  });
});
