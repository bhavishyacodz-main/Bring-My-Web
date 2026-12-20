import React from "react";
import Image from "next/image";
import { CustomerPreviewLink } from "../../../template-runtime.jsx";
import { recoverSampleImage, sampleImageFallback } from "../../../sample-preview.js";

import {resolveBioDesign,bioThemeVariables} from "./design-presets.js";
import { whatsappLink } from "./whatsapp.js";
import "./styles.css";
const bind = path => ({"data-av-path":path,"data-bmw-id":"bio-"+path.replace(/[^a-z0-9]+/gi,"-")});
const safeHref = value => {
  if(typeof value!=="string")return "";
  if(/^#sec_[a-z0-9_-]+$/i.test(value))return value;
  try {
    const u = new URL(value);
    if (u.username || u.password) return "";
    if (u.protocol === "https:") return u.href;
    if (u.protocol === "mailto:" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.pathname)) return u.href;
    if (u.protocol === "tel:" && /^\+?[0-9().\-\s]{5,24}$/.test(u.pathname)) return u.href;
  } catch {}
  return "";
};
function Link({href,children,...props}){return href?<CustomerPreviewLink href={href} {...props}>{children}</CustomerPreviewLink>:<span {...props}>{children}</span>;}
function Photo({id,alt,path,urls,profile=false}){const src=urls[id];return <div className={"bio-photo"+(profile?" bio-avatar":"")} {...bind(path)}>{src?<Image key={src} src={src} width={1200} height={1200} unoptimized onError={event=>recoverSampleImage(event,id)} data-sample-fallback={sampleImageFallback(id)} referrerPolicy="no-referrer" alt={alt||""} loading={profile?"eager":"lazy"} decoding="async" sizes={profile?"96px":"(max-width: 720px) 50vw, 360px"} style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span>{profile?"Your logo":"Add photo"}</span>}</div>;}
export default function BioStudioTemplate({document,assetUrls={},preview=true,previewContextDocument}){
 const sections=(document?.sections||[]).filter(s=>s&&s.enabled!==false);
 const context=preview&&previewContextDocument?previewContextDocument.sections.filter(s=>s&&s.enabled!==false):sections;
 const contact=context.find(s=>s.type==="contact_info")?.props||{};
 const brand=context.find(s=>s.type==="header")?.props||{};
 const link=whatsappLink(contact.whatsapp);
 const design=resolveBioDesign(document);
 return <div className="bio-studio" style={bioThemeVariables(design.palette)} data-bio-header={design.header} data-bio-products={design.products} data-bio-font={design.font} data-bio-button={design.button} data-bio-contact={design.contact} data-bio-footer={design.footer}><main className="bio-page">
 {sections.map(section=>{const p=section.props||{}, common={id:section.id,"data-section-id":section.id,"data-section-type":section.type,"data-bmw-id":"section-"+section.id,"data-layout-variant":p.layoutVariant||""};
 switch(section.type){
 case "header":return <header key={section.id} {...common} className="bio-profile">
 <Photo id={p.logoAssetId} alt={p.logoAltText} path="props.logoAssetId" urls={assetUrls} profile/>
 <span hidden {...bind("props.logoAltText")}/><h1 {...bind("props.brandName")}>{p.brandName}</h1><p {...bind("props.tagline")}>{p.tagline}</p>
 <nav aria-label="Quick links">{(p.navItems||[]).map(item=><Link key={item.id} href={safeHref(item.url)} {...bind("props.navItems.@"+item.id+".title")}>{item.title}<span hidden {...bind("props.navItems.@"+item.id+".url")}/></Link>)}</nav>
 {p.showCta?<Link className="bio-button" href={safeHref(p.ctaHref)} {...bind("props.ctaLabel")}>{p.ctaLabel}</Link>:null}<span hidden {...bind("props.ctaHref")}/><span hidden {...bind("props.showCta")}/>
 </header>;
 case "hero":return <section key={section.id} {...common} className="bio-section bio-intro"><div className="bio-hero-copy"><small {...bind("props.eyebrow")}>{p.eyebrow}</small><h2 {...bind("props.headline")}>{p.headline}</h2><p {...bind("props.subheadline")}>{p.subheadline}</p></div>{p.heroImageAssetId?<Photo id={p.heroImageAssetId} alt={p.heroImageAlt} path="props.heroImageAssetId" urls={assetUrls}/>:<span hidden {...bind("props.heroImageAssetId")}/>}<span hidden {...bind("props.heroImageAlt")}/><span hidden {...bind("props.layoutVariant")}/><div className="bio-hero-actions"><Link className="bio-button" href={safeHref(p.primaryCtaHref)} {...bind("props.primaryCtaLabel")}>{p.primaryCtaLabel}</Link><span hidden {...bind("props.primaryCtaHref")}/><Link className="bio-secondary" href={link||safeHref(p.secondaryCtaHref)} {...bind("props.secondaryCtaLabel")}>{p.secondaryCtaLabel}</Link><span hidden {...bind("props.secondaryCtaHref")}/></div></section>;
 case "products":case "services":return <section key={section.id} {...common} className="bio-section"><h2 {...bind("props.title")}>{p.title}</h2><p {...bind("props.subtitle")}>{p.subtitle}</p><div className="bio-grid">{(p.items||[]).map(item=>{const base="props.items.@"+item.id+".",isProduct=section.type==="products";return <article key={item.id} className="bio-card" data-bio-item-id={preview?item.id:undefined}><Photo id={item.assetId} alt={item.altText||item.title} path={base+"assetId"} urls={assetUrls}/><span hidden {...bind(base+"altText")}/><div className="bio-card-copy"><h3 {...bind(base+"title")}>{item.title}</h3><p {...bind(base+"description")}>{item.description}</p>{isProduct?<><strong {...bind(base+"price")}>{item.price}</strong><small {...bind(base+"priceNote")}>{item.priceNote}</small></>:<><small {...bind(base+"label")}>{item.label}</small><strong {...bind(base+"priceOrMeta")}>{item.priceOrMeta}</strong></>}<Link className="bio-button" href={whatsappLink(contact.whatsapp,item)||safeHref(item.ctaHref)||"#sec_contact_info"} {...bind(base+(isProduct?"ctaLabel":"ctaHref"))}>{isProduct?(link?item.ctaLabel||"Ask on WhatsApp":!item.ctaLabel||item.ctaLabel==="Ask on WhatsApp"?"Ask about product":item.ctaLabel):"Enquire"}</Link>{isProduct?<span hidden {...bind(base+"ctaHref")}/>:null}</div></article>;})}</div></section>;
 case "about":return <section key={section.id} {...common} className="bio-section bio-about"><div className="bio-about-copy"><small {...bind("props.eyebrow")}>{p.eyebrow}</small><h2 {...bind("props.title")}>{p.title}</h2><p {...bind("props.body")}>{p.body}</p></div><Photo id={p.imageAssetId} alt={p.imageAlt} path="props.imageAssetId" urls={assetUrls}/><span hidden {...bind("props.imageAlt")}/><div className="bio-about-highlights">{(p.highlights||[]).map(i=><p key={i.id}><strong {...bind("props.highlights.@"+i.id+".value")}>{i.value}</strong> <span {...bind("props.highlights.@"+i.id+".label")}>{i.label}</span></p>)}</div></section>;
 case "testimonials":return <section key={section.id} {...common} className="bio-section"><h2 {...bind("props.title")}>{p.title}</h2>{(p.items||[]).map(i=><blockquote key={i.id}><p {...bind("props.items.@"+i.id+".quote")}>{i.quote}</p><strong {...bind("props.items.@"+i.id+".authorName")}>{i.authorName}</strong><small {...bind("props.items.@"+i.id+".authorRole")}>{i.authorRole}</small></blockquote>)}</section>;
 case "contact_info":return <section key={section.id} {...common} className="bio-section bio-contact"><h2 {...bind("props.title")}>{p.title}</h2><strong {...bind("props.noteTitle")}>{p.noteTitle}</strong><p {...bind("props.noteBody")}>{p.noteBody}</p><p {...bind("props.addressLine")}>{p.addressLine}</p>{link?<Link className="bio-button" href={link} {...bind("props.whatsapp")}>Message on WhatsApp</Link>:<p {...bind("props.whatsapp")}>WhatsApp not configured</p>}<p {...bind("props.phone")}>{p.phone}</p><p {...bind("props.email")}>{p.email}</p><Link href={safeHref(p.website)} {...bind("props.website")}>{p.website}</Link> {(p.businessHours||[]).map(i=><p key={i.id}><span {...bind("props.businessHours.@"+i.id+".days")}>{i.days}</span> <span {...bind("props.businessHours.@"+i.id+".hours")}>{i.hours}</span></p>)}</section>;
 case "footer":return <footer key={section.id} {...common} className="bio-footer"><strong>{brand.brandName}</strong><p {...bind("props.tagline")}>{p.tagline}</p><nav aria-label="Social links">{(p.socialLinks||[]).map(i=><Link key={i.id} href={safeHref(i.url)} {...bind("props.socialLinks.@"+i.id+".title")}>{i.title}<span hidden {...bind("props.socialLinks.@"+i.id+".url")}/></Link>)}</nav><small {...bind("props.copyrightText")}>{p.copyrightText}</small></footer>;
 default:return null;
 }} )}
 </main></div>;
}
