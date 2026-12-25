"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type SiteOption = { id: string; name: string; template_id?: string };

export function EnquiryFilters({ sites, query, site, sort }: {
  sites: SiteOption[]; query: string; site: string; sort: "newest" | "oldest";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(query);
  const [pendingParams, setPendingParams] = useState<string | null>(null);
  const current = searchParams.toString();
  const currentQuery = searchParams.get("q") ?? "";
  const committedQuery = useRef(query);
  const searchTimer = useRef<number | null>(null);
  const effectivePending = pendingParams === current ? null : pendingParams;

  useEffect(() => {
    if (query !== committedQuery.current) {
      committedQuery.current = query;
      setSearch(query);
    }
  }, [query]);

  useEffect(() => {
    const nextQuery = search.trim();
    if (nextQuery === currentQuery) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(effectivePending ?? current);
      if (nextQuery) params.set("q", nextQuery);
      else params.delete("q");
      params.delete("after");
    params.delete("before");
      const next = params.toString();
      setPendingParams(next);
      router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
    }, 500);
    searchTimer.current = timer;
    return () => { window.clearTimeout(timer); if (searchTimer.current === timer) searchTimer.current = null; };
  }, [search, current, currentQuery, pathname, router, effectivePending]);

  const updating = pendingParams !== null && pendingParams !== current;

  function navigate(params: URLSearchParams) {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    const next = params.toString();
    if (next === current) { setPendingParams(null); return; }
    setPendingParams(next);
    router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
  }

  function update(key: "site" | "sort", value: string) {
    const params = new URLSearchParams(pendingParams ?? current);
    const nextQuery = search.trim();
    if (nextQuery) params.set("q", nextQuery);
    else params.delete("q");
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("after");
    params.delete("before");
    navigate(params);
  }

  function clear() {
    setSearch("");
    navigate(new URLSearchParams());
  }

  const hasFilters = Boolean(search.trim() || site || sort !== "newest" || searchParams.get("status"));
  return (
    <div className="bmw-enquiries-toolbar" aria-busy={updating}>
      <label className="bmw-enquiries-search">Search enquiries
        <input type="search" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email, phone or message" />
      </label>
      <label>Website
        <select value={effectivePending !== null ? new URLSearchParams(effectivePending).get("site") ?? "" : site} onChange={(event) => update("site", event.target.value)}>
          <option value="">All websites</option>
          {sites.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>Sort
        <select value={effectivePending !== null ? new URLSearchParams(effectivePending).get("sort") ?? "newest" : sort} onChange={(event) => update("sort", event.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </label>
      {hasFilters ? <button type="button" className="sites-secondary-button" onClick={clear}>Reset filters</button> : null}
      {updating ? <span role="status" aria-live="polite">Updating results…</span> : null}
    </div>
  );
}
