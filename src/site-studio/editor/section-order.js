/**
 * Reorder only package-approved content sections. Fixed shell sections such as
 * header/footer stay in place, and the caller's document remains immutable.
 */
export function moveSiteSection(sections, sectionId, direction, orderableTypes = []) {
  if (!Array.isArray(sections) || !["up", "down"].includes(direction)) return sections;
  const orderableIndexes = sections
    .map((section, index) => orderableTypes.includes(section?.type) ? index : -1)
    .filter((index) => index >= 0);
  const currentPosition = orderableIndexes.findIndex((index) => sections[index]?.id === sectionId);
  if (currentPosition < 0) return sections;
  const nextPosition = currentPosition + (direction === "up" ? -1 : 1);
  if (nextPosition < 0 || nextPosition >= orderableIndexes.length) return sections;
  const next = sections.slice();
  const currentIndex = orderableIndexes[currentPosition];
  const targetIndex = orderableIndexes[nextPosition];
  [next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]];
  return next;
}

export function getSiteSectionOrderState(sections, sectionId, orderableTypes = []) {
  const orderable = (Array.isArray(sections) ? sections : [])
    .filter((section) => orderableTypes.includes(section?.type));
  const index = orderable.findIndex((section) => section?.id === sectionId);
  return {
    canMoveUp: index > 0,
    canMoveDown: index >= 0 && index < orderable.length - 1
  };
}
