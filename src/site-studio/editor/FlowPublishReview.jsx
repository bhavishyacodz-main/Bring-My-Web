import {useRouter} from "next/navigation";
import React,{useEffect,useState} from "react";

export default function FlowPublishReview({templateName,brand,review,changes,busy,error,onClose,onFix,onContinue,onBilling,siteId,Renderer,document,assetUrls}){
 const [expanded,setExpanded]=useState(false);
 const [device,setDevice]=useState("desktop");
 const router=useRouter();
 const [attempt,setAttempt]=useState(0);
 const [check,setCheck]=useState(null);
 const current=check?.siteId===siteId&&check?.attempt===attempt?check:null;
 const access=current?.result;
 const accessLoading=!current;
 const accessError=current?.error;
 useEffect(()=>{
  const controller=new AbortController();
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  let active=true;
  async function checkAccess(){
   try{
    const response=await fetch("/api/sites/"+encodeURIComponent(siteId)+"/publication-readiness",{cache:"no-store",signal:controller.signal});
    const result=await response.json();
    if(!response.ok||typeof result?.publicationEnabled!=="boolean")throw new Error(result?.error||"Publishing access could not be checked.");
    if(active)setCheck({siteId,attempt,result});
   }catch(cause){
    if(active)setCheck({siteId,attempt,error:controller.signal.aborted?"The access check timed out. Please retry.":cause instanceof Error?cause.message:"Publishing access could not be checked."});
   }finally{window.clearTimeout(timeout);}
  }
  void checkAccess();
  return()=>{active=false;window.clearTimeout(timeout);controller.abort();};
 },[siteId,attempt]);
 const hasAccess=access?.publishingEntitled===true||access?.complimentaryPublishing===true;
 const hasTrial=access?.trialEligible===true;
 const systemUnavailable=Boolean(access)&&access.publicationEnabled!==true;
 const serverBlockers=Array.isArray(access?.blockers)?access.blockers.filter((item)=>!/publishing access|publishing plan|free trial/i.test(item)):[];
 const mediaReady=access?.checks?.mediaReferencesValid===true;
 const needsPlan=Boolean(access)&&access.publicationEnabled===true&&mediaReady&&!hasAccess&&!hasTrial;
 const canStartPublishing=Boolean(access)&&access.publicationEnabled===true&&mediaReady&&(hasAccess||hasTrial);
 const accessTitle=accessLoading?"Checking publishing access…":accessError?"Access status unavailable":systemUnavailable?"Publishing is temporarily unavailable":serverBlockers.length?"Website needs attention":hasAccess?(access.entitlementSource==="trial"?"24-hour trial active":access.complimentaryPublishing?"Complimentary publishing active":"Publishing access active"):hasTrial?"24-hour free trial available":needsPlan?"A publishing plan is needed":"Publishing access not confirmed";
 const accessDetail=accessLoading?"We check your current access directly with BringMyWeb.":accessError?"Refresh the check before continuing. No payment or publication action has been started.":systemUnavailable?"The publication service or entitlement database is not ready. No payment is needed to fix this.":serverBlockers.length?"Resolve the server-side website checks below before continuing.":hasAccess?"You can continue without purchasing access again.":hasTrial?"No payment method is needed. The 24-hour period starts only after successful publication.":needsPlan?"Choose a one-time publishing plan. Your saved draft stays private while you choose.":"Your publishing status has not been confirmed.";
 const continueLabel=accessLoading?"Checking access…":accessError?"Retry access check":systemUnavailable?"Publishing unavailable":serverBlockers.length?"Fix website checks":canStartPublishing?"Continue to Publish":needsPlan?"View Publishing Plans":"Publishing unavailable";
 const continueAction=async()=>{
  if(accessError){setAttempt(value=>value+1);return;}
  if(canStartPublishing)onContinue?.();
  else if(needsPlan&&await onBilling?.())router.push("/dashboard/billing?site="+encodeURIComponent(siteId)+"&returnTo="+encodeURIComponent("/dashboard/sites/"+siteId+"/edit"));
 };
 return <main className="flow-publish-review">
  <header className="flow-publish-review__header"><button type="button" disabled={busy} onClick={onClose}>← Back to Creative Studio</button><div><strong>Publish your website</strong><small>Review your draft before it goes public</small></div><span className="flow-publish-review__private">PRIVATE DRAFT</span></header>
  <div className="flow-publish-review__content">
   <section className="flow-publish-review__intro"><div><p className="flow-publish-kicker">FINAL REVIEW</p><h1>{brand||"Your website"}</h1><p>{templateName} · Your latest saved design</p><p className="flow-publish-private-note">Your website is still private. Nothing becomes public until you confirm publishing.</p></div><span className="flow-publish-review__draft-pill">Draft</span></section>
   <section className="flow-publish-review__preview" aria-label="Website preview">
    <div className="flow-publish-review__section-heading"><div><h2>Website preview</h2><p>Check how your current draft appears to visitors.</p></div><div className="flow-publish-review__device-switch" role="group" aria-label="Preview size"><button type="button" aria-pressed={device==="desktop"} onClick={()=>setDevice("desktop")}>Desktop</button><button type="button" aria-pressed={device==="mobile"} onClick={()=>setDevice("mobile")}>Mobile</button></div></div>
    <div className={"flow-publish-review__preview-frame is-"+device}>{Renderer&&document?<Renderer document={document} assetUrls={assetUrls}/>:<p>Preview is temporarily unavailable.</p>}</div>
   </section>
   <section className="flow-publish-validation" data-validation={review.blocking.length||serverBlockers.length||systemUnavailable?"blocked":"ready"}><div className="flow-publish-review__section-heading"><div><h2>{review.blocking.length||serverBlockers.length||systemUnavailable?"Required fixes":"Website checks passed"}</h2><p>{review.blocking.length?"Resolve these items before publishing.":serverBlockers.length?"The publishing service found checks that must pass before your website can go live.":systemUnavailable?"Publishing is temporarily unavailable. Your draft remains safe.":"No blocking document validation errors or connection conflicts were detected."}</p></div><span className={"flow-publish-review__check-pill "+(review.blocking.length||serverBlockers.length||systemUnavailable?"is-warning":"is-ready")}>{review.blocking.length+serverBlockers.length+(systemUnavailable?1:0)?review.blocking.length+serverBlockers.length+(systemUnavailable?1:0)+" to fix":"Ready"}</span></div>{review.blocking.map(item=><div className="flow-publish-row" key={item.id}><div><strong>{item.label}</strong>{item.fieldPath&&<small>Field: {item.fieldPath}</small>}</div>{item.target&&<button type="button" disabled={busy} onClick={()=>onFix(item.target)}>Fix</button>}{item.id==="conflict"&&<button type="button" disabled={busy} onClick={onClose}>Review draft</button>}</div>)}{serverBlockers.map((item,index)=><div className="flow-publish-row" key={"server-blocker-"+index}><div><strong>{item}</strong><small>Verified by the publishing service</small></div></div>)}{systemUnavailable?<div className="flow-publish-row"><div><strong>Publishing readiness could not be confirmed.</strong><small>Check again later. Your draft and payment status are unchanged.</small></div><button type="button" disabled={busy||accessLoading} onClick={()=>void refreshAccess()}>Retry</button></div>:null}</section>
   <section className="flow-publish-optional"><h2>Optional improvements</h2>{review.suggestions.length?<><p>These suggestions can improve your website, but they do not block publishing.</p>{review.suggestions.map(item=><div className="flow-publish-row" key={item.id}><div><strong>{item.label}</strong><small>{item.detail}</small></div><button type="button" disabled={busy} onClick={()=>onFix(item.target)}>Review</button></div>)}</>:<p>No starter-content suggestions detected.</p>}</section>
   <section className="flow-publish-review__changes"><button type="button" className="flow-publish-summary" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>Changes in this editing session {expanded?"−":"+"}</button>{expanded&&<>{changes.length?changes.map(item=><p key={item}>{item}</p>):<p>No changes detected against the session starting draft.</p>}<small>This is not a comparison against your currently published website.</small></>}</section>
   <section className="flow-publish-access"><div className="flow-publish-review__section-heading"><div><p className="flow-publish-kicker">PUBLISHING ACCESS</p><h2>{accessTitle}</h2><p>{accessDetail}</p></div><span className={"flow-publish-review__access-mark "+(hasAccess||hasTrial?"is-ready":accessError||serverBlockers.length||systemUnavailable?"is-warning":"")}>{hasAccess||hasTrial?"✓":accessLoading?"…":systemUnavailable||serverBlockers.length?"!":"₹"}</span></div>{accessError?<p className="flow-publish-review__access-error" role="alert">{accessError}</p>:null}<small>Plans and prices come from the server. Payments are one-time with no automatic renewal. Payment and trial eligibility are verified before access changes.</small>{error&&<p role="alert">{error} Your draft remains safe.</p>}<div className="flow-publish-review__actions"><button type="button" className="flow-publish-primary" disabled={busy||!review.canContinue||accessLoading||(!accessError&&!canStartPublishing&&!needsPlan)||serverBlockers.length>0||systemUnavailable} onClick={continueAction}>{busy?"Saving draft…":continueLabel}</button><button type="button" className="flow-publish-review__secondary" disabled={busy} onClick={onClose}>Continue editing</button></div></section>
  </div>
 </main>;
}
