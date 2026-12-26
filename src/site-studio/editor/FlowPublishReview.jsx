import React,{useCallback,useEffect,useState} from "react";

export default function FlowPublishReview({templateName,brand,review,changes,busy,error,onClose,onFix,onContinue,onBilling,siteId,Renderer,document,assetUrls}){
 const [expanded,setExpanded]=useState(false);
 const [device,setDevice]=useState("desktop");
 const [access,setAccess]=useState(null);
 const [accessLoading,setAccessLoading]=useState(true);
 const [accessError,setAccessError]=useState("");
 const refreshAccess=useCallback(async(signal)=>{
  setAccessLoading(true);
  setAccessError("");
  try{
   const response=await fetch("/api/sites/"+encodeURIComponent(siteId)+"/publication-readiness",{cache:"no-store",signal});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||"Publishing access could not be checked.");
   setAccess(result);
  }catch(cause){
   if(cause?.name!=="AbortError")setAccessError(cause instanceof Error?cause.message:"Publishing access could not be checked.");
  }finally{if(!signal?.aborted)setAccessLoading(false);}
 },[siteId]);
 useEffect(()=>{
  const controller=new AbortController();
  void refreshAccess(controller.signal);
  return()=>controller.abort();
 },[refreshAccess]);
 const hasAccess=access?.publishingEntitled===true||access?.complimentaryPublishing===true;
 const hasTrial=access?.trialEligible===true;
 const needsPlan=Boolean(access)&&!hasAccess&&!hasTrial;
 const accessTitle=accessLoading?"Checking publishing access…":accessError?"Access status unavailable":hasAccess?(access.entitlementSource==="trial"?"24-hour trial active":access.complimentaryPublishing?"Complimentary publishing active":"Publishing access active"):hasTrial?"24-hour free trial available":needsPlan?"A publishing plan is needed":"Publishing access not confirmed";
 const accessDetail=accessLoading?"We check your current access directly with BringMyWeb.":accessError?"Refresh the check before continuing. No payment or publication action has been started.":hasAccess?"You can continue without purchasing access again.":hasTrial?"No payment method is needed. The 24-hour period starts only after successful publication.":needsPlan?"Choose a one-time publishing plan. Your saved draft stays private while you choose.":"Your publishing status has not been confirmed.";
 const continueLabel=accessLoading?"Checking access…":accessError?"Retry access check":hasAccess||hasTrial?"Continue to Publish":needsPlan?"View Publishing Plans":"Continue to Publish";
 const continueAction=()=>{
  if(accessError){void refreshAccess();return;}
  if(hasAccess||hasTrial)onContinue?.();
  else if(needsPlan)onBilling?.();
 };
 return <main className="flow-publish-review">
  <header className="flow-publish-review__header"><button type="button" disabled={busy} onClick={onClose}>← Back to Creative Studio</button><div><strong>Publish your website</strong><small>Review your draft before it goes public</small></div><span className="flow-publish-review__private">PRIVATE DRAFT</span></header>
  <div className="flow-publish-review__content">
   <section className="flow-publish-review__intro"><div><p className="flow-publish-kicker">FINAL REVIEW</p><h1>{brand||"Your website"}</h1><p>{templateName} · Your latest saved design</p><p className="flow-publish-private-note">Your website is still private. Nothing becomes public until you confirm publishing.</p></div><span className="flow-publish-review__draft-pill">Draft</span></section>
   <section className="flow-publish-review__preview" aria-label="Website preview">
    <div className="flow-publish-review__section-heading"><div><h2>Website preview</h2><p>Check how your current draft appears to visitors.</p></div><div className="flow-publish-review__device-switch" role="group" aria-label="Preview size"><button type="button" aria-pressed={device==="desktop"} onClick={()=>setDevice("desktop")}>Desktop</button><button type="button" aria-pressed={device==="mobile"} onClick={()=>setDevice("mobile")}>Mobile</button></div></div>
    <div className={"flow-publish-review__preview-frame is-"+device}>{Renderer&&document?<Renderer document={document} assetUrls={assetUrls}/>:<p>Preview is temporarily unavailable.</p>}</div>
   </section>
   <section className="flow-publish-validation" data-validation={review.blocking.length?"blocked":"ready"}><div className="flow-publish-review__section-heading"><div><h2>{review.blocking.length?"Required fixes":"Website checks passed"}</h2><p>{review.blocking.length?"Resolve these items before publishing.":"No blocking document validation errors or connection conflicts were detected."}</p></div><span className={"flow-publish-review__check-pill "+(review.blocking.length?"is-warning":"is-ready")}>{review.blocking.length?review.blocking.length+" to fix":"Ready"}</span></div>{review.blocking.length?review.blocking.map(item=><div className="flow-publish-row" key={item.id}><div><strong>{item.label}</strong>{item.fieldPath&&<small>Field: {item.fieldPath}</small>}</div>{item.target&&<button type="button" disabled={busy} onClick={()=>onFix(item.target)}>Fix</button>}{item.id==="conflict"&&<button type="button" disabled={busy} onClick={onClose}>Review draft</button>}</div>):null}</section>
   <section className="flow-publish-optional"><h2>Optional improvements</h2>{review.suggestions.length?<><p>These suggestions can improve your website, but they do not block publishing.</p>{review.suggestions.map(item=><div className="flow-publish-row" key={item.id}><div><strong>{item.label}</strong><small>{item.detail}</small></div><button type="button" disabled={busy} onClick={()=>onFix(item.target)}>Review</button></div>)}</>:<p>No starter-content suggestions detected.</p>}</section>
   <section className="flow-publish-review__changes"><button type="button" className="flow-publish-summary" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>Changes in this editing session {expanded?"−":"+"}</button>{expanded&&<>{changes.length?changes.map(item=><p key={item}>{item}</p>):<p>No changes detected against the session starting draft.</p>}<small>This is not a comparison against your currently published website.</small></>}</section>
   <section className="flow-publish-access"><div className="flow-publish-review__section-heading"><div><p className="flow-publish-kicker">PUBLISHING ACCESS</p><h2>{accessTitle}</h2><p>{accessDetail}</p></div><span className={"flow-publish-review__access-mark "+(hasAccess||hasTrial?"is-ready":accessError?"is-warning":"")}>{hasAccess||hasTrial?"✓":accessLoading?"…":"₹"}</span></div>{accessError?<p className="flow-publish-review__access-error" role="alert">{accessError}</p>:null}<small>Plans and prices come from the server. Payments are one-time with no automatic renewal. Payment and trial eligibility are verified before access changes.</small>{error&&<p role="alert">{error} Your draft remains safe.</p>}<div className="flow-publish-review__actions"><button type="button" className="flow-publish-primary" disabled={busy||!review.canContinue||accessLoading||(!accessError&&!access&&!needsPlan)} onClick={continueAction}>{busy?"Saving draft…":continueLabel}</button><button type="button" className="flow-publish-review__secondary" disabled={busy} onClick={onClose}>Continue editing</button></div></section>
  </div>
 </main>;
}
