export const HERO_DESIGNS = Object.freeze([
  { id: "split", name: "Split image", description: "Text and image side by side.", category: "Balanced" },
  { id: "centered", name: "Centered showcase", description: "Centered message with a wide image below.", category: "Bold" },
  { id: "contained", name: "Clean framed", description: "A neat, contained layout with a subtle border.", category: "Minimal" },
  { id: "image-left", name: "Image first", description: "Lead with the image, then place your message beside it.", category: "Visual" },
  { id: "full-bleed", name: "Full image backdrop", description: "A wide image backdrop with readable text overlay.", category: "Bold" },
  { id: "minimal", name: "Text focused", description: "A spacious headline and message without a large image.", category: "Minimal" },
  { id: "banner", name: "Compact banner", description: "A shorter introduction with a supporting image.", category: "Compact" }
]);

/** Change only the hero layout; all customer-authored content and asset IDs remain intact. */
export function applyHeroDesign(section, designId) {
  const design = HERO_DESIGNS.find((item) => item.id === designId);
  if (!section || section.type !== "hero") throw new TypeError("Choose the existing hero section.");
  if (!design) throw new TypeError("Choose a registered hero design.");
  return {
    ...section,
    props: {
      ...(section.props || {}),
      layoutVariant: design.id
    }
  };
}
