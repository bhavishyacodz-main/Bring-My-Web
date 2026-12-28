// Next may stream an error or not-found page with a 200 response.
export function matchesPublishedSite(page: Document | null, siteId: string): boolean {
  const shell = page?.querySelector<HTMLElement>(".published-site-shell");
  const version = Number(shell?.dataset.publicationVersion);
  return shell?.dataset.siteId === siteId && Number.isSafeInteger(version) && version > 0 &&
    !page?.querySelector(".published-template-unavailable");
}

export async function checkPublishedSite(target: URL, siteId: string, signal: AbortSignal) {
  const response = await fetch(target, {
    credentials: "omit", redirect: "error", cache: "no-store", signal,
    headers: { Accept: "text/html" },
  });
  if (response.status === 404 || response.status === 410) return "offline";
  if (response.status !== 200 || !response.headers.get("content-type")?.toLowerCase().includes("text/html")) return "unavailable";
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  if (page.querySelector(".published-template-unavailable")) return "offline";
  return matchesPublishedSite(page, siteId) ? "live" : "unavailable";
}
