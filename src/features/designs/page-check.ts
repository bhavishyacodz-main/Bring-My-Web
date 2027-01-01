import { inspectLayout } from "./layout";
import { packageLayouts, type Package } from "./package";

/** Include indirect links and avoid looping through cyclic navigation. */
export function unreachablePages(spec: Package) {
  const pages = packageLayouts(spec);
  if (pages.length < 2) return [];
  const reachable = new Set(["home"]);
  for (const slug of reachable) {
    const page = pages.find(item => item.slug === slug);
    if (!page) continue;
    for (const link of inspectLayout(page.layout).links) {
      if (link.page) reachable.add(link.page);
    }
  }
  return pages.filter(page => !reachable.has(page.slug)).map(page => page.title);
}
