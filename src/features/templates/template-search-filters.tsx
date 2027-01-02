"use client";

import {groups,topics,isTopic} from "../designs/categories";
import { Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function TemplateSearchFilters({
  query,
  category,
  feature,
  features,
  draftName,
  draftTemplate,
  categories, counts,
  suggestions,
}: {
  query: string;
  category?: string;
  feature?: string;
  features: readonly { value: string; label: string }[];
  draftName?: string;
  draftTemplate?: string;
  counts?:Record<string,number>;
  categories: readonly string[];
  suggestions: string[];
}) {
  const router = useRouter();
  const filters = useRef<HTMLDetailsElement>(null);
  const suggestionsId = useId();
  const searchInputId = useId();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.toString();
  const [search, setSearch] = useState(query);
  const [updating, setUpdating] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const searchRef = useRef(query);
  const typingRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  function cancelPendingSearch() {
    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    debounceRef.current = null;
  }
  const matchingSuggestions = suggestions
    .filter((item) => item.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .slice(0, 6);

  function chooseSuggestion(value: string) {
    typingRef.current = true;
    searchRef.current = value;
    setSearch(value);
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
  }

  useEffect(() => {
    if (typingRef.current && query !== searchRef.current.trim()) return;
    typingRef.current = false;
    searchRef.current = query;
    setSearch(query);
    setUpdating(false);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      debounceRef.current = null;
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
    debounceRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (debounceRef.current === timer) debounceRef.current = null;
    };
  }, [search, current, pathname, router]);

  function updateCategory(nextCategory: string) {
    if (filters.current) filters.current.open = false;
    cancelPendingSearch();
    const params = new URLSearchParams(current);
    if (nextCategory) params.set("category", nextCategory);
    else params.delete("category");
    const normalized = search.trim();
    if (normalized) params.set("q", normalized);
    else params.delete("q");
    const next = params.toString();
    if (next === current) { setUpdating(false); return; }
    setUpdating(true);
    router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
  }

  function updateFeature(nextFeature: string) {
    if (filters.current) filters.current.open = false;
    cancelPendingSearch();
    const params = new URLSearchParams(current);
    if (nextFeature) params.set("feature", nextFeature);
    else params.delete("feature");
    const normalized = search.trim();
    if (normalized) params.set("q", normalized);
    else params.delete("q");
    const next = params.toString();
    if (next !== current) {
      setUpdating(true);
      router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    cancelPendingSearch();
    setSuggestionsOpen(false);
    const params = new URLSearchParams(current);
    const normalized = search.trim();
    if (normalized) params.set("q", normalized);
    else params.delete("q");
    const next = params.toString();
    if (next === current) { setUpdating(false); typingRef.current = false; return; }
    setUpdating(true);
    typingRef.current = false;
    router.replace(next ? pathname + "?" + next : pathname, { scroll: false });
  }

  const clearHref = "/templates" + (draftName || draftTemplate
    ? "?" + new URLSearchParams({
      ...(draftName ? { draftName } : {}),
      ...(draftTemplate ? { draftTemplate } : {}),
    }).toString()
    : "");

  return (
    <form className="market-search" role="search" onSubmit={submitSearch}>
      <div className="market-field">
        <label htmlFor={searchInputId}>Search templates</label>
        <div style={{ position: "relative" }}>
          <input
            id={searchInputId}
            type="search"
            name="q"
            maxLength={80}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestionsOpen && matchingSuggestions.length > 0}
            aria-controls={suggestionsId}
            aria-activedescendant={suggestionsOpen && activeSuggestion >= 0 && activeSuggestion < matchingSuggestions.length ? suggestionsId + "-option-" + activeSuggestion : undefined}
            placeholder="Search templates"
            value={search}
            onFocus={() => setSuggestionsOpen(true)}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (!(nextTarget instanceof Node) || !event.currentTarget.parentElement?.contains(nextTarget)) {
                setSuggestionsOpen(false);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setSuggestionsOpen(false);
                return;
              }
              if (!suggestionsOpen || matchingSuggestions.length === 0) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveSuggestion((index) => (index + 1) % matchingSuggestions.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveSuggestion((index) => index <= 0 ? matchingSuggestions.length - 1 : index - 1);
              } else if (event.key === "Enter" && matchingSuggestions[activeSuggestion]) {
                event.preventDefault();
                chooseSuggestion(matchingSuggestions[activeSuggestion]);
              }
            }}
            onChange={(event) => {
              typingRef.current = true;
              searchRef.current = event.target.value;
              setSearch(event.target.value);
              setActiveSuggestion(-1);
              setSuggestionsOpen(true);
            }}
          />
          {suggestionsOpen && matchingSuggestions.length ? (
            <div id={suggestionsId} role="listbox" aria-label="Template search suggestions"
              style={{ position: "absolute", zIndex: 20, inset: "calc(100% + 4px) 0 auto", display: "grid", maxHeight: "min(40dvh, 320px)", overflowY: "auto", gap: 2, padding: 6, border: "1px solid var(--border)", borderRadius: 10, background: "var(--surface)", boxShadow: "0 12px 28px rgb(15 23 42 / 18%)" }}>
              {matchingSuggestions.map((suggestion, index) => (
                <button id={suggestionsId + "-option-" + index} key={suggestion} type="button" role="option"
                  aria-selected={activeSuggestion === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseSuggestion(suggestion)}
                  style={{ border: 0, borderRadius: 7, minHeight: 44, padding: "9px 10px", textAlign: "left", background: activeSuggestion === index ? "var(--surface-muted)" : "transparent", color: "var(--text)", cursor: "pointer" }}>
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <button className="market-submit" type="submit" aria-label="Search templates"><Search size={20} aria-hidden="true"/></button>
      <details className="market-filters" ref={filters} onKeyDown={event => { if (event.key === "Escape" && filters.current) { filters.current.open = false; filters.current.querySelector("summary")?.focus(); } }}>
        <summary><SlidersHorizontal size={17} aria-hidden="true"/> Filters{feature || isTopic(category) ? " •" : ""}</summary>
        <div>
      {features.length ? <label className="customer-catalogue-feature-filter">
        <span>Feature</span>
        <select name="feature" value={feature ?? ""} onChange={(event) => updateFeature(event.target.value)}>
          <option value="">Any feature</option>
          {features.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label> : null}
      <label>
        <span>Category</span>
        <select name="category" value={category ?? ""} onChange={(event) => updateCategory(event.target.value)}>
          <option value="">All categories</option>
          {Object.entries(groups).map(([key,name])=><optgroup key={key} label={name}><option value={key}>All {name.toLowerCase()}</option>{categories.map(item=>isTopic(item)&&topics[item][0]===key?<option key={item} value={item}>{topics[item][1]}</option>:null)}</optgroup>)}
        </select>
      </label>
        </div>
      </details>
      <div className="market-tabs" role="group" aria-label="Template collections">{Object.entries({"":"All templates",...groups}).map(([key,name])=><button key={key} type="button" aria-pressed={(isTopic(category)?topics[category][0]:category??"")===key} onClick={()=>updateCategory(key)}>{name} <small>{counts?.[key]}</small></button>)}</div>
      {draftName ? <input type="hidden" name="draftName" value={draftName} /> : null}
      {draftTemplate ? <input type="hidden" name="draftTemplate" value={draftTemplate} /> : null}

      <span className="customer-catalogue-search-status" role="status" aria-live="polite">{updating ? "Updating results…" : " "}</span>

      {(query || category || feature || search.trim()) ? <Link className="secondary-button" href={clearHref} onClick={() => {
        typingRef.current = false;
        searchRef.current = "";
        setSearch("");
        setSuggestionsOpen(false);
        setUpdating(false);
      }}>Clear filters</Link> : null}
    </form>
  );
}
