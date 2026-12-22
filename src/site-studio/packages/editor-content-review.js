import bio from "./bio-studio/default-data.json" with {type:"json"};
import skill from "./skillbridge-education/default-data.json" with {type:"json"};
import {whatsappLink} from "./bio-studio/whatsapp.js";
const starters={"tpl_biostudio_v1":bio,"tpl_skillbridge_education_v1":skill};
const trim=v=>typeof v==="string"?v.trim():"";
const matches=(v,d)=>Boolean(trim(d))&&trim(v)===trim(d);
const fields=["brandName","tagline","headline","subheadline","title","subtitle","body","noteBody","copyrightText","description"];
const itemFields=["title","description","price","priceNote","priceOrMeta"];
function imageSample(p){return Object.entries(p||{}).some(([k,v])=>/AssetId$|^assetId$/.test(k)&&typeof v==="string"&&v.startsWith("__bmw_sample_"))||["items","slides"].some(k=>Array.isArray(p?.[k])&&p[k].some(imageSample));}
export function sampleReview(packageId,doc,display=doc){
 const starter=starters[packageId];if(!starter||!Array.isArray(doc?.sections))return [];
 return doc.sections.filter(s=>s&&s.enabled!==false&&typeof s.id==="string"&&/^[A-Za-z0-9_-]{1,120}$/.test(s.id)).flatMap(s=>{
 const d=starter.sections.find(x=>x.type===s.type)?.props||{},p=s.props||{};
 const copy=fields.some(k=>matches(p[k],d[k]))||(Array.isArray(p.items)&&p.items.some(i=>{if(!i)return false;const old=Array.isArray(d.items)?d.items.find(x=>x.id===i.id):null;return (["products","services"].includes(s.type)&&["New product","New course","New service"].includes(trim(i.title)))||Boolean(old&&itemFields.some(k=>matches(i[k],old[k])));}));
 const images=imageSample(display?.sections?.find(x=>x.id===s.id)?.props);
 return copy||images?[{id:s.id,type:s.type,copy,images}]:[];
 });
}
export function bioPublishingGuide(doc){
 const get=t=>doc?.sections?.find(s=>s.type===t&&s.enabled!==false)?.props;
 const header=get("header"),contact=get("contact_info"),hero=get("hero"),products=get("products"),review=sampleReview("tpl_biostudio_v1",doc);
 const name=trim(header?.brandName),items=Array.isArray(products?.items)?products.items:[];
 return [
 {id:"brand",label:"Business name",detail:"Replace the example brand with your real business name.",essential:true,complete:Boolean(name&&name!==bio.sections[0].props.brandName),target:"header"},
 {id:"whatsapp",label:"WhatsApp number",detail:"Enter your number and test it on your phone.",essential:true,complete:Boolean(whatsappLink(contact?.whatsapp)),target:"contact_info"},
 {id:"intro",label:"Business introduction",detail:"Explain what you offer using your own headline.",essential:false,complete:Boolean(trim(hero?.headline)&&!matches(hero.headline,bio.sections.find(s=>s.type==="hero").props.headline)),target:"hero"},
 ...(products?[{id:"products",label:"Product details",detail:"Replace example products and prices.",essential:false,complete:items.length>0&&items.every(i=>trim(i?.title)&&!["Your first product","Your second product","New product"].includes(trim(i.title)))&&!review.some(s=>s.type==="products"&&s.copy),target:"products"}]:[]),
 {id:"sample",label:"Review starter content",detail:"Check remaining examples; generic wording may be kept if appropriate.",essential:false,complete:!review.some(s=>s.copy),target:review.find(s=>s.copy)?.type||"header"}
 ];
}
