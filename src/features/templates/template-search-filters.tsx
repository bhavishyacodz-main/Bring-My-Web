"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function TemplateSearchFilters({
  query,
  category,
  draftName,
  draftTemplate,
  categories,
  suggestions,
}: {
  query: string;
  category?: string;
  draftName?: string;
  draftTemplate?: string;
  categories: readonly string[];
  suggestions: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.toString();
  const [search, setSearch] = useState(query);
  const [updating, setUpdating] = useState(false);
  const searchRef = useRef(query);
  const typingRef = useRef(false);

  useEffect(() => {
    if (typingRef.current && query !== searchRef.current.trim()) return;
    searchRef.current = query;
    setSearch(query);
    setUpdating(false);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(current);
      const normalized = search.trim();
      if (normalized) params.set("q", normalized);
      else params.delete("q");
      const next = params.toString();
      if (next !== current) {
        setUpdating(true);
        router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
      } else {
        setUpdating(false);
        typingRef.current = false;
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search, current, pathname, router]);

  function updateCategory(nextCategory: string) {
    const params = new URLSearchParams(current);
    if (nextCategory) params.set("category", nextCategory);
    else params.delete("category");
    const normalized = search.trim();
    if (normalized) params.set("q", normalized);
    else params.delete("q");
    const next = params.toString();
    setUpdating(true);
    router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
  }

  const clearHref = "/templates" + (draftName || draftTemplate
    ? "?" + new URLSearchParams({
      ...(draftName ? { draftName } : {}),
      ...(draftTemplate ? { draftTemplate } : {}),
    }).toString()
    : "");

  return (
    <div className="customer-catalogue-filters" role="search">
      <label>
        <span>Search templates</span>
        <input
          type="search"
          name="q"
          maxLength={80}
          list="customer-template-search-suggestions"
          placeholder="Search by business type or feature"
          value={search}
          onChange={(event) => {
            typingRef.current = true;
            searchRef.current = event.target.value;
            setSearch(event.target.value);
          }}
        />
        <datalist id="customer-template-search-suggestions">
          {suggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
        </datalist>
      </label>
      <label>
        <span>Category</span>
        <select value={category ?? ""} onChange={(event) => updateCategory(event.target.value)}>
          <option value="">All categories</option>
          {categories.map((item) => <option key={item} value={item}>{item === "education" ? "Education" : item[0].toUpperCase() + item.slice(1)}</option>)}
        </select>
      </label>
      {draftName ? <input type="hidden" name="draftName" value={draftName} /> : null}
      {draftTemplate ? <input type="hidden" name="draftTemplate" value={draftTemplate} /> : null}
      <span className="customer-catalogue-search-status" role="status" aria-live="polite">{updating ? "Updating results…" : " "}</span>
      {(query || category || search.trim()) ? <Link className="secondary-button" href={clearHref}>Clear filters</Link> : null}
    </div>
  );
}
