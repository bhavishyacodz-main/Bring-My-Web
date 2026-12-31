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
it("guards menu actions, delivery options, prices and profile styles", () => {
  const food = samples.find((x) => x.base === "product-catalogue")!;
  const menu = parsePackage(food).menu!;
  for (const patch of [
    { delivery: false, table: false },
    { items: [{ ...menu.items[0], price: -50 }] },
    { items: [] },
    { redirect: "https://example.com" },
  ])
    expect(() =>
      parsePackage({ ...food, menu: { ...menu, ...patch } }),
    ).toThrow();
  const cv = parsePackage(samples.find((x) => x.base === "interactive-resume"));
  expect(() =>
    parsePackage({ ...cv, profile: { ...cv.profile, accent: "url(test)" } }),
  ).toThrow();
  expect(seed(cv).sections[0].props.contact).toBe("");
  expect(cv.profile?.sections.length).toBe(4);
});
import { convertResume } from "@/features/designs/resume-import";
it("adapts Resume Studio JSON without copying private contact fields or hidden sections", () => {
  const cv = convertResume({
    personal: {
      fullName: "Sample",
      email: "hidden@example.com",
      phone: "12345",
      photo: "data:image",
    },
    summary: "LCP < 2s",
    settings: {
      template: "tech-bold",
      accent: "#334455",
      density: "compact",
      showProjects: false,
    },
    experience: [],
    education: [],
    projects: [{ name: "Secret" }],
    certifications: [],
  });
  expect(cv.profile?.compact).toBe(true);
  expect(JSON.stringify(cv)).not.toMatch(
    /hidden@example|12345|data:image|Secret/,
  );
  expect(cv.content[2]).toContain("less than");
});
