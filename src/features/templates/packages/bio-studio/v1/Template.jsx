import React from "react";
import Image from "next/image";
import { CustomerPreviewLink } from "../../../template-runtime.jsx";
import { safeCustomerHref } from "../../../customer-url";
import { recoverSampleImage, sampleImageFallback } from "../../../sample-preview.js";
import { imagePlaceholderLabel } from "../../../image-accessibility.js";

import {resolveBioDesign,bioThemeVariables} from "./design-presets.js";
import { whatsappLink } from "@/lib/whatsapp-link.js";
import "./styles.css";
const bind = path => ({"data-av-path":path,"data-bmw-id":"bio-"+path.replace(/[^a-z0-9]+/gi,"-")});
const safeHref = value => safeCustomerHref(value, "");
function Link({href,children,...props}){return href?<CustomerPreviewLink href={href} {...props}>{children}</CustomerPreviewLink>:<span {...props}>{children}</span>;}
function BioEnquiryForm({onSubmitEnquiry,preview,copy={}}) {
 const [busy,setBusy]=React.useState(false),[success,setSuccess]=React.useState(""),[error,setError]=React.useState("");
 const submit=async(event)=>{
  event.preventDefault();
  if(preview||busy||typeof onSubmitEnquiry!=="function")return;
  const form=event.currentTarget,data=new FormData(form);
  const payload={name:String(data.get("name")||"").trim(),email:String(data.get("email")||"").trim(),phone:String(data.get("phone")||"").trim(),message:String(data.get("message")||"").trim(),consent:data.get("consent")==="on",website:String(data.get("website")||"")};
  if(!payload.email&&!payload.phone){setError("Please provide an email address or phone number so the owner can respond.");return;}
  setBusy(true);setError("");setSuccess("");
  try{await onSubmitEnquiry(payload);form.reset();setSuccess(copy.successMessage||"Thank you. Your enquiry has been received.");}
  catch(reason){setError(reason instanceof Error?reason.message:"We couldn't send your enquiry just now. Please try again.");}
  finally{setBusy(false);}
 };
 return <div className="bio-enquiry-card"><div>
  <small data-av-path="props.enquiryEyebrow">{copy.enquiryEyebrow||"GET IN TOUCH"}</small>
  <h3 data-av-path="props.enquiryTitle">{copy.enquiryTitle||"Send an enquiry"}</h3>
  <p data-av-path="props.enquiryDescription">{copy.enquiryDescription||"Share your details and the website owner will get back to you."}</p>
 </div><form onSubmit={submit}>
  <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="bio-enquiry-honeypot"/>
  <label><span data-av-path="props.nameLabel">{copy.nameLabel||"Your name"}</span><input name="name" type="text" autoComplete="name" maxLength={100} required disabled={preview||busy}/></label>
  <label><span data-av-path="props.emailLabel">{copy.emailLabel||"Email address"}</span> <span data-av-path="props.emailHint">{copy.emailHint||"(optional if you provide a phone number)"}</span><input name="email" type="email" autoComplete="email" maxLength={254} disabled={preview||busy}/></label>
  <label><span data-av-path="props.phoneLabel">{copy.phoneLabel||"Phone number"}</span> <span data-av-path="props.phoneHint">{copy.phoneHint||"(optional if you provide an email)"}</span><input name="phone" type="tel" autoComplete="tel" maxLength={30} disabled={preview||busy}/></label>
  <label><span data-av-path="props.messageLabel">{copy.messageLabel||"How can we help?"}</span><textarea name="message" rows={4} maxLength={4000} disabled={preview||busy}/></label>
  <label className="bio-enquiry-consent"><input name="consent" type="checkbox" required disabled={preview||busy}/><span data-av-path="props.consentLabel">{copy.consentLabel||"I agree that the website owner may use these details to respond to my enquiry."}</span></label>
  <button className="bio-button" type="submit" disabled={preview||busy}>{busy?(copy.sendingLabel||"Sending…"):(copy.submitLabel||"Send enquiry")}</button>
  {success?<p className="bio-enquiry-success" role="status" aria-live="polite" data-av-path="props.successMessage">{success}</p>:null}
  {error?<p className="bio-enquiry-error" role="alert">{error}</p>:null}
  {preview?<p className="bio-enquiry-note" data-av-path="props.previewMessage">{copy.previewMessage||"Preview only. Enquiries are delivered from the published website."}</p>:null}
 </form></div>;
}
 const [busy,setBusy]=React.useState(false),[success,setSuccess]=React.useState(""),[error,setError]=React.useState("");
 const submit=async(event)=>{
  event.preventDefault();
  if(preview||busy||typeof onSubmitEnquiry!=="function")return;
  const form=event.currentTarget,data=new FormData(form);
  const payload={name:String(data.get("name")||"").trim(),email:String(data.get("email")||"").trim(),phone:String(data.get("phone")||"").trim(),message:String(data.get("message")||"").trim(),consent:data.get("consent")==="on",website:String(data.get("website")||"")};
  if(!payload.email&&!payload.phone){setError("Please provide an email address or phone number so the owner can respond.");return;}
  setBusy(true);setError("");setSuccess("");
  try{await onSubmitEnquiry(payload);form.reset();setSuccess("Thank you. Your enquiry has been received.");}
  catch(reason){setError(reason instanceof Error?reason.message:"We couldn't send your enquiry just now. Please try again.");}
  finally{setBusy(false);}
 };
 return <div className="bio-enquiry-card"><div><small>GET IN TOUCH</small><h3>Send an enquiry</h3><p>Share your details and the website owner will get back to you.</p></div><form onSubmit={submit}><input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="bio-enquiry-honeypot"/><label>Your name<input name="name" type="text" autoComplete="name" maxLength={100} required disabled={preview||busy}/></label><label>Email address <span>(optional if you provide a phone number)</span><input name="email" type="email" autoComplete="email" maxLength={254} disabled={preview||busy}/></label><label>Phone number <span>(optional if you provide an email)</span><input name="phone" type="tel" autoComplete="tel" maxLength={30} disabled={preview||busy}/></label><label>How can we help?<textarea name="message" rows={4} maxLength={4000} disabled={preview||busy}/></label><label className="bio-enquiry-consent"><input name="consent" type="checkbox" required disabled={preview||busy}/><span>I agree that the website owner may use these details to respond to my enquiry.</span></label><button className="bio-button" type="submit" disabled={preview||busy}>{busy?"Sending…":"Send enquiry"}</button>{success?<p className="bio-enquiry-success" role="status" aria-live="polite">{success}</p>:null}{error?<p className="bio-enquiry-error" role="alert">{error}</p>:null}{preview?<p className="bio-enquiry-note">Preview only. Enquiries are delivered from the published website.</p>:null}</form></div>;
}
function Photo({id,alt,path,urls,profile=false}){const src=urls[id];const [failedSource,setFailedSource]=React.useState("");const failed=Boolean(src&&failedSource===src);const available=Boolean(src&&!failed);return <div className={"bio-photo"+(profile?" bio-avatar":"")+(available?"":" bio-photo--empty")} role={available?undefined:"img"} aria-label={available?undefined:imagePlaceholderLabel(failed?"Image unavailable":"Add photo",alt)} {...bind(path)}>{available?<Image key={src} src={src} width={1200} height={1200} unoptimized onError={event=>{if(!recoverSampleImage(event,id))setFailedSource(src);}} data-sample-fallback={sampleImageFallback(id)} referrerPolicy="no-referrer" alt={alt||""} loading={profile?"eager":"lazy"} decoding="async" sizes={profile?"96px":"(max-width: 720px) 50vw, 360px"} style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span>{failed?"Image unavailable · Replace photo":profile?"Your logo":"Add photo"}</span>}</div>;}
/** @param {{document: any, assetUrls?: Record<string,string>, preview?: boolean, previewContextDocument?: any, onSubmitEnquiry?: (payload: Record<string,unknown>) => void | Promise<void>}} props */
export default function BioStudioTemplate(props){
 const {document,assetUrls={},preview=true,previewContextDocument,onSubmitEnquiry}=props;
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
 case "hero":return <section key={section.id} {...common} className="bio-section bio-intro"><div className="bio-hero-copy"><small {...bind("props.eyebrow")}>{p.eyebrow}</small><h2 {...bind("props.headline")}>{p.headline}</h2><p {...bind("props.subheadline")}>{p.subheadline}</p></div><Photo id={p.heroImageAssetId} alt={p.heroImageAlt} path="props.heroImageAssetId" urls={assetUrls}/><span hidden {...bind("props.heroImageAlt")}/><span hidden {...bind("props.layoutVariant")}/><div className="bio-hero-actions"><Link className="bio-button" href={safeHref(p.primaryCtaHref)} {...bind("props.primaryCtaLabel")}>{p.primaryCtaLabel}</Link><span hidden {...bind("props.primaryCtaHref")}/><Link className="bio-secondary" href={link||safeHref(p.secondaryCtaHref)} {...bind("props.secondaryCtaLabel")}>{p.secondaryCtaLabel}</Link><span hidden {...bind("props.secondaryCtaHref")}/></div></section>;
 case "products":case "services":return <section key={section.id} {...common} className="bio-section"><h2 {...bind("props.title")}>{p.title}</h2><p {...bind("props.subtitle")}>{p.subtitle}</p><div className="bio-grid">{(p.items||[]).map(item=>{const base="props.items.@"+item.id+".",isProduct=section.type==="products";return <article key={item.id} className="bio-card" data-bio-item-id={preview?item.id:undefined}><Photo id={item.assetId} alt={item.altText||item.title} path={base+"assetId"} urls={assetUrls}/><span hidden {...bind(base+"altText")}/><div className="bio-card-copy"><h3 {...bind(base+"title")}>{item.title}</h3><p {...bind(base+"description")}>{item.description}</p>{isProduct?<><strong {...bind(base+"price")}>{item.price}</strong><small {...bind(base+"priceNote")}>{item.priceNote}</small></>:<><small {...bind(base+"label")}>{item.label}</small><strong {...bind(base+"priceOrMeta")}>{item.priceOrMeta}</strong></>}<Link className="bio-button" href={whatsappLink(contact.whatsapp,item)||safeHref(item.ctaHref)||"#sec_contact_info"} {...bind(base+(isProduct?"ctaLabel":"ctaHref"))}>{isProduct?(link?item.ctaLabel||"Ask on WhatsApp":!item.ctaLabel||item.ctaLabel==="Ask on WhatsApp"?"Ask about product":item.ctaLabel):"Enquire"}</Link>{isProduct?<span hidden {...bind(base+"ctaHref")}/>:null}</div></article>;})}</div></section>;
 case "about":return <section key={section.id} {...common} className="bio-section bio-about"><div className="bio-about-copy"><small {...bind("props.eyebrow")}>{p.eyebrow}</small><h2 {...bind("props.title")}>{p.title}</h2><p {...bind("props.body")}>{p.body}</p></div><Photo id={p.imageAssetId} alt={p.imageAlt} path="props.imageAssetId" urls={assetUrls}/><span hidden {...bind("props.imageAlt")}/><div className="bio-about-highlights">{(p.highlights||[]).map(i=><p key={i.id}><strong {...bind("props.highlights.@"+i.id+".value")}>{i.value}</strong> <span {...bind("props.highlights.@"+i.id+".label")}>{i.label}</span></p>)}</div></section>;
 case "testimonials":return <section key={section.id} {...common} className="bio-section"><h2 {...bind("props.title")}>{p.title}</h2>{(p.items||[]).map(i=><blockquote key={i.id}><p {...bind("props.items.@"+i.id+".quote")}>{i.quote}</p><strong {...bind("props.items.@"+i.id+".authorName")}>{i.authorName}</strong><small {...bind("props.items.@"+i.id+".authorRole")}>{i.authorRole}</small></blockquote>)}</section>;
 case "contact_info":return <section key={section.id} {...common} className="bio-section bio-contact"><h2 {...bind("props.title")}>{p.title}</h2><strong {...bind("props.noteTitle")}>{p.noteTitle}</strong><p {...bind("props.noteBody")}>{p.noteBody}</p><p {...bind("props.addressLine")}>{p.addressLine}</p>{link?<Link className="bio-button" href={link} {...bind("props.whatsapp")}><span data-av-path="props.whatsappCtaLabel">{p.whatsappCtaLabel||"Message on WhatsApp"}</span></Link>:<p {...bind("props.whatsapp")}><span data-av-path="props.whatsappUnavailableLabel">{p.whatsappUnavailableLabel||"WhatsApp not configured"}</span></p>}<p {...bind("props.phone")}>{p.phone}</p><p {...bind("props.email")}>{p.email}</p><Link href={safeHref(p.website)} {...bind("props.website")}>{p.website}</Link> {(p.businessHours||[]).map(i=><p key={i.id}><span {...bind("props.businessHours.@"+i.id+".days")}>{i.days}</span> <span {...bind("props.businessHours.@"+i.id+".hours")}>{i.hours}</span></p>)}{(preview||onSubmitEnquiry)?<BioEnquiryForm onSubmitEnquiry={onSubmitEnquiry} preview={preview} copy={p}/>:null}</section>;
 case "footer":return <footer key={section.id} {...common} className="bio-footer"><strong data-av-path="props.brandName" data-av-section-id={context.find(s=>s.type==="header")?.id}>{brand.brandName}</strong><p {...bind("props.tagline")}>{p.tagline}</p><nav aria-label="Social links">{(p.socialLinks||[]).map(i=><Link key={i.id} href={safeHref(i.url)} {...bind("props.socialLinks.@"+i.id+".title")}>{i.title}<span hidden {...bind("props.socialLinks.@"+i.id+".url")}/></Link>)}</nav><small {...bind("props.copyrightText")}>{p.copyrightText}</small></footer>;
 default:return null;
 }} )}
 </main></div>;
}
