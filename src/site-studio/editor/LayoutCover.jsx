import React from "react";
import { getLayoutCoverLabels, getLayoutCoverShape, getLayoutCoverTitle } from "./layout-cover-model.js";

const ImageMark = () => <svg viewBox="0 0 48 24" aria-hidden="true"><circle cx="35" cy="7" r="4" fill="#A5B4FC"/><path d="M0 24 15 8 27 20 34 14 48 24Z" fill="#818CF8"/></svg>;
const Lines = () => <span className="bmw-cover-lines"><i/><i/><i/></span>;

export default function LayoutCover({section,design}) {
  const labels = getLayoutCoverLabels(section);
  const layout = getLayoutCoverShape(design.id, section?.type);
  const title = getLayoutCoverTitle(section);
  const isGallery = ["images","masonry","strip"].includes(layout);
  return <span className={"bmw-layout-cover bmw-layout-cover--"+layout} aria-hidden="true">
    <span className="bmw-layout-cover-title" title={title}>{title}</span>
    {layout.startsWith("nav-") ? <span className="bmw-cover-nav"><b>Brand</b><span><i/><i/><i/></span></span>
    : layout.startsWith("intro-") ? <span className="bmw-cover-intro"><span><Lines/><b className="bmw-cover-cta"/></span><span className="bmw-cover-picture"><ImageMark/></span></span>
    : layout.startsWith("form-") ? <span className="bmw-cover-form"><Lines/><span className="bmw-cover-inputs"><i/><i/><i/><b className="bmw-cover-cta"/></span></span>
    : <span className="bmw-layout-cover-items">
      {labels.map((label,index)=><span className="bmw-layout-cover-item" key={index}><span className="bmw-layout-cover-symbol">{layout==="numbered"?String(index+1).padStart(2,"0"):isGallery?<ImageMark/>:layout==="minimal"?null:<span className="bmw-layout-cover-dot"/>}</span><strong title={label}>{label}</strong><span className="bmw-layout-cover-line"/></span>)}
    </span>}
    <span className="bmw-layout-cover-caption">Layout example</span>
  </span>;
}
