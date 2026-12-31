import { expect, it } from "vitest";
import { parsePackage, seed, snapshot } from "@/features/designs/package";
import { samples } from "@/features/designs/examples";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import { designFor, instantPackage } from "@/features/templates/instant/model";
for (const example of samples) {
  it("seeds a valid editable " + example.base + " document", () => {
    const p = parsePackage(example),
      doc = seed(p);
    expect(
      validateTemplateDocument(doc, instantPackage(designFor(p.base)!)),
    ).toMatchObject({ valid: true });
    expect(snapshot(doc, p.base)?.theme).toEqual(p.theme);
    expect(snapshot(doc, "unknown")).toBeUndefined();
    expect(doc.sections[0].props.body).toBe(p.content[2]);
  });
}
it("rejects unsupported or malformed imports", () => {
  for (const patch of [
    { script: "test" },
    { base: "unknown" },
    { theme: "constructor" },
    { name: "<b>" },
    { questions: [{ type: "select", label: "Team", required: true }] },
    { content: [""] },
    { questions: Array(6).fill({ type: "text", required: true, label: "A" }) },
  ]) {
    expect(() => parsePackage({ ...samples[2], ...patch })).toThrow();
  }
});
