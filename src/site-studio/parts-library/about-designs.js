export const ABOUT_DESIGNS = Object.freeze([
  { id: "split", name: "Story beside image", description: "A balanced two-column story with image beside the copy.", category: "Balanced" },
  { id: "image-first", name: "Image-led story", description: "Lead with the business image, then the story.", category: "Visual" },
  { id: "centered", name: "Centered story", description: "A focused, centered introduction with highlights below.", category: "Editorial" },
  { id: "card", name: "Framed story card", description: "A soft framed panel for a clear, compact introduction.", category: "Framed" },
  { id: "wide", name: "Wide image feature", description: "A wide image feature with the story underneath.", category: "Visual" },
  { id: "minimal", name: "Text first", description: "A clean text-led layout with no large image area.", category: "Minimal" }
]);

/** Change only the About layout; preserve every customer-authored field and asset ID. */
export function applyAboutDesign(section, designId) {
  const design = ABOUT_DESIGNS.find((item) => item.id === designId);
  if (!section || section.type !== "about") throw new TypeError("Choose the existing About section.");
  if (!design) throw new TypeError("Choose a registered About design.");
  return { ...section, props: { ...(section.props || {}), layoutVariant: design.id } };
}
