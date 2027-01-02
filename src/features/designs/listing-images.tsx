"use client";
import {packageLayouts,replacePageLayout,type Package} from "./package";
import {safeDefaultImage,type Block} from "./layout";
function slots(root:Block){const found:Block[]=[];function walk(node:Block){if(node.tag==="cover"||(node.tag==="photo"&&!node.photoRef))found.push(node);node.children?.forEach(walk);}walk(root);return found;}
function urlField(label:string,url:string|undefined,change:(value:string|undefined)=>void){
 return <label>{label}<input key={url??""} defaultValue={url??""} maxLength={500} placeholder="Public HTTPS image URL" onBlur={e=>{const value=e.target.value.trim();if(value&&!safeDefaultImage(value)){e.target.setCustomValidity("Use an approved public HTTPS image URL.");e.target.reportValidity();e.target.value=url??"";e.target.setCustomValidity("");return;}if(value!==(url??""))change(value||undefined);}}/></label>;
}
export function ListingImages({spec,change}:{spec:Package;change:(p:Package)=>void}){
 const pages=packageLayouts(spec);
 const count=pages.reduce((n,p)=>n+slots(p.layout).length,0)+(spec.menu?.items.length??0);
 if(!count)return null;
 return <details><summary>Default preview images ({count})</summary>
 <p>Keep the original images when you have reuse permission. Replace missing URLs here before publishing; customers can upload their own photos later.</p>
 {pages.flatMap(page=>slots(page.layout).map((node,i)=><div key={page.slug+":"+i}>{urlField(page.title+" · "+(node.label??"Photo "+(i+1)),node.defaultImageUrl,value=>{const layout=structuredClone(page.layout);const target=slots(layout)[i];if(value)target.defaultImageUrl=value;else delete target.defaultImageUrl;change(replacePageLayout(spec,page.slug,layout));})}</div>))}
 {spec.menu?.items.map((item,i)=><div key={item.id??i}>{urlField(item.name,item.defaultImageUrl,value=>{change({...spec,menu:{...spec.menu!,items:spec.menu!.items.map((d,j)=>{if(j!==i)return d;const next={...d};if(value)next.defaultImageUrl=value;else delete next.defaultImageUrl;return next;})}})})}</div>)}
 </details>
}
