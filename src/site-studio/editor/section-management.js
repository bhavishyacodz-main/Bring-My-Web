/**
 * Safe immutable section operations shared by Site Studio template editors.
 *
 * Section defaults come from the package's validated starter document rather
 * than manifest.defaultProps (which is not a required manifest contract).
 * Required sections cannot be removed or hidden; singleton sections cannot
 * be duplicated. Existing section order is preserved when adding a section.
 */
function findDefinition(manifest, sectionType) {
  return Array.isArray(manifest?.sections)
    ? manifest.sections.find((definition) => definition?.type === sectionType) || null
    : null;
}

export function removeSiteSection(sections, sectionId, manifest) {
  if (!Array.isArray(sections)) return sections;
  const target = sections.find((section) => section?.id === sectionId);
  const definition = target && findDefinition(manifest, target.type);
  if (!target || !definition || definition.required === true) return sections;
  return sections.filter((section) => section?.id !== sectionId);
}

export function setSiteSectionVisibility(sections, sectionId, visible, manifest) {
  if (!Array.isArray(sections) || typeof visible !== "boolean") return sections;
  const target = sections.find((section) => section?.id === sectionId);
  const definition = target && findDefinition(manifest, target.type);
  if (!target || !definition || definition.required === true) return sections;
  return sections.map((section) => section.id === sectionId ? { ...section, enabled: visible } : section);
}
