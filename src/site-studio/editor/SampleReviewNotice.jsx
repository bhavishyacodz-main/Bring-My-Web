import React from "react";
import {sampleReview} from "../packages/editor-content-review.js";

const label=t=>t.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
export default function SampleReviewNotice({packageId,document,displayDocument,onEditSection,disabled=false,canvasClass}){
 const rows=sampleReview(packageId,document,displayDocument);if(!rows.length)return null;
 const scope=canvasClass==="ss-direct-canvas"?".ss-direct-canvas":".easy-editing__render";
 return <div className="ss-sample-review" role="region" aria-label="Sample content review"><style>{rows.map(r=>scope+' [data-section-id="'+r.id+'"]{box-shadow:inset 0 0 0 2px #b7791f!important;}').join("\n")}</style><details><summary><strong>Review sample content</strong> <small>{rows.length} highlighted {rows.length===1?"section":"sections"}</small></summary><p>Unchanged starter text or preview-only images. Replace examples with your own content; generic wording may be kept. Sample images are never saved.</p><div className="ss-sample-review__items">{rows.map(r=><button type="button" key={r.id} disabled={disabled||!onEditSection} onClick={()=>onEditSection(r.type)}>{label(r.type)} <small>{r.copy&&r.images?"Starter text + sample image":r.copy?"Starter text":"Sample image"}</small></button>)}</div></details></div>;
}
