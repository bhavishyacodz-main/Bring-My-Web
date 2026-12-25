"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function TemplateSearchFilters({
  query,
  category,
  draftName,
  draftTemplate,
  suggestions,
}: {
  query: string;
  category?: string;
  draftName?: string;
  draftTemplate?: string;
  suggestions: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.toString();
  const [search, setSearch] = useState(query);

  useEffect(() => setSearch(query), [query]);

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

  const clearHref = "/templates" + (draftName || draftTemplate
    ? "?" + new URLSearchParams({
      ...(draftName ? { draftName } : {}),
      ...(draftTemplate ? { draftTemplate } : {}),
    }).toString()
    : "");

  return (
    <form className="customer-catalogue-filters" action="/templates" method="get" role="search">
      <label>
        <span>Search templates</span>
        <input
          type="search"
          name="q"
          maxLength={80}
          list="customer-template-search-suggestions"
          placeholder="Search by business type or feature"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <datalist id="customer-template-search-suggestions">
          {suggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
        </datalist>
      </label>
      <label>
        <span>Category</span>
        <select name="category" defaultValue={category ?? ""}>
          <option value="">All categories</option>
          <option value="business">Business</option>
          <option value="education">Education</option>
        </select>
      </label>
      {draftName ? <input type="hidden" name="draftName" value={draftName} /> : null}
      {draftTemplate ? <input type="hidden" name="draftTemplate" value={draftTemplate} /> : null}
      <button className="primary-button" type="submit">Search</button>
      {(query || category) ? <Link className="secondary-button" href={clearHref}>Clear filters</Link> : null}
    </form>
  );
}
