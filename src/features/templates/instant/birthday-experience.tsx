"use client";
import { useState } from "react";
import type { SiteDocument, JsonValue } from "../template-types";

type Props = { doc: SiteDocument; assets: Record<string,string> };
type Meta = { theme?: string; memories?: string; notes?: string };
function getMeta(value: JsonValue | undefined): Meta {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source=value as Record<string,JsonValue>;
  return { theme: typeof source.theme==="string"?source.theme:undefined, memories:typeof source.memories==="string"?source.memories:undefined, notes:typeof source.notes==="string"?source.notes:undefined };
}
export function BirthdayExperience({doc,assets}:Props) {
  const [opened,setOpened]=useState(false), [lit,setLit]=useState([true,true,true,true,true]), [wish,setWish]=useState(false), [notes,setNotes]=useState<number[]>([]);
  const p=doc.sections[0]?.props ?? {};
  const str=(key:string)=>typeof p[key]==="string"?p[key] as string:"";
  const meta=getMeta(doc.metadata.birthdaySurprise);
  const memories=(meta.memories??"").split("\n").map(s=>s.trim()).filter(Boolean).slice(0,6);
  const hidden=(meta.notes??"").split("\n").map(s=>s.trim()).filter(Boolean).slice(0,6);
  const theme=["romantic-rose","midnight-gold","lavender-dream","sunshine"].includes(meta.theme??"")?meta.theme:"romantic-rose";
  const photoId=str("heroImageAssetId"); const photo=photoId?assets[photoId]:undefined;
  return <article className="ix ix-birthday-surprise" data-birthday-theme={theme}>
    <div className="ix-paper">
      <div className="birthday-intro"><div className="ix-emblem" aria-hidden>✦ ✧ ✦</div><p> A little surprise, made with love </p><button type="button" aria-expanded={opened} onClick={()=>setOpened(v=>!v)}>{opened?"Close the surprise":"Open your birthday surprise ♡"}</button></div>
      {opened && <>
        {photo?<div className="ix-photo" role="img" aria-label="Birthday memory" style={{backgroundImage:'url("'+photo.replace(/["\\]/g,"")+'")'}}/>:<div className="ix-emblem" aria-hidden>🎂</div>}
        <header><strong>{str("subtitle")||"A day to celebrate you"}</strong><h1>{str("heading")||doc.site.title||"Happy Birthday!"}</h1><p>{str("body")}</p></header>
        {str("details")&&<section><h2>A letter for you</h2><p>{str("details")}</p></section>}
        <section><h2>Make a wish ✨</h2><p>Tap each candle to blow it out, then make your wish.</p><div className="birthday-candles">{lit.map((on,i)=><button className="birthday-candle" key={i} type="button" aria-label={(on?"Blow out":"Relight")+" candle "+(i+1)} onClick={()=>setLit(prev=>prev.map((v,j)=>j===i?!v:v))}>{on?"🕯️":"💨"}</button>)}</div><div className="birthday-actions"><button type="button" onClick={()=>setLit([false,false,false,false,false])}>Blow all out</button>{" "}<button type="button" onClick={()=>setLit([true,true,true,true,true])}>Relight candles</button>{" "}<button type="button" onClick={()=>setWish(true)}>Make my wish</button></div>{wish&&<p role="status">May this year bring you everything your heart is wishing for. ✨</p>}</section>
        {memories.length>0&&<section><h2>Little memories</h2><div className="birthday-grid">{memories.map((m,i)=><div className="birthday-memory" key={i}><div aria-hidden>♡</div><h3>Memory {i+1}</h3><p>{m}</p></div>)}</div></section>}
        {hidden.length>0&&<section><h2>Little notes, just for you</h2><div className="birthday-grid">{hidden.map((n,i)=><div className="birthday-note" key={i}><button type="button" aria-expanded={notes.includes(i)} onClick={()=>setNotes(prev=>prev.includes(i)?prev.filter(x=>x!==i):[...prev,i])}>{notes.includes(i)?"Hide note":"Open note "+(i+1)+" ♡"}</button>{notes.includes(i)&&<p>{n}</p>}</div>)}</div></section>}
        {str("extra")&&<section><p>{str("extra")}</p></section>}
      </>}
      {!opened&&<p>There is a letter, a wish and a few little surprises waiting inside.</p>}
    </div>
  </article>;
}
