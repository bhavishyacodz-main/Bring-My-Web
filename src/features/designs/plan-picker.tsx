import {useState} from "react";
import type {Listing} from "@/server/templates/studio";
import {listingDays} from "./listing-prices";
type Prices=Record<string,string>;
const label=(d:number)=>d<90?d+" days":Math.round(d/30)+" months ("+d+" days)";
export function PlanPicker({prices,change}:{prices:Prices;change:(v:Prices)=>void}){
 const count=Object.keys(prices).length;
 return <div className="bm-picker">
 <strong>Publishing plans · {count} of 3</strong>
 <small>Select a duration and enter the full price in rupees. No automatic renewal.</small>
 <div>{listingDays.map(d=>{
  const active=d in prices;
  return <button type="button" key={d} aria-pressed={active} disabled={!active&&count>=3} onClick={()=>{
   const next={...prices};
   if(active)delete next[d];else next[d]="";
   change(next);
  }}>{active?"✓ ":""}{label(d)}</button>
 })}</div>
 {listingDays.filter(d=>d in prices).map(d=><label key={d}>{label(d)} · ₹
 <input type="number" inputMode="numeric" required min={1} max={10000000} step={1} value={prices[d]} onChange={e=>change({...prices,[d]:e.target.value})}/></label>)}
 </div>
}
export function ManageListing({row,busy,send}:{row:Listing;busy:boolean;send:(action:string,id:string,extra?:Record<string,unknown>)=>void}){
 const [prices,change]=useState<Prices>(()=>Object.fromEntries(Object.entries(row.price_overrides??{}).map(([d,v])=>[d,String(v)])));
 const [rank,position]=useState(String(row.gallery_rank??""));
 const [badge,mark]=useState(row.gallery_badge??"");
 return <details className="bm-manage"><summary>Plans &amp; gallery {row.gallery_rank?" · #"+row.gallery_rank:""} {row.gallery_badge}</summary>
 <PlanPicker prices={prices} change={change}/>
 <button type="button" className="bm-primary" disabled={busy||!Object.keys(prices).length||Object.keys(prices).length>3||Object.values(prices).some(v=>!Number.isInteger(+v)||+v<1||+v>10000000)} onClick={()=>send("plans",row.id,{prices:Object.fromEntries(Object.entries(prices).map(([d,v])=>[d,+v]))})}>Save plans</button>
 <small>Applies to new orders and renewals for this version. Existing orders keep their price.</small>
 {row.listed&&<>
 <label>Gallery position<select value={rank} onChange={e=>position(e.target.value)}><option value="">Automatic</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>Pin to #{n}</option>)}</select></label>
 <label>Badge<select value={badge} onChange={e=>mark(e.target.value)}><option value="">None</option>{["Editor pick","New","Popular","Best seller"].map(b=><option key={b}>{b}</option>)}</select></label>
 <small>Pinning replaces the previous pin in that position. Only use sales or popularity labels you can verify.</small>
 <button type="button" disabled={busy} onClick={()=>send("curate",row.id,{rank:rank?Number(rank):null,badge})}>Save gallery settings</button>
 </>}
 <button type="button" disabled={busy} onClick={()=>{if(confirm("Move "+row.package.name+" to Trash? This removes this version from the gallery. Existing websites stay active."))send("archive",row.id)}}>Delete version</button>
 </details>
}
