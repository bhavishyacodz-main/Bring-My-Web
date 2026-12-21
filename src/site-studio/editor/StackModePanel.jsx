/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import React, { useMemo, useState } from "react";
import { CAROUSEL_PARTS, createCarouselSection } from "../parts-library/carousel-parts.js";
import { createNativeSection } from "../parts-library/native-section-library.js";
import NativeSectionLibrary from "../parts-library/NativeSectionLibrary.jsx";
import CarouselPartLibrary from "../parts-library/CarouselPartLibrary.jsx";
import { HERO_DESIGNS, applyHeroDesign } from "../parts-library/hero-designs.js";
import { ABOUT_DESIGNS, applyAboutDesign } from "../parts-library/about-designs.js";
import { SERVICES_DESIGNS, applyServicesDesign } from "../parts-library/services-designs.js";
import "./stack-mode-panel.css";

const safeSuffix = () => {
  const value = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return value.toLowerCase().padEnd(8, "0");
};
const cloneJson = (value) => JSON.parse(JSON.stringify(value));

export default function StackModePanel({ manifest, document, setDocument, assetUrls = {}, onUploadImage, onAssetUploaded, onClose }) {
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [nativeLibraryOpen,setNativeLibraryOpen]=useState(false);
  const [heroLibraryOpen,setHeroLibraryOpen]=useState(false);
  const [aboutLibraryOpen,setAboutLibraryOpen]=useState(false);
  const [servicesLibraryOpen,setServicesLibraryOpen]=useState(false);
  const [notice,setNotice]=useState("");
  const [uploadingSlide,setUploadingSlide]=useState("");
  const [draggingId,setDraggingId]=useState("");
  const definitions=useMemo(()=>new Map(manifest.sections.map(item=>[item.type,item])),[manifest]);
  const packageId=manifest.packageId;
  const sections=Array.isArray(document.sections)?document.sections:[];
  const move=(id,direction)=>setDocument(current=>{
    const next=[...current.sections],indices=next.map((item,index)=>({item,index})).filter(({item})=>item.type!=="header"&&item.type!=="footer").map(({index})=>index);
    const movable=indices.map(index=>next[index]),position=movable.findIndex(item=>item.id===id),target=position+direction;
    if(position<0||target<0||target>=movable.length)return current;
    [movable[position],movable[target]]=[movable[target],movable[position]];
    indices.forEach((index,i)=>{next[index]=movable[i];});
    return {...current,sections:next};
  });
  const reorder=(sourceId,targetId)=>setDocument(current=>{
    const next=[...current.sections],indices=next.map((item,index)=>({item,index})).filter(({item})=>item.type!=="header"&&item.type!=="footer").map(({index})=>index);
    const movable=indices.map(index=>next[index]),from=movable.findIndex(item=>item.id===sourceId),to=movable.findIndex(item=>item.id===targetId);
    if(from<0||to<0||from===to)return current;
    const [item]=movable.splice(from,1);movable.splice(to,0,item);indices.forEach((index,i)=>{next[index]=movable[i];});
    return {...current,sections:next};
  });
  const toggle=(id,enabled)=>setDocument(current=>({...current,sections:current.sections.map(item=>item.id===id?{...item,enabled}:item)}));
  const remove=(id)=>setDocument(current=>{
    const target=current.sections.find(item=>item.id===id);
    const definition=target&&definitions.get(target.type);
    if(!target||definition?.required)return current;
    return {...current,sections:current.sections.filter(item=>item.id!==id)};
  });
  const duplicate=(id)=>setDocument(current=>{
    const index=current.sections.findIndex(item=>item.id===id);
    if(index<0)return current;
    const original=current.sections[index],definition=definitions.get(original.type);
    if(original.type!=="carousel"||definition?.singleton)return current;
    const newId="sec_carousel_"+safeSuffix();
    const copy=cloneJson(original);
    copy.id=newId;
    copy.props.slides=copy.props.slides.map((slide,i)=>({...slide,id:newId+"_slide_"+(i+1)}));
    const next=[...current.sections];next.splice(index+1,0,copy);
    return {...current,sections:next};
  });
  const updateSection=(id,transform)=>setDocument(current=>({...current,sections:current.sections.map(item=>item.id===id?transform(item):item)}));
  const applyHeroLayout=(designId)=>{
    const hero=sections.find(item=>item.type==="hero");
    if(!hero)return;
    updateSection(hero.id,item=>applyHeroDesign(item,designId));
    setHeroLibraryOpen(false);
    setNotice("Hero design updated. Your existing text, buttons and image were preserved.");
  };
  const applyAboutLayout=(designId)=>{
    const about=sections.find(item=>item.type==="about");
    if(!about)return;
    updateSection(about.id,item=>applyAboutDesign(item,designId));
    setAboutLibraryOpen(false);
    setNotice("About design updated. Your story, highlights and image were preserved.");
  };
  const applyServicesLayout=(designId)=>{
    const services=sections.find(item=>item.type==="services");
    if(!services)return;
    updateSection(services.id,item=>applyServicesDesign(item,designId));
    setServicesLibraryOpen(false);
    setNotice("Services design updated. Your service details, links and images were preserved.");
  };
  const addNativeSection=(type)=>{
    const definition=definitions.get(type);if(!definition)return;
    const section=createNativeSection(definition);
    setDocument(current=>{if(current.sections.some(item=>item.type===type))return current;const next=[...current.sections],footerIndex=next.findIndex(item=>item.type==="footer");next.splice(footerIndex<0?next.length:footerIndex,0,section);return {...current,sections:next};});
    setNativeLibraryOpen(false);setNotice((definition.type||type).replace(/_/g," ")+" section added.");
  };
  const addCarousel=({partId,presetId})=>{
    const id="sec_carousel_"+safeSuffix();
    const section=createCarouselSection({id,partId,presetId});
    setDocument(current=>{const next=[...current.sections],footerIndex=next.findIndex(item=>item.type==="footer");next.splice(footerIndex<0?next.length:footerIndex,0,section);return {...current,sections:next};});
    setLibraryOpen(false);setNotice("Carousel added. Select its slides below to customise the content.");
  };
  const addSlide=(section)=>{
    const slides=section.props.slides||[];
    if(slides.length>=20){setNotice("A carousel can contain up to 20 slides.");return;}
    const id=section.id+"_slide_"+safeSuffix();
    const part=CAROUSEL_PARTS.find(item=>item.variant===section.props.variant);
    const freshSlide={id,...(part?.slideDefaults||{title:"New slide",description:"Add your content here.",imageAssetId:"",imageAlt:""})};
    updateSection(section.id,item=>({...item,props:{...item.props,slides:[...item.props.slides,freshSlide]}}));
  };
  const updateSlide=(sectionId,slideId,key,value)=>updateSection(sectionId,item=>({...item,props:{...item.props,slides:item.props.slides.map(slide=>slide.id===slideId?{...slide,[key]:value}:slide)}}));
  const uploadSlideImage=async(sectionId,slideId,event)=>{
    const input=event.currentTarget,file=input.files?.[0];if(!file)return;
    if(typeof onUploadImage!=="function"){setNotice("Image upload is unavailable in this workspace.");input.value="";return;}
    if(!file.type.startsWith("image/")||file.size>8*1024*1024){setNotice("Choose an image file smaller than 8 MB.");input.value="";return;}
    setUploadingSlide(slideId);setNotice("");
    try{const result=await onUploadImage(file);if(!result?.assetId||!result?.publicUrl)throw new Error("The image service returned an invalid asset.");updateSlide(sectionId,slideId,"imageAssetId",result.assetId);onAssetUploaded?.(result);setNotice("Slide image uploaded.");}
    catch(error){setNotice(error?.message||"Could not upload this slide image.");}
    finally{setUploadingSlide("");input.value="";}
  };
  const removeSlide=(section,slideId)=>{
    if(section.props.slides.length<=1){setNotice("Keep at least one slide in a carousel.");return;}
    updateSection(section.id,item=>({...item,props:{...item.props,slides:item.props.slides.filter(slide=>slide.id!==slideId)}}));
  };
  const moveSlide=(section,slideId,direction)=>updateSection(section.id,item=>{
    const slides=[...item.props.slides],index=slides.findIndex(slide=>slide.id===slideId),target=index+direction;
    if(index<0||target<0||target>=slides.length)return item;
    [slides[index],slides[target]]=[slides[target],slides[index]];
    return {...item,props:{...item.props,slides}};
  });
  return <div className="ss-stack-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose?.();}}>
    <aside className="ss-stack-panel" role="dialog" aria-modal="true" aria-label="Stack Mode">
      <header className="ss-stack-head"><div><span>STRUCTURE EDITOR</span><h2>Stack Mode</h2><p>Arrange sections and customise ready-made parts.</p></div><button type="button" onClick={onClose} aria-label="Close Stack Mode">×</button></header>
      <div className="ss-stack-actions"><div><button type="button" onClick={()=>setNativeLibraryOpen(true)}>＋ Add section</button><button type="button" onClick={()=>setLibraryOpen(true)}>＋ Carousel &amp; slider</button><button type="button" onClick={()=>setHeroLibraryOpen(true)} disabled={!sections.some(item=>item.type==="hero")}>Hero designs</button><button type="button" onClick={()=>setAboutLibraryOpen(true)} disabled={!sections.some(item=>item.type==="about")}>About designs</button><button type="button" onClick={()=>setServicesLibraryOpen(true)} disabled={!sections.some(item=>item.type==="services")}>Services designs</button></div><span>{sections.length} sections</span></div>
      {notice?<p className="ss-stack-notice" role="status">{notice}</p>:null}
      <ol className="ss-stack-list" aria-label="Ordered website sections">
        {sections.map((section,index)=>{
          const definition=definitions.get(section.type),required=definition?.required===true;
          const movableSections=sections.filter(item=>item.type!=="header"&&item.type!=="footer");
          const movableIndex=movableSections.findIndex(item=>item.id===section.id);
          return <li key={section.id} draggable={section.type!=="header"&&section.type!=="footer"} onDragStart={event=>{if(section.type==="header"||section.type==="footer"){event.preventDefault();return;}setDraggingId(section.id);event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",section.id);}} onDragOver={event=>{if(draggingId&&draggingId!==section.id){event.preventDefault();event.dataTransfer.dropEffect="move";}}} onDrop={event=>{event.preventDefault();const source=event.dataTransfer.getData("text/plain")||draggingId;if(source)reorder(source,section.id);setDraggingId("");}} onDragEnd={()=>setDraggingId("")} className={"ss-stack-item"+(section.enabled===false?" is-hidden":"")+(draggingId===section.id?" is-dragging":"")}>
            <div className="ss-stack-item__top"><span className="ss-stack-index">{String(index+1).padStart(2,"0")}</span><div className="ss-stack-item__name"><strong>{section.props?.title||definition?.type||section.type}</strong><small>{section.type==="carousel"?"Ready-made carousel · "+section.props.variant:section.type.replace(/_/g," ")}</small></div><span className="ss-stack-state">{section.enabled===false?"Hidden":"Visible"}</span></div>
            <div className="ss-stack-item__controls">
              <button type="button" onClick={()=>move(section.id,-1)} disabled={movableIndex<=0||section.type==="header"||section.type==="footer"} aria-label={"Move "+section.type+" up"}>↑</button>
              <button type="button" onClick={()=>move(section.id,1)} disabled={movableIndex===movableSections.length-1||section.type==="header"||section.type==="footer"} aria-label={"Move "+section.type+" down"}>↓</button>
              <button type="button" onClick={()=>toggle(section.id,section.enabled===false)} disabled={required} aria-label={section.enabled===false?"Show section":"Hide section"}>{section.enabled===false?"Show":"Hide"}</button>
              {section.type==="carousel"?<button type="button" onClick={()=>duplicate(section.id)}>Duplicate</button>:null}
              <button type="button" onClick={()=>remove(section.id)} disabled={required} aria-label={"Delete "+section.type}>Delete</button>
            </div>
            {section.type==="carousel"?<div className="ss-stack-carousel-editor">
              <label>Section heading<input value={section.props.title||""} maxLength={180} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,title:event.target.value}}))}/></label>
              <label>Supporting text<textarea value={section.props.subtitle||""} maxLength={600} rows={2} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,subtitle:event.target.value}}))}/></label>
              <label>Design style<select value={section.props.preset} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,preset:event.target.value}}))}>{["minimal","modern","elegant","editorial","creative","full-width","compact-cards"].map(p=><option key={p} value={p}>{p.replace(/-/g," ")}</option>)}</select></label>
              <div className="ss-stack-settings">
                <strong>Carousel behaviour</strong>
                <label>Cards on desktop<select value={section.props.settings.visibleDesktop} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,visibleDesktop:Number(event.target.value)}}}))}>{[1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
                <label>Cards on tablet<select value={section.props.settings.visibleTablet} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,visibleTablet:Number(event.target.value)}}}))}>{[1,2,3].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
                <label>Cards on mobile<select value={section.props.settings.visibleMobile} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,visibleMobile:Number(event.target.value)}}}))}>{[1,2].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
                <label>Card spacing<select value={section.props.settings.spacing} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,spacing:event.target.value}}}))}>{["compact","comfortable","spacious"].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
                <label>Image ratio<select value={section.props.settings.aspectRatio} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,aspectRatio:event.target.value}}}))}>{["square","landscape","portrait","wide"].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
                <label>Image fit<select value={section.props.settings.imageFit} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,imageFit:event.target.value}}}))}>{["cover","contain"].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
                <label className="ss-stack-toggle"><input type="checkbox" checked={section.props.settings.autoplay} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,autoplay:event.target.checked}}}))}/> Autoplay</label>
                <label>Autoplay speed<select value={section.props.settings.autoplaySpeed} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,autoplaySpeed:Number(event.target.value)}}}))}>{[3000,4000,5000,7000,9000].map(v=><option key={v} value={v}>{v/1000}s</option>)}</select></label>
                <label className="ss-stack-toggle"><input type="checkbox" checked={section.props.settings.arrows} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,arrows:event.target.checked}}}))}/> Show arrows</label>
                <label className="ss-stack-toggle"><input type="checkbox" checked={section.props.settings.dots} onChange={event=>updateSection(section.id,item=>({...item,props:{...item.props,settings:{...item.props.settings,dots:event.target.checked}}}))}/> Show pagination dots</label>
              </div>
              <div className="ss-stack-slides-head"><strong>Slides ({section.props.slides.length}/20)</strong><button type="button" onClick={()=>addSlide(section)} disabled={section.props.slides.length>=20}>＋ Add slide</button></div>
              {section.props.slides.map((slide,slideIndex)=><article className="ss-stack-slide" key={slide.id}>
                {assetUrls[slide.imageAssetId]?<img className="ss-stack-slide__image" src={assetUrls[slide.imageAssetId]} alt={slide.imageAlt||"Carousel slide preview"} loading="lazy"/>:null}
                <div className="ss-stack-slide__head"><strong>Slide {slideIndex+1}</strong><div><button type="button" onClick={()=>moveSlide(section,slide.id,-1)} disabled={slideIndex===0} aria-label="Move slide up">↑</button><button type="button" onClick={()=>moveSlide(section,slide.id,1)} disabled={slideIndex===section.props.slides.length-1} aria-label="Move slide down">↓</button><button type="button" onClick={()=>removeSlide(section,slide.id)} disabled={section.props.slides.length<=1}>Remove</button></div></div>
                <label>Heading<input value={section.props.variant==="testimonial"?(slide.authorName||""):(slide.title||"")} maxLength={180} onChange={event=>updateSlide(section.id,slide.id,section.props.variant==="testimonial"?"authorName":"title",event.target.value)}/></label>
                {section.props.variant==="testimonial"?<><label>Customer quote<textarea rows={3} value={slide.quote||""} maxLength={1200} onChange={event=>updateSlide(section.id,slide.id,"quote",event.target.value)}/></label><label>Role<input value={slide.authorRole||""} maxLength={120} onChange={event=>updateSlide(section.id,slide.id,"authorRole",event.target.value)}/></label></>:<><label>Eyebrow / small label<input value={slide.eyebrow||""} maxLength={100} onChange={event=>updateSlide(section.id,slide.id,"eyebrow",event.target.value)}/></label><label>Description<textarea rows={3} value={slide.description||""} maxLength={1200} onChange={event=>updateSlide(section.id,slide.id,"description",event.target.value)}/></label></>}
                {["product","card"].includes(section.props.variant)?<label>Price / highlight<input value={slide.price||""} maxLength={80} onChange={event=>updateSlide(section.id,slide.id,"price",event.target.value)}/></label>:null}
                <label>Slide image<input type="file" accept="image/*" disabled={uploadingSlide===slide.id} onChange={event=>uploadSlideImage(section.id,slide.id,event)}/><small>{uploadingSlide===slide.id?"Uploading…":slide.imageAssetId?"Image selected":"Choose an image (max 8 MB)"}</small></label>
                <label>Image description<input value={slide.imageAlt||""} maxLength={200} onChange={event=>updateSlide(section.id,slide.id,"imageAlt",event.target.value)}/></label>
                <label>Link URL<input value={slide.href||""} maxLength={500} onChange={event=>updateSlide(section.id,slide.id,"href",event.target.value)}/></label>
                <label>Button label<input value={slide.buttonLabel||""} maxLength={80} onChange={event=>updateSlide(section.id,slide.id,"buttonLabel",event.target.value)}/></label>
              </article>)}
            </div>:null}
          </li>;
        })}
      </ol>
      {nativeLibraryOpen?<div className="ss-stack-library-wrap"><NativeSectionLibrary manifest={manifest} document={document} onChoose={addNativeSection} onClose={()=>setNativeLibraryOpen(false)}/></div>:null}
      {libraryOpen?<div className="ss-stack-library-wrap"><CarouselPartLibrary packageId={packageId} onChoose={addCarousel} onClose={()=>setLibraryOpen(false)}/></div>:null}
      {servicesLibraryOpen?<div className="ss-stack-library-wrap ss-stack-hero-library-wrap"><section className="ss-stack-hero-library" role="dialog" aria-modal="true" aria-label="Services design library">
        <header><div><span>READY-MADE WEBSITE PARTS</span><h2>Choose a Services design</h2><p>Preview different service layouts. Your service details, links and images stay in place.</p></div><button type="button" onClick={()=>setServicesLibraryOpen(false)} aria-label="Close Services design library">×</button></header>
        <div className="ss-stack-hero-grid">{SERVICES_DESIGNS.map(design=>{
          const current=sections.find(item=>item.type==="services")?.props?.layoutVariant||"cards";
          return <article className={"ss-stack-hero-card"+(current===design.id?" is-current":"")} key={design.id}>
            <div className={"ss-stack-services-preview ss-stack-services-preview--"+design.id} aria-hidden="true"><span/><i/><b/><em/></div>
            <div className="ss-stack-hero-card__copy"><small>{design.category}</small><strong>{design.name}</strong><p>{design.description}</p><button type="button" aria-pressed={current===design.id} onClick={()=>applyServicesLayout(design.id)}>{current===design.id?"Current design":"Use this design"}</button></div>
          </article>;
        })}</div>
      </section></div>:null}
      {aboutLibraryOpen?<div className="ss-stack-library-wrap ss-stack-hero-library-wrap"><section className="ss-stack-hero-library" role="dialog" aria-modal="true" aria-label="About design library">
        <header><div><span>READY-MADE WEBSITE PARTS</span><h2>Choose an About design</h2><p>Preview different story layouts. Your text, highlights and image stay in place.</p></div><button type="button" onClick={()=>setAboutLibraryOpen(false)} aria-label="Close About design library">×</button></header>
        <div className="ss-stack-hero-grid">{ABOUT_DESIGNS.map(design=>{
          const current=sections.find(item=>item.type==="about")?.props?.layoutVariant||"split";
          return <article className={"ss-stack-hero-card"+(current===design.id?" is-current":"")} key={design.id}>
            <div className={"ss-stack-about-preview ss-stack-about-preview--"+design.id} aria-hidden="true"><span/><i/><b/><em/></div>
            <div className="ss-stack-hero-card__copy"><small>{design.category}</small><strong>{design.name}</strong><p>{design.description}</p><button type="button" aria-pressed={current===design.id} onClick={()=>applyAboutLayout(design.id)}>{current===design.id?"Current design":"Use this design"}</button></div>
          </article>;
        })}</div>
      </section></div>:null}
      {heroLibraryOpen?<div className="ss-stack-library-wrap ss-stack-hero-library-wrap"><section className="ss-stack-hero-library" role="dialog" aria-modal="true" aria-label="Hero design library">
        <header><div><span>READY-MADE WEBSITE PARTS</span><h2>Choose a hero design</h2><p>Preview different layouts. Your existing hero content stays in place.</p></div><button type="button" onClick={()=>setHeroLibraryOpen(false)} aria-label="Close hero design library">×</button></header>
        <div className="ss-stack-hero-grid">{HERO_DESIGNS.map(design=>{
          const current=sections.find(item=>item.type==="hero")?.props?.layoutVariant||"split";
          return <article className={"ss-stack-hero-card"+(current===design.id?" is-current":"")} key={design.id}>
            <div className={"ss-stack-hero-preview ss-stack-hero-preview--"+design.id} aria-hidden="true"><span/><i/><b/><em/></div>
            <div className="ss-stack-hero-card__copy"><small>{design.category}</small><strong>{design.name}</strong><p>{design.description}</p><button type="button" aria-pressed={current===design.id} onClick={()=>applyHeroLayout(design.id)}>{current===design.id?"Current design":"Use this design"}</button></div>
          </article>;
        })}</div>
      </section></div>:null}
    </aside>
  </div>;
}
