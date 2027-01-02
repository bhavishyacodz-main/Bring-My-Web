"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { campaigns, campaignFor } from "./campaigns";
import { affiliateAction } from "./actions";

export function PartnerForm({ action, id, label, children }: {
  action: "join"|"accept"|"request"|"reserve"|"paid"|"return"; id?:string; label:string; children?:ReactNode;
}) {
  const [error, submit, pending] = useActionState(affiliateAction, "");
  return <form action={submit} className="af-form">
    <input type="hidden" name="action" value={action}/>
    {id && <input type="hidden" name="id" value={id}/>}
    {children}
    {error && <span className="af-error" role="alert">{error}</span>}
    <button className={action==="return" ? "af-btn af-secondary" : "af-btn"} disabled={pending}>
      {pending ? "Saving…" : label}
    </button>
  </form>;
}

export function ShareLink({url:baseUrl}:{url:string}) {
  const [feedback,setFeedback]=useState("");
  const [choice,setChoice]=useState("");
  const campaign = campaignFor(choice);
  const gym = choice === "gym";
  const url = baseUrl + (campaign ? "?design=" + campaign.slug : "");
  const message = (campaign ? campaign.message : gym
    ? "Run a gym? Build a website and manage members, fees and renewals in one place with BringMyWeb."
    : "Create your own website and manage enquiries with BringMyWeb. You can start editing for free.")
    + " Sign in and accept my invite before checkout. I may earn a commission if you buy a plan through my link, at no extra cost to you.";
  const full = message+"\n"+url;
  async function copy(value:string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(value===url ? "Link copied" : "Message copied");
    } catch { setFeedback("Select the text and copy it manually."); }
  }
  async function share() {
    if (!navigator.share) return copy(full);
    try { await navigator.share({text:message,url}); setFeedback(""); }
    catch (error) { if (!(error instanceof Error && error.name==="AbortError")) await copy(full); }
  }
  return <section className="af-card af-share">
    <h2>Your referral link</h2>
    <label>What are you sharing? <select value={choice} onChange={e=>{setChoice(e.target.value);setFeedback("");}}>
      <option value="">All templates</option>
      {campaigns.map(item=><option key={item.slug} value={item.slug}>{item.name}</option>)}
      <option value="gym">Gym owners</option>
    </select></label>
    <div className="af-link">
      <input aria-label="Your referral link" value={url} readOnly onFocus={e=>e.currentTarget.select()}/>
      <button className="af-btn" onClick={()=>copy(url)}>{feedback==="Link copied"?<Check/>:<Copy/>} Copy link</button>
    </div>
    <p className="af-message">{message}</p>
    <div className="af-actions">
      <a className="af-btn af-green" target="_blank" rel="noopener noreferrer" href={"https://wa.me/?text="+encodeURIComponent(full)}><MessageCircle/> WhatsApp</a>
      <button className="af-btn af-secondary" onClick={()=>copy(full)}>Copy message</button>
      <button className="af-btn af-secondary" onClick={share}><Share2/> Share</button>
    </div>
    <span role="status">{feedback}</span>
  </section>;
}
