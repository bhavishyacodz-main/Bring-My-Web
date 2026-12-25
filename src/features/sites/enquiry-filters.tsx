"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type SiteOption = { id: string; name: string };

export function EnquiryFilters({ sites, query, site, sort }: {
  sites: SiteOption[]; query: string; site: string; sort: "newest" | "oldest";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(query);
  const current = searchParams.toString();

  useEffect(() => { setSearch(query); }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(current);
      if (search.trim()) params.set("q", search.trim());
      else params.delete("q");
      params.delete("page");
      const next = params.toString();
      if (next !== current) router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search, current, pathname, router]);

  function update(key: "site" | "sort", value: string) {
    const params = new URLSearchParams(current);
    if (search.trim()) params.set("q", search.trim());
    else params.delete("q");
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    const next = params.toString();
    router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
  }

  function clear() {
    setSearch("");
    router.replace(pathname, { scroll: false });
  }

  return (
    <div className="bmw-enquiries-toolbar">
      <label className="bmw-enquiries-search">Search enquiries
        <input type="search" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email, phone or message" />
      </label>
      <label>Website
        <select value={site} onChange={(event) => update("site", event.target.value)}>
          <option value="">All websites</option>
          {sites.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>Sort
        <select value={sort} onChange={(event) => update("sort", event.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </label>
      {search || site || sort !== "newest" ? <button type="button" className="sites-secondary-button" onClick={clear}>Clear filters</button> : null}
    </div>
  );
}
