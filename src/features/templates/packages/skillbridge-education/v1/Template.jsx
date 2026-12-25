"use client";
import { CustomerPreviewLink } from "../../../template-runtime.jsx";
import { safeCustomerHref } from "../../../customer-url";
import { recoverSampleImage, sampleImageFallback } from "../../../sample-preview.js";
import { imagePlaceholderLabel } from "../../../image-accessibility.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";

import UniversalFormSection from "./UniversalFormSection.jsx";
import { getSkillFormFields,skillFormPayload } from "./flow-form.js";
import {skillThemeVariables,skillPalette} from "./design-presets.js";
import "./styles.css";
import "./reconstructed.css";

const bind = (path, id) => ({
  "data-bmw-id": id || "bmw-" + String(path).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, ""),
  "data-av-path": path
});
const safeHref = (value) => safeCustomerHref(value, "#");
const asset = (id, urls) => id && urls && typeof urls[id] === "string" ? urls[id] : "";

function ImageSlot({ assetId, alt, assetUrls, fieldPath, altPath, label, className = "" }) {
  const src = asset(assetId, assetUrls);
  const [failedSource,setFailedSource] = useState("");
  const failed = Boolean(src && failedSource === src);
  const available = Boolean(src && !failed);
  return <div className={"dimw-image-slot " + className}>
    {available ? <Image key={src} src={src} width={1200} height={900} unoptimized onError={event=>{if(!recoverSampleImage(event,assetId))setFailedSource(src);}} data-sample-fallback={sampleImageFallback(assetId)} referrerPolicy="no-referrer" alt={alt || ""} loading={className==="dimw-hero-image"?"eager":"lazy"} decoding="async" sizes="(max-width: 640px) 100vw, 50vw" style={{width:"100%",height:"100%",objectFit:"cover"}} {...bind(fieldPath)} /> :
      <div className="dimw-image-placeholder" role="img" aria-label={imagePlaceholderLabel(failed?"Image unavailable":label,alt)} {...bind(fieldPath)}>
      {failed ? "Image unavailable · Replace image" : className === "dimw-hero-image" ? <svg className="skillbridge-study-art" viewBox="0 0 480 360" aria-hidden="true" focusable="false">
        <circle cx="240" cy="180" r="150" fill="#DBEAFE"/><circle cx="360" cy="70" r="27" fill="#FBBF24"/><path d="M45 294h390" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round"/>
        <g transform="rotate(-8 165 185)"><rect x="62" y="84" width="192" height="211" rx="18" fill="#1D4ED8"/><rect x="75" y="98" width="164" height="183" rx="12" fill="#FFF"/><rect x="98" y="122" width="116" height="14" rx="7" fill="#BFDBFE"/><path d="M100 157h110M100 181h85M100 205h110M100 229h65" stroke="#94A3B8" strokeWidth="7" strokeLinecap="round"/></g>
        <g transform="rotate(10 332 210)"><rect x="260" y="121" width="135" height="171" rx="15" fill="#FFF" stroke="#BFDBFE" strokeWidth="2"/><rect x="278" y="142" width="99" height="62" rx="10" fill="#2563EB"/><path d="m300 172 14 14 29-31" fill="none" stroke="#FFF" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/><path d="M280 225h95M280 244h68M280 263h82" stroke="#CBD5E1" strokeWidth="6" strokeLinecap="round"/></g>
        <path d="m53 71 17-10 17 10-17 10zM58 76v14q12 7 24 0V76" fill="#2563EB" stroke="#2563EB" strokeWidth="3" strokeLinejoin="round"/>
      </svg> : <span>{label || "Add your image"}</span>}
    </div>}
    <span hidden {...bind(altPath)} />
  </div>;
}
function SectionHeading({ eyebrow, title, subtitle, base }) {
  return <div className="dimw-section-heading">
    {eyebrow ? <span className="dimw-eyebrow" {...bind("props.eyebrow",base+"-eyebrow")}>{eyebrow}</span> : null}
    <h2 {...bind("props.title",base+"-title")}>{title}</h2>
    {subtitle ? <p {...bind("props.subtitle",base+"-subtitle")}>{subtitle}</p> : null}
  </div>;
}
function LogoImage({assetId,alt,assetUrls}) {
  const src=asset(assetId,assetUrls);
  const [failedSource,setFailedSource]=useState("");
  const failed=Boolean(src&&failedSource===src);
  if(!src||failed)return null;
  return <Image key={src} src={src} alt={alt||""} width={42} height={42} unoptimized sizes="42px"
    onError={event=>{if(!recoverSampleImage(event,assetId))setFailedSource(src);}}
    {...bind("props.logoAssetId","header-logo")}/>;
}
function Header({ section, assetUrls }) {
  const [menuOpen,setMenuOpen] = useState(false);
  const p = section.props || {};
  const nav = (p.navItems || []).filter(item => item && item.id && item.title);
  return <header className="dimw-header" id={section.id} data-section-id={section.id} data-section-type="header" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-header">
    <CustomerPreviewLink className="dimw-brand" href="#sec_hero" aria-label={p.brandName || "Home"}>
      <LogoImage assetId={p.logoAssetId} alt={p.logoAltText} assetUrls={assetUrls}/>
      <span {...bind("props.brandName","header-brand-name")}>{p.brandName}</span>
      <span hidden {...bind("props.logoAltText","header-logo-alt")} />
    </CustomerPreviewLink>
    <nav className="dimw-nav" aria-label="Main navigation">
      {nav.map(item => <CustomerPreviewLink key={item.id} href={safeHref(item.url)} {...bind("props.navItems.@"+item.id+".title","nav-"+item.id)}>{item.title}<span hidden {...bind("props.navItems.@"+item.id+".url")} /></CustomerPreviewLink>)}
    </nav>
    <span hidden {...bind("props.showCta")} />
    <div className="dimw-header-actions">
      {p.showCta ? <CustomerPreviewLink className="dimw-button dimw-button--small" href={safeHref(p.ctaHref)} {...bind("props.ctaLabel","header-cta")}>{p.ctaLabel}<span hidden {...bind("props.ctaHref")} /></CustomerPreviewLink> : null}
      <button className="dimw-menu-toggle" type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}><span /><span /><span /></button>
    </div>
    {menuOpen ? <nav className="dimw-mobile-nav" aria-label="Mobile navigation">{nav.map(item => <CustomerPreviewLink key={item.id} href={safeHref(item.url)} onClick={() => setMenuOpen(false)} {...bind("props.navItems.@"+item.id+".title")}>{item.title}</CustomerPreviewLink>)}</nav> : null}
  </header>;
}
function Hero({ section, assetUrls }) {
  const p = section.props || {};
  const variant = ["split-screen","centered-editorial","image-left","dark-panel","visual-showcase"].includes(p.layoutVariant) ? p.layoutVariant : "split-screen";
  return <section id={section.id} className={"dimw-hero dimw-hero--" + variant} data-section-id={section.id} data-section-type="hero" data-layout-variant={variant} data-bmw-id="section-hero">
    <div className="dimw-hero-copy">
      <span className="dimw-eyebrow" {...bind("props.eyebrow","hero-eyebrow")}>{p.eyebrow}</span>
      <h1 {...bind("props.headline","hero-headline")}>{p.headline}</h1>
      <p {...bind("props.subheadline","hero-subheadline")}>{p.subheadline}</p>
      <div className="dimw-hero-actions">
        <CustomerPreviewLink className="dimw-button" href={safeHref(p.primaryCtaHref)} {...bind("props.primaryCtaLabel","hero-primary-cta")}>{p.primaryCtaLabel}<span hidden {...bind("props.primaryCtaHref")} /></CustomerPreviewLink>
        {p.secondaryCtaLabel ? <CustomerPreviewLink className="dimw-button dimw-button--quiet" href={safeHref(p.secondaryCtaHref)} {...bind("props.secondaryCtaLabel","hero-secondary-cta")}>{p.secondaryCtaLabel}<span hidden {...bind("props.secondaryCtaHref")} /></CustomerPreviewLink> : null}
      </div>
    </div>
    <span hidden {...bind("props.layoutVariant")} />
    <div className="dimw-hero-art">
      <ImageSlot assetId={p.heroImageAssetId} alt={p.heroImageAlt} assetUrls={assetUrls} fieldPath="props.heroImageAssetId" altPath="props.heroImageAlt" label="Academy learning image" className="dimw-hero-image" />
      
    </div>
  </section>;
}
function About({ section, assetUrls }) {
  const p=section.props||{};
  const layout=["asymmetric-story","manifesto-metrics","founder-spotlight"].includes(p.layoutVariant)?p.layoutVariant:"asymmetric-story";
  return <section id={section.id} className={"dimw-section dimw-about dimw-about--"+layout} data-section-id={section.id} data-section-type="about" data-layout-variant={layout} data-bmw-id="section-about">
    <div className="dimw-about-copy"><SectionHeading eyebrow={p.eyebrow} title={p.title} base="about" /><p className="dimw-body" {...bind("props.body","about-body")}>{p.body}</p>
      {(p.highlights||[]).length ? <div className="dimw-highlights">{p.highlights.map(item=><div key={item.id} data-bmw-id={"highlight-"+item.id}><strong {...bind("props.highlights.@"+item.id+".value")}>{item.value}</strong><span {...bind("props.highlights.@"+item.id+".label")}>{item.label}</span></div>)}</div> : null}
    </div>
    <ImageSlot assetId={p.imageAssetId} alt={p.imageAlt} assetUrls={assetUrls} fieldPath="props.imageAssetId" altPath="props.imageAlt" label="Academy image" className="dimw-about-image" />
  </section>;
}
function Services({ section, assetUrls }) {
 const p=section.props||{};
 const layout=["three-col-cards","four-col-compact","featured-grid","horizontal-editorial","image-led-grid"].includes(p.layoutVariant)?p.layoutVariant:"three-col-cards";
 return <section id={section.id} className={"dimw-section dimw-section--soft dimw-services dimw-services--"+layout} data-section-id={section.id} data-section-type="services" data-layout-variant={layout} data-bmw-id="section-services">
  <SectionHeading title={p.title} subtitle={p.subtitle} base="services" />
  <div className="dimw-card-grid">{(p.items||[]).map((item,index)=><article className="dimw-service-card" key={item.id} data-bio-item-id={item.id} data-bmw-id={"service-"+item.id}>
    {!item.assetId && layout !== "image-led-grid" ? <span className="skillbridge-course-icon" aria-hidden="true" {...bind("props.items.@"+item.id+".assetId")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{index % 3 === 0 ? <><path d="M4 5h6a2 2 0 0 1 2 2v14a3 3 0 0 0-3-3H4z"/><path d="M20 5h-6a2 2 0 0 0-2 2v14a3 3 0 0 1 3-3h5z"/></> : index % 3 === 1 ? <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></> : <><rect x="3" y="5" width="18" height="13" rx="2"/><path d="M8 22h8M12 18v4M8 9l-2 2 2 2m8-4 2 2-2 2"/></>}</svg></span> : null}
    {item.assetId || layout === "image-led-grid" ? <ImageSlot assetId={item.assetId} alt={item.altText || item.title} assetUrls={assetUrls} fieldPath={"props.items.@"+item.id+".assetId"} altPath={"props.items.@"+item.id+".altText"} label="Add course image" className="dimw-card-image" /> : null}
    <span className="dimw-card-kicker" {...bind("props.items.@"+item.id+".label")}>{item.label}</span>
    <h3 {...bind("props.items.@"+item.id+".title")}>{item.title}</h3>
    <p {...bind("props.items.@"+item.id+".description")}>{item.description}</p>
    {item.priceOrMeta ? <span className="dimw-card-meta" {...bind("props.items.@"+item.id+".priceOrMeta")}>{item.priceOrMeta}</span> : null}
    <CustomerPreviewLink className="dimw-inline-link" href={safeHref(item.ctaHref)} {...bind("props.items.@"+item.id+".ctaLabel")}>{item.ctaLabel||"Course details"} <span aria-hidden="true">↗</span><span hidden {...bind("props.items.@"+item.id+".ctaHref")}/></CustomerPreviewLink>
  </article>)}</div>
 </section>;
}
function Products({section,assetUrls}) {
 const p=section.props||{};
 return <section id={section.id} className="dimw-section" data-section-id={section.id} data-section-type="products" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-products">
  <SectionHeading title={p.title} subtitle={p.subtitle} base="products"/>
  <div className="dimw-card-grid">{(p.items||[]).map(item=><article className="dimw-product-card" key={item.id} data-bmw-id={"product-"+item.id}>
    <ImageSlot assetId={item.assetId} alt={item.altText || item.title} assetUrls={assetUrls} fieldPath={"props.items.@"+item.id+".assetId"} altPath={"props.items.@"+item.id+".altText"} label="Product image" className="dimw-card-image"/>
    <div className="dimw-product-copy"><h3 {...bind("props.items.@"+item.id+".title")}>{item.title}</h3><p {...bind("props.items.@"+item.id+".description")}>{item.description}</p><strong {...bind("props.items.@"+item.id+".price")}>{item.price}</strong><small {...bind("props.items.@"+item.id+".priceNote")}>{item.priceNote}</small><CustomerPreviewLink href={safeHref(item.ctaHref)} {...bind("props.items.@"+item.id+".ctaLabel")}>{item.ctaLabel}<span hidden {...bind("props.items.@"+item.id+".ctaHref")}/></CustomerPreviewLink></div>
  </article>)}</div>
 </section>;
}
function Pricing({section}) {
 const p=section.props||{};
 return <section id={section.id} className="dimw-section dimw-section--soft" data-section-id={section.id} data-section-type="pricing" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-pricing">
  <SectionHeading title={p.title} subtitle={p.subtitle} base="pricing"/>
  <div className="dimw-pricing-grid">{(p.items||[]).map(item=><article key={item.id} className={"dimw-price-card"+(item.featured?" is-featured":"")} data-bmw-id={"price-"+item.id}>
    <h3 {...bind("props.items.@"+item.id+".title")}>{item.title}</h3><div className="dimw-price"><strong {...bind("props.items.@"+item.id+".price")}>{item.price}</strong><span {...bind("props.items.@"+item.id+".period")}>{item.period}</span></div>
    <p {...bind("props.items.@"+item.id+".description")}>{item.description}</p>
    <ul>{String(item.features||"").split(/\r?\n/).filter(Boolean).map((feature,index)=><li key={index}>{feature}</li>)}</ul>
    <CustomerPreviewLink className="dimw-button" href={safeHref(item.ctaHref)} {...bind("props.items.@"+item.id+".ctaLabel")}>{item.ctaLabel}<span hidden {...bind("props.items.@"+item.id+".ctaHref")}/></CustomerPreviewLink>
    <span hidden {...bind("props.items.@"+item.id+".featured")}/>
  </article>)}</div>
 </section>;
}
function Gallery({section,assetUrls}) {
 const p=section.props||{};
 return <section id={section.id} className="dimw-section" data-section-id={section.id} data-section-type="gallery" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-gallery">
  <SectionHeading title={p.title} base="gallery"/>
  <div className="dimw-gallery-grid">{(p.images||[]).map(item=><figure key={item.id} data-bmw-id={"gallery-"+item.id}>
    <ImageSlot assetId={item.assetId} alt={item.altText || item.caption} assetUrls={assetUrls} fieldPath={"props.images.@"+item.id+".assetId"} altPath={"props.images.@"+item.id+".altText"} label="Add a gallery image" className="dimw-gallery-image"/>
    <figcaption {...bind("props.images.@"+item.id+".caption")}>{item.caption}</figcaption>
  </figure>)}</div>
 </section>;
}
function Portfolio({section,assetUrls}) {
 const p=section.props||{};
 return <section id={section.id} className="dimw-section dimw-section--soft dimw-portfolio" data-section-id={section.id} data-section-type="portfolio" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-portfolio">
  <SectionHeading title={p.title} subtitle={p.subtitle} base="portfolio"/>
  <div className="dimw-card-grid">{(p.items||[]).map(item=><article key={item.id} className="dimw-project-card" data-bmw-id={"project-"+item.id}>
   <ImageSlot assetId={item.assetId} alt={item.altText || item.title} assetUrls={assetUrls} fieldPath={"props.items.@"+item.id+".assetId"} altPath={"props.items.@"+item.id+".altText"} label="Faculty portrait" className="dimw-card-image"/>
   <span {...bind("props.items.@"+item.id+".category")}>{item.category}</span><h3 {...bind("props.items.@"+item.id+".title")}>{item.title}</h3><p {...bind("props.items.@"+item.id+".description")}>{item.description}</p><span hidden {...bind("props.items.@"+item.id+".url")}/>
  </article>)}</div>
 </section>;
}
function Testimonials({section}) {
 const p=section.props||{};
 return <section id={section.id} className="dimw-section dimw-testimonials" data-section-id={section.id} data-section-type="testimonials" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-testimonials">
  <SectionHeading title={p.title} base="testimonials"/>
  <div className="dimw-testimonial-grid">{(p.items||[]).map(item=><blockquote key={item.id} data-bmw-id={"testimonial-"+item.id}><p {...bind("props.items.@"+item.id+".quote")}>“{item.quote}”</p><footer><strong {...bind("props.items.@"+item.id+".authorName")}>{item.authorName}</strong><span {...bind("props.items.@"+item.id+".authorRole")}>{item.authorRole}</span></footer></blockquote>)}</div>
 </section>;
}
function FAQ({section}) {
 const p=section.props||{};
 return <section id={section.id} className="dimw-section dimw-section--soft dimw-faq" data-section-id={section.id} data-section-type="faq" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-faq">
  <SectionHeading title={p.title} base="faq"/>
  <div className="dimw-faq-list">{(p.items||[]).map(item=><details key={item.id} data-bmw-id={"faq-"+item.id}><summary {...bind("props.items.@"+item.id+".question")}>{item.question}</summary><p {...bind("props.items.@"+item.id+".answer")}>{item.answer}</p></details>)}</div>
 </section>;
}
function Contact({section}) {
 const p=section.props||{};
 const phoneDigits=String(p.phone||"").replace(/[^0-9+]/g,"");
 const emailHref=p.email ? safeHref("mailto:"+p.email) : "#";
 const rawWhatsApp=String(p.whatsapp||"").trim();let whatsapp=rawWhatsApp.replace(/[\s()+.-]/g,"");if(!rawWhatsApp.startsWith("+")&&/^[6-9][0-9]{9}$/.test(whatsapp))whatsapp="91"+whatsapp;if(!/^[1-9][0-9]{7,14}$/.test(whatsapp))whatsapp="";
 return <section id={section.id} className="dimw-section dimw-contact" data-section-id={section.id} data-section-type="contact_info" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-contact">
  <div className="dimw-contact-card"><div><SectionHeading title={p.title} base="contact"/>
   <p className="dimw-contact-note" {...bind("props.noteTitle","contact-note-title")}>{p.noteTitle}</p><p {...bind("props.noteBody","contact-note-body")}>{p.noteBody}</p>
  </div><div className="dimw-contact-details">
   <p><span data-av-path="props.addressLabel">{p.addressLabel||"Address"}</span><strong {...bind("props.addressLine")}>{p.addressLine}</strong></p>
   {p.phone ? <p><span data-av-path="props.phoneLabel">{p.phoneLabel||"Phone"}</span><CustomerPreviewLink href={phoneDigits ? "tel:"+phoneDigits : "#"} {...bind("props.phone")}>{p.phone}</CustomerPreviewLink></p> : null}
   {p.email ? <p><span data-av-path="props.emailLabel">{p.emailLabel||"Email"}</span><CustomerPreviewLink href={emailHref} {...bind("props.email")}>{p.email}</CustomerPreviewLink></p> : null}
   {whatsapp ? <p><span data-av-path="props.whatsappLabel">{p.whatsappLabel||"WhatsApp"}</span><CustomerPreviewLink href={"https://wa.me/"+whatsapp} target="_blank" rel="noreferrer" {...bind("props.whatsapp")}>{p.whatsapp}</CustomerPreviewLink></p> : null}
   {p.website ? <p><span data-av-path="props.websiteLabel">{p.websiteLabel||"Website"}</span><CustomerPreviewLink href={safeHref(p.website)} {...bind("props.website")}>{p.website}</CustomerPreviewLink></p> : null}
   {(p.businessHours||[]).map(item=><p key={item.id}><span {...bind("props.businessHours.@"+item.id+".days")}>{item.days}</span><strong {...bind("props.businessHours.@"+item.id+".hours")}>{item.hours}</strong></p>)}
  </div></div>
 </section>;
}
function Enquiry({section,preview,onSubmitEnquiry,customerTest,onCustomerTest}) {
 const p=section.props||{};
 const fields=getSkillFormFields(p),name=fields.find(f=>f.key==="name"),email=fields.find(f=>f.key==="email"),phone=fields.find(f=>f.key==="phone"),message=fields.find(f=>f.key==="message");
 const [busy,setBusy]=useState(false),[success,setSuccess]=useState(""),[error,setError]=useState("");
 const submitLock=useRef(false);
 const submissionId=useRef(null);
 const submit=async(event)=>{
  event.preventDefault();
  if(preview||typeof onSubmitEnquiry!=="function"||submitLock.current) return;
  const form=event.currentTarget, data=new FormData(form);
  let payload;
  try{payload=skillFormPayload({name:data.get("name"),email:data.get("email"),phone:data.get("phone"),message:data.get("message")},p);}
  catch(reason){setError(reason.message||"Please check your enquiry details.");return;}
  submissionId.current ||= globalThis.crypto.randomUUID();
  submitLock.current=true;setBusy(true);setError("");setSuccess("");
  try{await onSubmitEnquiry({...payload,consent:data.get("consent")==="on",website:String(data.get("website")||""),submissionId:submissionId.current});form.reset();submissionId.current=globalThis.crypto.randomUUID();setSuccess(p.successMessage||"Thank you. Your enquiry has been received.");}
  catch(reason){setError(reason instanceof Error?reason.message:"We couldn't send your enquiry just now. Please try again.");}
  finally{submitLock.current=false;setBusy(false);}
 };
 const style=["minimal","modern","elegant","creative","corporate"].includes(p.formStyle)?p.formStyle:"modern";
 const localTest=preview===true&&customerTest===true;
 const testSubmission=event=>{const form=event.currentTarget.form;if(!localTest||!form?.reportValidity())return;setError("");setSuccess("");const data=new FormData(form);try{skillFormPayload({name:data.get("name"),email:data.get("email"),phone:data.get("phone"),message:data.get("message")},p);setSuccess(p.testSuccessMessage||"Test passed. No enquiry was sent.");onCustomerTest?.();}catch(reason){setError(reason.message||"Please check your test details.");}};
 const unavailable=!localTest&&(preview||typeof onSubmitEnquiry!=="function");
 return <section id={section.id} className="dimw-section dimw-enquiry" data-section-id={section.id} data-section-type="enquiry_form" data-form-style={style} data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-enquiry">
  <div className={"dimw-form-card dimw-form-card--"+style}>
   <div className="dimw-form-intro"><span className="dimw-eyebrow" {...bind("props.eyebrow")}>{p.eyebrow||"ADMISSION ENQUIRY"}</span><h2 {...bind("props.title")}>{p.title}</h2><p {...bind("props.description")}>{p.description}</p></div>
   <form onSubmit={submit}>
    <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }} />
    <span hidden {...bind("props.formStyle")} /><span hidden {...bind("props.showEmail")} /><span hidden {...bind("props.showPhone")} /><span hidden {...bind("props.nameRequired")} /><span hidden {...bind("props.messageRequired")} />
    <label><span {...bind("props.nameLabel")}>{p.nameLabel}</span><input name="name" type="text" autoComplete={localTest?"off":"name"} placeholder={p.namePlaceholder} required={name.required} maxLength={100} disabled={unavailable||busy} {...bind("props.namePlaceholder")}/></label>
    {email.visible ? <label><span {...bind("props.emailLabel")}>{p.emailLabel}</span><input name="email" type="email" autoComplete={localTest?"off":"email"} placeholder={p.emailPlaceholder} required={email.required} maxLength={254} disabled={unavailable||busy} {...bind("props.emailPlaceholder")}/></label> : null}
    {phone.visible ? <label><span {...bind("props.phoneLabel")}>{p.phoneLabel}</span><input name="phone" type="tel" autoComplete={localTest?"off":"tel"} placeholder={p.phonePlaceholder} required={phone.required} maxLength={30} disabled={unavailable||busy} {...bind("props.phonePlaceholder")}/></label> : null}
    <label className="dimw-form-message"><span {...bind("props.messageLabel")}>{p.messageLabel}</span><textarea name="message" rows={4} placeholder={p.messagePlaceholder} required={message.required} maxLength={4000} disabled={unavailable||busy} {...bind("props.messagePlaceholder")}/></label>
    <label className="dimw-form-consent"><input name="consent" type="checkbox" required disabled={unavailable||busy}/><span {...bind("props.consentText")}>{p.consentText||"By submitting, you agree that this website owner may use these details to respond to your enquiry. Do not include sensitive personal information."}</span></label>
    <button className="dimw-button" type={localTest?"button":"submit"} onClick={localTest?testSubmission:undefined} disabled={unavailable||busy} {...bind("props.submitButtonLabel")}>{localTest?(p.testButtonLabel||"Test submission"):busy?(p.sendingLabel||"Sending…"):p.submitButtonLabel}</button>
    {preview ? <p className="dimw-form-note">{localTest?(p.previewTestNote||"Use fictional details. This test never submits an enquiry."):(p.previewDeliveryNote||"Enquiries are sent securely from the published website.")}</p> : null}
    {unavailable&&!preview ? <p className="dimw-form-note" {...bind("props.deliveryUnavailableLabel")}>{p.deliveryUnavailableLabel||"Enquiry delivery is not configured for this page yet."}</p> : null}
    {success ? <p className="dimw-form-success" role="status" aria-live="polite" {...bind("props.successMessage")}>{success}</p> : null}
    {error ? <p className="dimw-form-error" role="alert">{error}</p> : null}
    <span hidden {...bind("props.successMessage")}/>
   </form>
  </div>
 </section>;
}

function CarouselImage({slide,assetUrls,variant,index,visibleDesktop}) {
 const src=asset(slide.imageAssetId,assetUrls),[failedSource,setFailedSource]=useState("");
 const failed=Boolean(src&&failedSource===src);
 const fieldPath="props.slides.@"+slide.id+".imageAssetId";
 if(!src||failed)return variant!=="testimonial"&&variant!=="logo"
  ? <div className="dimw-carousel-image dimw-image-placeholder" role="img" aria-label={imagePlaceholderLabel(failed?"Image unavailable":slide.imageAlt||"Image placeholder",slide.title)} {...bind(fieldPath)}>{failed?"Image unavailable · Replace image":"Add image"}</div>
  : null;
 return <Image className="dimw-carousel-image" key={src} src={src} alt={slide.imageAlt||""} width={1200} height={750} unoptimized sizes="(max-width: 640px) 100vw, 33vw" loading={index<visibleDesktop?"eager":"lazy"} decoding="async" onError={event=>{if(!recoverSampleImage(event,slide.imageAssetId))setFailedSource(src);}} {...bind(fieldPath)}/>;
}
function Carousel({section,assetUrls}) {
 const p=section.props||{}, settings=p.settings||{}, slides=Array.isArray(p.slides)?p.slides:[];
 const rail=useRef(null), timer=useRef(null);
 const [paused,setPaused]=useState(false),[active,setActive]=useState(0);
 const variant=["image","hero","product","service","testimonial","portfolio","logo","team","card"].includes(p.variant)?p.variant:"card";
 const preset=["minimal","modern","elegant","editorial","creative","full-width","compact-cards"].includes(p.preset)?p.preset:"modern";
 const reducedMotion=typeof window!=="undefined"&&window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
 const moveTo=useCallback((index)=>{const node=rail.current?.children?.[index];if(!node||!rail.current)return;const left=node.getBoundingClientRect().left-rail.current.getBoundingClientRect().left+rail.current.scrollLeft;rail.current.scrollTo({left,behavior:reducedMotion?"auto":"smooth"});setActive(index);},[reducedMotion]);
 const moveBy=useCallback((direction)=>{const next=(active+direction+slides.length)%slides.length;moveTo(next);},[active,moveTo,slides.length]);
 useEffect(()=>{
  if(!settings.autoplay||paused||reducedMotion||slides.length<2)return;
  timer.current=window.setInterval(()=>moveBy(1),Math.max(3000,Math.min(9000,Number(settings.autoplaySpeed)||5000)));
  return ()=>window.clearInterval(timer.current);
 },[settings.autoplay,settings.autoplaySpeed,paused,reducedMotion,moveBy,slides.length]);
 const visibleDesktop=Math.max(1,Math.min(4,Number(settings.visibleDesktop)||3));
 const visibleTablet=Math.max(1,Math.min(3,Number(settings.visibleTablet)||2));
 const visibleMobile=Math.max(1,Math.min(2,Number(settings.visibleMobile)||1));
 const gap=settings.spacing==="compact"?"10px":settings.spacing==="spacious"?"28px":"18px";
 const ratioMap={square:"1/1",landscape:"16/10",portrait:"4/5",wide:"16/7"};
 const ratio=ratioMap[settings.aspectRatio]||ratioMap.landscape;
 const imageFit=settings.imageFit==="contain"?"contain":"cover";
 return <section id={section.id} className={"dimw-section dimw-carousel dimw-carousel--"+variant+" dimw-carousel--preset-"+preset} data-section-id={section.id} data-section-type="carousel" data-bmw-id={"section-"+section.id}
  style={{"--dimw-carousel-visible":visibleDesktop,"--dimw-carousel-tablet":visibleTablet,"--dimw-carousel-mobile":visibleMobile,"--dimw-carousel-gap":gap,"--dimw-carousel-ratio":ratio,"--dimw-carousel-fit":imageFit}}>
  <SectionHeading title={p.title} subtitle={p.subtitle} base={"carousel-"+section.id}/>
  <div className="dimw-carousel-controls">
   {(settings.arrows!==false&&slides.length>1)||settings.autoplay?<div>{settings.autoplay?<button type="button" aria-label={paused?"Resume automatic slides":"Pause automatic slides"} onClick={()=>setPaused(value=>!value)}>{paused?"Play":"Pause"}</button>:null}{settings.arrows!==false&&slides.length>1?<><button type="button" aria-label="Previous slide" onClick={()=>moveBy(-1)}>‹</button><button type="button" aria-label="Next slide" onClick={()=>moveBy(1)}>›</button></>:null}</div>:null}
  </div>
  <div className="dimw-carousel-viewport" ref={rail} tabIndex="0" role="region" aria-label={p.title||"Featured content"} aria-roledescription="carousel"
   onScroll={(event)=>{const el=event.currentTarget, children=Array.from(el.children),left=el.getBoundingClientRect().left;if(!children.length)return;let best=0,dist=Infinity;children.forEach((node,index)=>{const d=Math.abs(node.getBoundingClientRect().left-left);if(d<dist){dist=d;best=index;}});setActive(best);}}
   onPointerEnter={()=>setPaused(true)} onPointerLeave={()=>setPaused(false)} onFocusCapture={()=>setPaused(true)} onBlurCapture={(event)=>{if(!event.currentTarget.contains(event.relatedTarget))setPaused(false);}}
   onTouchStart={()=>setPaused(true)} onKeyDown={(event)=>{if(event.key==="ArrowRight"){event.preventDefault();moveBy(1);}if(event.key==="ArrowLeft"){event.preventDefault();moveBy(-1);}}}>
   {slides.map((slide,index)=>{
    const title=slide.title||slide.authorName||"";
    return <article className="dimw-carousel-card" key={slide.id} data-bmw-id={"carousel-slide-"+slide.id} role="group" aria-roledescription="slide" aria-label={(index+1)+" of "+slides.length}>
     <CarouselImage slide={slide} assetUrls={assetUrls} variant={variant} index={index} visibleDesktop={visibleDesktop}/>
     <div className="dimw-carousel-card-copy">
      {slide.eyebrow?<span className="dimw-eyebrow" {...bind("props.slides.@"+slide.id+".eyebrow")}>{slide.eyebrow}</span>:null}
      {variant==="testimonial"?<><blockquote {...bind("props.slides.@"+slide.id+".quote")}>{slide.quote||"Add a customer review."}</blockquote><strong {...bind("props.slides.@"+slide.id+".authorName")}>{slide.authorName}</strong><small {...bind("props.slides.@"+slide.id+".authorRole")}>{slide.authorRole}</small></>:<>
       {title?<h3 {...bind("props.slides.@"+slide.id+".title")}>{title}</h3>:null}
       {slide.description?<p {...bind("props.slides.@"+slide.id+".description")}>{slide.description}</p>:null}
       {variant==="team"&&slide.authorRole?<small className="dimw-carousel-role" {...bind("props.slides.@"+slide.id+".authorRole")}>{slide.authorRole}</small>:null}
       {slide.price?<strong className="dimw-carousel-price" {...bind("props.slides.@"+slide.id+".price")}>{slide.price}</strong>:null}
       {slide.href&&slide.buttonLabel?<CustomerPreviewLink className="dimw-button dimw-button--small" href={safeHref(slide.href)} {...bind("props.slides.@"+slide.id+".buttonLabel")}>{slide.buttonLabel}<span hidden {...bind("props.slides.@"+slide.id+".href")}/></CustomerPreviewLink>:null}
      </>}
      {slide.imageAlt?<span hidden {...bind("props.slides.@"+slide.id+".imageAlt")}/>:null}
     </div>
    </article>;
   })}
  </div>
  {settings.dots!==false&&slides.length>1?<div className="dimw-carousel-dots" aria-label="Choose slide">{slides.map((slide,index)=><button key={slide.id} type="button" aria-label={"Go to slide "+(index+1)} aria-current={active===index?"true":undefined} className={active===index?"is-active":""} onClick={()=>moveTo(index)}/>)}</div>:null}
 </section>;
}


function TrustBar({section}){const p=section.props||{};return <section id={section.id} className={"dimw-section dimw-trust-bar dimw-trust-bar--"+(p.layoutVariant||"capability-strip")} data-section-id={section.id} data-section-type="trust_bar" data-layout-variant={p.layoutVariant||""} data-bmw-id="section-trust-bar"><div className="dimw-section-heading"><span className="dimw-eyebrow" {...bind("props.eyebrow","trust-eyebrow")}>{p.eyebrow}</span><h2 {...bind("props.title","trust-title")}>{p.title}</h2></div><div className="dimw-trust-grid">{(p.items||[]).map((item,i)=><article key={item.id} className="dimw-trust-item" data-bmw-id={"trust-"+item.id}><span className="dimw-trust-index">{String(i+1).padStart(2,"0")}</span><strong {...bind("props.items.@"+item.id+".label")}>{item.label}</strong><p {...bind("props.items.@"+item.id+".detail")}>{item.detail}</p></article>)}</div></section>}
function WhyChooseUs({section}){const p=section.props||{};return <section id={section.id} className={"dimw-section dimw-why dimw-why--"+(p.layoutVariant||"numbered-pillars")} data-section-id={section.id} data-section-type="why_choose_us" data-layout-variant={p.layoutVariant||""} data-bmw-id="section-why-choose-us"><SectionHeading title={p.title} subtitle={p.subtitle} base="why"/><div className="dimw-why-grid">{(p.items||[]).map((item,i)=><article key={item.id} className="dimw-why-card" data-bmw-id={"why-"+item.id}><span className="dimw-why-number">{String(i+1).padStart(2,"0")}</span><h3 {...bind("props.items.@"+item.id+".title")}>{item.title}</h3><p {...bind("props.items.@"+item.id+".description")}>{item.description}</p></article>)}</div></section>}
function FinalCta({section}){const p=section.props||{};return <section id={section.id} className={"dimw-section dimw-final-cta dimw-final-cta--"+(p.layoutVariant||"emerald-banner")} data-section-id={section.id} data-section-type="final_cta" data-layout-variant={p.layoutVariant||""} data-bmw-id="section-final-cta"><div className="dimw-final-cta-card"><span className="dimw-eyebrow" {...bind("props.eyebrow","final-cta-eyebrow")}>{p.eyebrow}</span><h2 {...bind("props.title","final-cta-title")}>{p.title}</h2><p {...bind("props.description","final-cta-description")}>{p.description}</p><CustomerPreviewLink className="dimw-button" href={safeHref(p.buttonHref)} {...bind("props.buttonLabel","final-cta-button")}>{p.buttonLabel}<span hidden {...bind("props.buttonHref")}/></CustomerPreviewLink></div></section>}

function Footer({section,sections}) {
 const p=section.props||{}, brand=sections.find(s=>s.type==="header")?.props?.brandName||"Your Academy";
 return <footer id={section.id} className="dimw-footer" data-section-id={section.id} data-section-type="footer" data-layout-variant={p.layoutVariant || ""} data-bmw-id="section-footer">
  <div><strong data-av-path="props.brandName" data-av-section-id={sections.find(item=>item.type==="header")?.id}>{brand}</strong><p {...bind("props.tagline")}>{p.tagline}</p></div>
  <nav aria-label="Social links">{(p.socialLinks||[]).map(item=><CustomerPreviewLink key={item.id} href={safeHref(item.url)} {...bind("props.socialLinks.@"+item.id+".title")}>{item.title}<span hidden {...bind("props.socialLinks.@"+item.id+".url")}/></CustomerPreviewLink>)}</nav>
  <small {...bind("props.copyrightText")}>{p.copyrightText}</small>
 </footer>;
}
const RENDERERS={universal_form:UniversalFormSection,gallery:Gallery,carousel:Carousel,hero:Hero,about:About,services:Services,products:Products,pricing:Pricing,portfolio:Portfolio,testimonials:Testimonials,faq:FAQ,contact_info:Contact,enquiry_form:Enquiry,trust_bar:TrustBar,why_choose_us:WhyChooseUs,final_cta:FinalCta};
export default function SkillBridgeEducationTemplate({document,preview=true,onSubmitEnquiry=/** @type {((payload: any) => any) | undefined} */ (undefined),onSubmitUnifiedForm=/** @type {((payload: any) => any) | undefined} */ (undefined),assetUrls={},customerTest=false,onCustomerTest=/** @type {((payload: any) => any) | undefined} */ (undefined)}) {
 const sections=Array.isArray(document?.sections)?document.sections.filter(Boolean):[];
 const header=sections.find(s=>s.type==="header"&&s.enabled!==false);
 const footer=sections.find(s=>s.type==="footer"&&s.enabled!==false);
 const content=sections.filter(s=>s.enabled!==false&&s.type!=="header"&&s.type!=="footer");
 return <div className="skillbridge-template" data-skill-palette={skillPalette(document)} style={skillThemeVariables(document)}>
  {header?<Header section={header} assetUrls={assetUrls}/>:null}
  <main id="main-content">{content.map(section=>{const Component=RENDERERS[section.type];return Component?<Component key={section.id} section={section} assetUrls={assetUrls} preview={preview} customerTest={preview===true&&customerTest===true&&section.type==="enquiry_form"} onCustomerTest={section.type==="enquiry_form"?onCustomerTest:undefined} onSubmitEnquiry={onSubmitEnquiry} onSubmitUnifiedForm={onSubmitUnifiedForm} privacyConfig={document?.privacyConfig}/>:null;})}</main>
  {footer?<Footer section={footer} sections={sections}/>:null}
 </div>;
}
