"use client";
import Image from "next/image";
import { useRef, useState, type CSSProperties } from "react";
import type { FormEvent } from "react";
import "./gym-join.css";
export function GymJoinForm({siteId,gymName,location,brandLogoUrl="",accentColor="#ff571a",backgroundColor="#131419"}:{siteId:string;gymName:string;location:string;brandLogoUrl?:string;accentColor?:string;backgroundColor?:string}) {
  const submitLockRef=useRef(false);
  const [fields,setFields]=useState({name:"",whatsapp:"",email:"",location:""});
  const [countryCode,setCountryCode]=useState("+91");
  const countryCodes=[
    ["India (+91)","+91"],["United States / Canada (+1)","+1"],["United Kingdom (+44)","+44"],
    ["Australia (+61)","+61"],["New Zealand (+64)","+64"],["United Arab Emirates (+971)","+971"],
    ["Saudi Arabia (+966)","+966"],["Singapore (+65)","+65"],["Malaysia (+60)","+60"],
    ["Indonesia (+62)","+62"],["Philippines (+63)","+63"],["Bangladesh (+880)","+880"],
    ["Nepal (+977)","+977"],["Pakistan (+92)","+92"],["Sri Lanka (+94)","+94"],
    ["Germany (+49)","+49"],["France (+33)","+33"],["Italy (+39)","+39"],["Spain (+34)","+34"],
    ["Japan (+81)","+81"],["South Korea (+82)","+82"],["South Africa (+27)","+27"],
    ["Brazil (+55)","+55"],["Mexico (+52)","+52"],["Nigeria (+234)","+234"],["Kenya (+254)","+254"],
    ["Argentina (+54)","+54"],
    ["Austria (+43)","+43"],
    ["Belgium (+32)","+32"],
    ["Chile (+56)","+56"],
    ["Colombia (+57)","+57"],
    ["Czechia (+420)","+420"],
    ["Denmark (+45)","+45"],
    ["Egypt (+20)","+20"],
    ["Finland (+358)","+358"],
    ["Greece (+30)","+30"],
    ["Hong Kong (+852)","+852"],
    ["Hungary (+36)","+36"],
    ["Iceland (+354)","+354"],
    ["Israel (+972)","+972"],
    ["Kuwait (+965)","+965"],
    ["Morocco (+212)","+212"],
    ["Norway (+47)","+47"],
    ["Oman (+968)","+968"],
    ["Peru (+51)","+51"],
    ["Poland (+48)","+48"],
    ["Portugal (+351)","+351"],
    ["Qatar (+974)","+974"],
    ["Romania (+40)","+40"],
    ["Russia (+7)","+7"],
    ["Sweden (+46)","+46"],
    ["Switzerland (+41)","+41"],
    ["Thailand (+66)","+66"],
    ["Türkiye (+90)","+90"],
    ["Ukraine (+380)","+380"],
    ["Vietnam (+84)","+84"],
    ["Taiwan (+886)","+886"],
    ["Bahrain (+973)","+973"],
    ["Jordan (+962)","+962"],
    ["Lebanon (+961)","+961"],
    ["Cambodia (+855)","+855"],
    ["Myanmar (+95)","+95"],
    ["Afghanistan (+93)","+93"],
    ["Ghana (+233)","+233"],
    ["Ethiopia (+251)","+251"],
    ["Uganda (+256)","+256"],
    ["Tanzania (+255)","+255"],
  ];
  const [consent,setConsent]=useState(false); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(submitLockRef.current)return;submitLockRef.current=true;setBusy(true);setError("");setMessage("");
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"/join",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...fields,whatsapp:countryCode+fields.whatsapp.replace(/\D/g,""),whatsappConsent:consent})});
      const result=await response.json() as {ok?:boolean;error?:string;message?:string};
      if(!response.ok || result.ok !== true) throw new Error(result.error??"Your registration could not be confirmed. Please retry or contact the gym before submitting again.");
      setMessage(result.message??("Your details have been received by "+gymName+". The gym team can follow up about membership and payment."));
      setFields({name:"",whatsapp:"",email:"",location:""});setCountryCode("+91");setConsent(false);
    } catch(cause) {setError(cause instanceof Error?cause.message:"Registration could not be submitted.");}
    finally {submitLockRef.current=false;setBusy(false);}
  }
  return <main className="gym-join-shell" style={{"--gym-join-accent":accentColor,"--gym-join-background":backgroundColor} as CSSProperties}><header>{brandLogoUrl?<Image className="gym-join-logo" src={brandLogoUrl} alt={gymName+" logo"} width={48} height={48} unoptimized/>:<span className="gym-brand-mark" aria-hidden="true">{gymName.trim().slice(0,1).toUpperCase()||"G"}</span>}<span>Membership registration</span></header>
    <section className="gym-join-card"><p className="gym-eyebrow">JOIN {gymName.toUpperCase()}</p><h1>Start your fitness journey.</h1><p>{location}</p>
      <p>Share your details. The gym team will help you choose a membership and confirm payment.</p>
      {message?<div className="gym-join-success" role="status" aria-live="polite"><p className="gym-alert gym-alert--success">{message}</p><h2>Registration received</h2><p>Your details have been shared with the gym. Submitting this form does not activate a membership; the gym must confirm payment separately.</p><a className="gym-button gym-button--primary" href={"/s/"+encodeURIComponent(siteId)}>Return to gym website</a></div>:<>
      {error?<p className="gym-alert gym-alert--error" role="alert">{error}</p>:null}
      <form className="gym-form" onSubmit={submit}>
        <label>Full name<input required minLength={2} maxLength={100} autoComplete="name" value={fields.name} onChange={e=>setFields({...fields,name:e.target.value})}/></label>
        <label>WhatsApp country code<select value={countryCode} onChange={e=>setCountryCode(e.target.value)}>{countryCodes.map(([label,value])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>WhatsApp number<input required type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="9876543210" value={fields.whatsapp} onChange={e=>setFields({...fields,whatsapp:e.target.value.replace(/\D/g,"")})}/></label>
        <label>Email (optional)<input type="email" autoComplete="email" value={fields.email} onChange={e=>setFields({...fields,email:e.target.value})}/></label>
        <label>Location (optional)<input maxLength={160} autoComplete="address-level2" value={fields.location} onChange={e=>setFields({...fields,location:e.target.value})}/></label>
        <label className="gym-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree that {gymName} may contact me on WhatsApp about my membership and renewals (optional).</label>
        <p className="gym-join-privacy">Privacy: Your details are shared with this gym so its team can respond. WhatsApp reminders require your separate consent.</p>
        <button className="gym-button gym-button--primary" type="submit" disabled={busy}>{busy?"Submitting…":"Submit details"}</button>
      </form><p className="gym-join-note">No account or password is needed. Your membership starts only after the gym confirms payment.</p></>}
    </section></main>;
}
