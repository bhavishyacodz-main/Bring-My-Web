import React from "react";
import {bioPublishingGuide} from "../editor-content-review.js";

export default function BioPublishingGuide({document,onReview,disabled=false}){
 const rows=bioPublishingGuide(document),done=rows.filter(r=>r.complete).length;
 return <section className="bio-tool-card bio-publishing-guide" aria-label="Before you publish"><div className="bio-tool-heading"><strong>Before you publish</strong><small>{done}/{rows.length} look ready</small></div><progress max={rows.length} value={done} aria-label="Publishing guidance progress"/><p>Set up your business name and WhatsApp first. This guide is advisory; actual publishing validation is unchanged.</p><ul>{rows.map(r=><li key={r.id}><div><strong>{r.complete?"✓ ":"○ "}{r.label}</strong><small>{r.essential?"Essential for your business":"Recommended"} · {r.complete?"Looks ready":"Review needed"}</small><p>{r.detail}</p></div>{!r.complete&&<button type="button" disabled={disabled} onClick={()=>onReview(r.target)}>Review</button>}</li>)}</ul><p>Logo, photos, social links, email, address and external website are optional. Save and preview before publishing.</p></section>;
}
