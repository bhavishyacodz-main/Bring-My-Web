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
  const [updating, setUpdating] = useState(false);
  const current = searchParams.toString();
  const currentQuery = searchParams.get("q") ?? "";
  const committedQuery = useRef(query);
  const pendingParams = useRef<string | null>(null);

  useEffect(() => {
    if (query !== committedQuery.current) {
      committedQuery.current = query;
      setSearch(query);
    }
  }, [query]);

  useEffect(() => {
    if (pendingParams.current === current) pendingParams.current = null;
  }, [current]);

  useEffect(() => {
    const nextQuery = search.trim();
    if (nextQuery === currentQuery) {
      setUpdating(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(pendingParams.current ?? current);
      if (nextQuery) params.set("q", nextQuery);
      else params.delete("q");
      params.delete("after");
      params.delete("before");
      const next = params.toString();
      pendingParams.current = next;
      setUpdating(true);
      router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [search, current, currentQuery, pathname, router]);

  function navigate(params: URLSearchParams) {
    const next = params.toString();
    pendingParams.current = next;
    setUpdating(true);
    router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
  }

  function update(key: "site" | "sort", value: string) {
    const params = new URLSearchParams(pendingParams.current ?? current);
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
        <select value={site} onChange={(event) => update("site", event.target.value)}>
          <option value="">All websites</option>
          {sites.map((item) => <option key={item.id} value={item.id}>{item.name}{item.template_id ? ` · ${item.template_id}` : ""}</option>)}
        </select>
      </label>
      <label>Sort
        <select value={sort} onChange={(event) => update("sort", event.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </label>
      {hasFilters ? <button type="button" className="sites-secondary-button" onClick={clear}>Reset filters</button> : null}
      {updating ? <span role="status" aria-live="polite">Updating results…</span> : null}
    </div>
  );
}
