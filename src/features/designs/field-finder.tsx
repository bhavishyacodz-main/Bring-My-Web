"use client";

import { useState } from "react";
import { fieldName } from "./edit-guide";
import type { Block } from "./layout";

type SearchPage = { slug: string; title: string; fields: Block[] };

export function FieldFinder({ pages, jump }: {
  pages: SearchPage[];
  jump: (slug: string, index: number) => void;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const results = term ? pages.flatMap(page => page.fields.flatMap((field, index) => {
    const name = fieldName(field, index);
    const section = [page.title, field.group].filter(Boolean).join(" · ");
    return [name, section, field.text].join(" ").toLowerCase().includes(term)
      ? [{ slug: page.slug, index, name, section, text: field.text }] : [];
  })) : [];

  return <div className="ix-finder">
    <label>Find text on any page
      <input type="search" placeholder="Search names, titles or phrases"
        value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Escape") setQuery(""); }} />
    </label>
    {term && <>
      <div className="ix-found"><span role="status">{results.length === 0 ? "No match. Try a shorter word." : results.length === 1 ? "1 match" : results.length + " matches"}</span>
        <button type="button" onClick={() => setQuery("")}>Clear</button>
      </div>
      <div className="ix-matches">
        {results.map(item => <button key={item.slug + ":" + item.index} type="button"
          onClick={() => { setQuery(""); jump(item.slug, item.index); }}>
          <small>{item.section}</small>
          <strong>{item.name}</strong>
          <span>{item.text?.slice(0, 70) || "Empty"}</span>
        </button>)}
      </div>
    </>}
  </div>;
}
