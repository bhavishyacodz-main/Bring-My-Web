/**
 * Safe immutable section operations shared by Site Studio template editors.
 *
 * Section defaults come from the package's validated starter document rather
 * than manifest.defaultProps (which is not a required manifest contract).
 * Required sections cannot be removed or hidden; singleton sections cannot
 * be duplicated. Existing section order is preserved when adding a section.
 */
const SAFE_SECTION_ID = /^[a-z0-9_-]{1,40}$/;
const DEFAULT_FIXED_TRAILING_TYPES = ["footer"];

const cloneJson = (value) => JSON.parse(JSON.stringify(value));

function findDefinition(manifest, sectionType) {
  return Array.isArray(manifest?.sections)
    ? manifest.sections.find((definition) => definition?.type === sectionType) || null
    : null;
}

function findStarterSection(defaultDocument, sectionType) {
  return Array.isArray(defaultDocument?.sections)
    ? defaultDocument.sections.find((section) => section?.type === sectionType) || null
    : null;
}

export function getSiteSectionManagementState(sections, sectionType, manifest, defaultDocument) {
  const current = Array.isArray(sections) ? sections : [];
  const definition = findDefinition(manifest, sectionType);
  const starter = findStarterSection(defaultDocument, sectionType);
  const existing = current.find((section) => section?.type === sectionType) || null;
  const singleton = definition?.singleton !== false;
  const canAdd = Boolean(definition && starter && (!singleton || !existing));
  const canRemove = Boolean(existing && definition && definition.required !== true);
  const canChangeVisibility = Boolean(existing && definition && definition.required !== true);
  return { exists: Boolean(existing), canAdd, canRemove, canChangeVisibility, required: definition?.required === true };
}

export function addSiteSection(sections, sectionType, manifest, defaultDocument, sectionId, fixedTrailingTypes = DEFAULT_FIXED_TRAILING_TYPES) {
  if (!Array.isArray(sections) || !SAFE_SECTION_ID.test(sectionId || "")) return sections;
  const state = getSiteSectionManagementState(sections, sectionType, manifest, defaultDocument);
  if (!state.canAdd || sections.some((section) => section?.id === sectionId)) return sections;
  const starter = findStarterSection(defaultDocument, sectionType);
  const added = { ...cloneJson(starter), id: sectionId, enabled: true };
  const trailingIndex = sections.findIndex((section) => fixedTrailingTypes.includes(section?.type));
  const insertionIndex = trailingIndex < 0 ? sections.length : trailingIndex;
  return [...sections.slice(0, insertionIndex), added, ...sections.slice(insertionIndex)];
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
