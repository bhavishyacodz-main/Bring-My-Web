import type { Block } from "./layout";
export const storyLimits = {
  cover: [3, 3],
  letter: [3, 3],
  bubbles: [2, 10],
  scratch: [2, 2],
  coupons: [2, 9],
  certificate: [2, 2],
} as const;
export function validateStory(root: Block) {
  const stages = root.children;
  if (
    !Array.isArray(stages) ||
    !stages.length ||
    stages.length > 6 ||
    Object.keys(root).some((k) => !["tag", "children"].includes(k))
  )
    throw Error("A story needs 1–6 stages.");
  const seen = new Set<string>();
  for (const stage of stages) {
    const kind = stage?.label;
    if (
      stage?.tag !== "section" ||
      !kind ||
      !Object.hasOwn(storyLimits, kind) ||
      seen.has(kind) ||
      Object.keys(stage).some((k) => !["tag", "label", "children"].includes(k))
    )
      throw Error("Use distinct supported story sections.");
    seen.add(kind);
    const [min, max] = storyLimits[kind as keyof typeof storyLimits];
    const items = stage.children;
    if (
      !Array.isArray(items) ||
      items.length < min ||
      items.length > max ||
      items.some(
        (f) =>
          f?.tag !== "p" ||
          typeof f.text !== "string" ||
          f.children !== undefined ||
          f.editable === false,
      )
    )
      throw Error("Invalid story text fields for " + kind);
  }
}
