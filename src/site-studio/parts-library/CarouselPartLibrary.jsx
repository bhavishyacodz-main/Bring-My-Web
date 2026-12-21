import React, { useMemo, useState } from "react";
import { CAROUSEL_DESIGN_PRESETS, listCompatibleCarouselParts } from "./carousel-parts.js";
import "./carousel-part-library.css";

function PartThumbnail({ part, preset }) {
  return <div className={"dimw-part-thumb dimw-part-thumb--"+part.variant+" dimw-part-thumb--"+preset} aria-hidden="true">
    <div className="dimw-part-thumb__visual">
      <span/><span/><span/>
    </div>
    <div className="dimw-part-thumb__copy"><i/><i/><b/></div>
  </div>;
}

/** Preview-first chooser for registered, package-compatible carousel parts. */
export default function CarouselPartLibrary({ packageId, onChoose, onClose }) {
  const parts=useMemo(()=>listCompatibleCarouselParts(packageId),[packageId]);
  const [selectedId,setSelectedId]=useState(parts[0]?.id||"");
  const [presetId,setPresetId]=useState("modern");
  const selected=parts.find(part=>part.id===selectedId)||parts[0]||null;
  const preset=CAROUSEL_DESIGN_PRESETS.find(item=>item.id===presetId)||CAROUSEL_DESIGN_PRESETS[1];
  return <section className="dimw-part-library" role="dialog" aria-modal="true" aria-label="Carousel and slider library">
    <header className="dimw-part-library__header"><div><span>READY-MADE PARTS</span><h2>Carousel &amp; Slider</h2><p>Choose a layout, preview a style, then add it to your website.</p></div>
      {onClose?<button type="button" onClick={onClose} aria-label="Close carousel library">×</button>:null}
    </header>
    {parts.length?<div className="dimw-part-library__layout">
      <div className="dimw-part-library__grid" aria-label="Available carousel parts">
        {parts.map(part=><button key={part.id} type="button" className={"dimw-part-choice"+(selected?.id===part.id?" is-selected":"")} aria-pressed={selected?.id===part.id} onClick={()=>setSelectedId(part.id)}>
          <PartThumbnail part={part} preset={presetId}/><strong>{part.name}</strong><small>{part.description}</small>
        </button>)}
      </div>
      {selected?<aside className="dimw-part-library__preview" aria-label="Selected part preview">
        <span>STYLE PREVIEW</span><h3>{selected.name}</h3><p>{selected.description}</p>
        <PartThumbnail part={selected} preset={presetId}/>
        <h4>Choose a design style</h4>
        <div className="dimw-part-library__presets">{CAROUSEL_DESIGN_PRESETS.map(item=><button key={item.id} type="button" aria-pressed={presetId===item.id} className={presetId===item.id?"is-selected":""} onClick={()=>setPresetId(item.id)}><strong>{item.name}</strong><small>{item.description}</small></button>)}</div>
        <button className="dimw-part-library__use" type="button" onClick={()=>onChoose?.({partId:selected.id,presetId:preset.id})} disabled={typeof onChoose!=="function"}>Use this part</button>
      </aside>:null}
    </div>:<p className="dimw-part-library__empty">There are no carousel parts registered for this template yet.</p>}
  </section>;
}
