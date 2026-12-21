import React, { useMemo, useState } from "react";
import { listAddableNativeSections } from "./native-section-library.js";
import "./native-section-library.css";

const CATEGORIES = ["All", "Home", "Business", "Media", "Trust"];

function NativeSectionThumbnail({ type }) {
  return <div className={"ss-native-thumb ss-native-thumb--"+type} aria-hidden="true">
    <span/><span/><span/><i/><b/>
  </div>;
}

/** Preview-first chooser for absent, optional, registered package sections. */
export default function NativeSectionLibrary({ manifest, document, onChoose, onClose }) {
  const sections = useMemo(() => listAddableNativeSections(manifest, document), [manifest, document]);
  const [category, setCategory] = useState("All");
  const visible = sections.filter(section => category === "All" || section.category === category);
  return <section className="ss-native-library" role="dialog" aria-modal="true" aria-label="Add a section">
    <header className="ss-native-library__head"><div><span>SECTION LIBRARY</span><h2>Add a section</h2><p>Choose a native section to add to your page.</p></div><button type="button" onClick={onClose} aria-label="Close section library">×</button></header>
    <nav className="ss-native-library__categories" aria-label="Section categories">{CATEGORIES.map(item=><button key={item} type="button" aria-pressed={category===item} className={category===item?"is-active":""} onClick={()=>setCategory(item)}>{item}</button>)}</nav>
    {visible.length?<div className="ss-native-library__grid">{visible.map(section=><article className="ss-native-library__card" key={section.type}>
      <NativeSectionThumbnail type={section.type}/><div><small>{section.category}</small><h3>{section.name}</h3><p>{section.description}</p><button type="button" onClick={()=>onChoose?.(section.type)}>Add section</button></div>
    </article>)}</div>:<p className="ss-native-library__empty">All available sections in this category are already on your page.</p>}
  </section>;
}
