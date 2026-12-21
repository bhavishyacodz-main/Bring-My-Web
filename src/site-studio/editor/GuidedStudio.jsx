import React,{useState,useEffect,useRef} from "react";
import {createPortal} from "react-dom";
import {ArrowRight,Check,Monitor,Smartphone} from "lucide-react";
import {CustomerPreviewContext} from "./CustomerPreviewLink.jsx";
import {guidedQuestions,guidedAnswerValid,guidedPalettes,guidedCurrentPalette} from "./guided-studio.js";
import {bioTabStorage} from "../packages/bio-studio/draft-recovery.js";
import {focusGuidedStep} from "./guided-step-focus.mjs";
import {guidedAnswerFeedback} from "./guided-answer-feedback.mjs";
const FRAME_HTML='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Guided website preview</title></head><body><div id="guided-site-root"></div></body></html>';
export default function GuidedStudio({manifest,document,display,Renderer,device,onDevice,onAnswer,onPalette,onDone,onSave,canSave,status,busy,error,progressKey=""}){
 const packageId=manifest.packageId;
 const questions=guidedQuestions(packageId,document,manifest),palettes=guidedPalettes(packageId),currentPalette=guidedCurrentPalette(packageId,document);
 const progressStorageKey=progressKey?"bmw-guided-progress-v1:"+progressKey:"";
 const [step,setStep]=useState(()=>{try{const value=Number(bioTabStorage()?.getItem(progressStorageKey));return progressStorageKey&&Number.isInteger(value)&&value>=0?Math.min(value,questions.length+1):0;}catch{return 0;}}),[touched,setTouched]=useState({}),[mount,setMount]=useState(null),[frameError,setFrameError]=useState(false),[availableSize,setAvailableSize]=useState({width:0,height:0});
 useEffect(()=>{if(!progressStorageKey)return;try{bioTabStorage()?.setItem(progressStorageKey,String(step));}catch{}},[progressStorageKey,step]);
 const headingRef=useRef(null),previousStep=useRef(step);
 useEffect(()=>{focusGuidedStep(headingRef.current,previousStep.current,step);previousStep.current=step;},[step]);
 const frame=useRef(null),holder=useRef(null),[autoMobile,setAutoMobile]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(max-width:760px)").matches);
 useEffect(()=>{const media=window.matchMedia("(max-width:760px)");const update=()=>setAutoMobile(media.matches);media.addEventListener("change",update);return()=>media.removeEventListener("change",update);},[]);
 const mobile=device==="mobile"||(device==="auto"&&autoMobile),width=mobile?390:1024,scale=availableSize.width?Math.min(1,availableSize.width/width):1;
 const frameHeight=Math.max(1,Math.floor((availableSize.height||320)/scale));
 useEffect(()=>{const node=holder.current;if(!node)return;const update=()=>setAvailableSize(current=>current.width===node.clientWidth&&current.height===node.clientHeight?current:{width:node.clientWidth,height:node.clientHeight});update();const observer=new ResizeObserver(update);observer.observe(node);return()=>observer.disconnect();},[]);
 const attach=()=>{try{const doc=frame.current?.contentDocument,root=doc?.getElementById("guided-site-root");if(!root)throw Error("Preview unavailable");for(const node of window.document.head.querySelectorAll('style,link[rel="stylesheet"]'))doc.head.appendChild(node.cloneNode(true));const style=doc.createElement("style");style.textContent="html,body{margin:0;padding:0;min-height:100%;background:white}#guided-site-root{min-height:100vh}";doc.head.appendChild(style);setMount(root);setFrameError(false);}catch{setMount(null);setFrameError(true);}};
 const q=questions[step],styleStep=step===questions.length,finished=step>questions.length,total=questions.length+1;
 const value=q&&(touched[q.id]||q.value!==q.starter?q.value:"");
 const answerValid=Boolean(q&&guidedAnswerValid(packageId,q,value));
 const feedback=guidedAnswerFeedback(q,value,answerValid,Boolean(q&&touched[q.id]));
 const answerDescription="guided-answer-hint guided-answer-feedback"+(feedback?.count!==null?" guided-answer-count":"");
 // Keep the relevant part of the real website in view when the question changes.
 // Never move the outer editor or steal focus from an input while typing.
 const previewTarget=q?.type||(styleStep?"hero":"header");
 const previewTargetId=document.sections.find(s=>s.type===previewTarget&&s.enabled!==false)?.id;
 useEffect(()=>{const win=mount?.ownerDocument.defaultView;if(!win)return;const target=previewTargetId&&mount.ownerDocument.getElementById(previewTargetId);const y=target?target.getBoundingClientRect().top+win.scrollY:0;win.scrollTo({top:Math.max(0,y),behavior:"instant"});},[mount,previewTargetId,step,mobile]);
 const next=()=>{if(!busy&&(styleStep||answerValid))setStep(s=>Math.min(s+1,total));};
 const stop=event=>{event.preventDefault();event.stopPropagation();};
 const stopLink=event=>{if(event.target.closest?.("a"))stop(event);};
 return <main className="guided-studio" data-theme="light">
  <header className="guided-header"><strong>Studio.</strong><span>Guided experience</span><div className="guided-devices" aria-label="Preview size"><button type="button" aria-label="Desktop canvas" aria-pressed={!mobile} onClick={()=>onDevice("desktop")}><Monitor size={17}/></button><button type="button" aria-label="Mobile canvas" aria-pressed={mobile} onClick={()=>onDevice("mobile")}><Smartphone size={17}/></button></div></header>
  <div className="guided-layout">
   <section className="guided-preview" aria-label="Live website preview"><div ref={holder} className="guided-preview-scroll" data-device={mobile?"mobile":"desktop"}><div className="guided-frame-fit" style={{width:width*scale,height:Math.floor(frameHeight*scale)}}><iframe ref={frame} title="Guided website preview" className="guided-preview-frame" sandbox="allow-same-origin" srcDoc={FRAME_HTML} onLoad={attach} style={{width,height:frameHeight,transform:"scale("+scale+")"}}/></div>{!mount&&<p role="status" className="guided-frame-status">{frameError?"Preview unavailable. Open the editor to continue.":"Preparing your website…"}</p>}{mount&&createPortal(<div className="guided-preview-site" onClickCapture={stop} onSubmitCapture={stop} onAuxClickCapture={stop} onContextMenuCapture={stopLink} onDragStartCapture={stopLink}><CustomerPreviewContext.Provider value={true}>{Renderer?<Renderer document={display.document} preview assetUrls={display.assetUrls}/>:<p>Website preview unavailable.</p>}</CustomerPreviewContext.Provider></div>,mount)}</div><small>Live draft preview · Scroll to explore · Sample images are illustrative</small></section>
   <section className="guided-question" aria-label="Website setup">
    <div className="guided-kicker"><span>{finished?"SETUP COMPLETE":"GETTING STARTED · "+(step+1)+" OF "+total}</span><button type="button" disabled={busy} onClick={onDone}>{finished?"Done":"Skip setup"}</button></div>
    {!finished&&<div className="guided-progress" role="progressbar" aria-label="Website setup progress" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step+1} aria-valuetext={"Step "+(step+1)+" of "+total}>{Array.from({length:total},(_,i)=><span key={i} data-active={i<=step} aria-hidden="true"/>)}</div>}
    {q?<><h1 ref={headingRef} tabIndex={-1}>{q.title}</h1><p>{q.prompt}</p><label className="guided-input-label" htmlFor="guided-answer">{q.id==="name"?packageId==="tpl_biostudio_v1"?"Business name":packageId==="tpl_rentanything_auto_v1"?"Rental business name":"Academy name":q.id==="story"?"Your introduction":q.id==="city"?"Operating city":q.id==="pickup"?"Vehicle pickup location":q.id==="policy"?"Booking and pickup policy":packageId==="tpl_biostudio_v1"?"WhatsApp number":"Contact number"}</label>{(q.id==="story"||q.id==="policy")?<textarea id="guided-answer" aria-describedby={answerDescription} aria-invalid={feedback.invalid||undefined} rows={4} maxLength={q.max} disabled={busy} value={value} placeholder={q.placeholder} onChange={event=>{setTouched(t=>({...t,[q.id]:true}));onAnswer(q.id,event.target.value);}}/>:<input id="guided-answer" aria-describedby={answerDescription} aria-invalid={feedback.invalid||undefined} autoComplete={q.id==="contact"?"tel":q.id==="city"?"address-level2":"organization"} type={q.id==="contact"?"tel":"text"} maxLength={q.max} disabled={busy} value={value} placeholder={q.placeholder} onChange={event=>{setTouched(t=>({...t,[q.id]:true}));onAnswer(q.id,event.target.value);}}/>}<div className="qc-guided-answer-notes"><div id="guided-answer-hint">{feedback.hint}</div>{feedback.count!==null&&<span id="guided-answer-count" className="qc-guided-count">{feedback.count}</span>}<div id="guided-answer-feedback" className="qc-guided-feedback" role="status" aria-live="polite">{feedback.message}</div></div></>:styleStep?<><h1 ref={headingRef} tabIndex={-1}>Give it your personality.</h1><p>Choose a feeling for your website.</p><div className="guided-palettes" role="group" aria-label="Website colour palettes">{palettes.map(p=><button type="button" key={p.id} aria-pressed={currentPalette===p.id} disabled={busy} onClick={()=>onPalette(p.id)}><span aria-hidden="true" style={{background:p.background,color:p.foreground}}>Aa</span>{p.label}</button>)}</div><small>Keep your current look or choose a new one.</small></>:<><Check className="guided-complete-icon" size={35}/><h1 ref={headingRef} tabIndex={-1}>Your website is taking shape.</h1><p>Continue personalizing your {packageId==="tpl_biostudio_v1"?"products":packageId==="tpl_rentanything_auto_v1"?"vehicles, pickup details and rental instructions":"courses"}, images and website content in Studio. Start with Design to explore layouts.</p><p className="qc-guided-next-step">Opening the editor does not publish your website. Save your draft to store your changes; publishing is a separate step.</p><button className="guided-back" type="button" disabled={busy} onClick={()=>setStep(0)}>Review setup answers</button></>}
    {error&&<p role="alert" className="guided-error">{error}</p>}
    <button className="guided-primary" type="button" disabled={busy||(!finished&&!styleStep&&!answerValid)} onClick={finished?onDone:next}>{finished?"Open editor":styleStep?"Finish setup":"Continue"}<ArrowRight size={17}/></button>
    {step>0&&!finished&&<button className="guided-back" type="button" disabled={busy} onClick={()=>setStep(s=>s-1)}>Back</button>}
    {!finished&&<small className="qc-guided-exit-note">You can skip setup and keep editing. Save your draft before leaving the editor.</small>}
    <footer className="guided-save"><span role="status">{status}</span><button type="button" disabled={!canSave||busy} onClick={onSave}>Save draft</button></footer>
   </section>
  </div>
 </main>;
}
