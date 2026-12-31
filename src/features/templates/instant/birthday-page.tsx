"use client";
import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { CakeSlice, Gift, Heart, Music2, Music4, Sparkles, X } from "lucide-react";
import type { SiteDocument } from "../template-types";
import { readBirthday } from "./birthday-model";
import "./birthday.css";

// User-supplied chime; no third-party recording or external media.
const notes = [[261.63,.28],[261.63,.16],[293.66,.44],[261.63,.44],[349.23,.44],[329.63,.8],[261.63,.28],[261.63,.16],[293.66,.44],[261.63,.44],[392,.44],[349.23,.8],[261.63,.28],[261.63,.16],[523.25,.44],[440,.44],[349.23,.44],[329.63,.44],[293.66,.7],[466.16,.28],[466.16,.16],[440,.44],[349.23,.44],[392,.44],[349.23,.9]];
function BirthdayMusic() {
  const context = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  function stop() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const current = context.current;
    context.current = null;
    if (current) void current.close().catch(() => undefined);
    setPlaying(false);
  }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    if (context.current) void context.current.close().catch(() => undefined);
  }, []);
  async function play() {
    if (playing) { stop(); return; }
    try {
      const audio = new AudioContext();
      context.current = audio;
      await audio.resume();
      if (context.current !== audio) return;
      const start = audio.currentTime + .03;
      let time = start;
      for (const [freq, duration] of notes) {
        const osc = audio.createOscillator(), gain = audio.createGain();
        osc.frequency.value = freq; osc.type = "sine";
        gain.gain.setValueAtTime(.001, time);
        gain.gain.exponentialRampToValueAtTime(.12, time + .04);
        gain.gain.exponentialRampToValueAtTime(.001, time + duration);
        osc.connect(gain); gain.connect(audio.destination);
        osc.start(time); osc.stop(time + duration); time += duration;
      }
      setPlaying(true); setError(false);
      timer.current = setTimeout(stop, (time - audio.currentTime) * 1000);
    } catch { stop(); setError(true); }
  }
  return <div className="bday-music"><button type="button" aria-pressed={playing} onClick={play}>{playing ? <Music4 size={17}/> : <Music2 size={17}/>} {playing ? "Stop music" : "Play birthday music"}</button>{error && <small role="status">Audio is unavailable on this device.</small>}</div>;
}
const colors = ["#ff80a2","#ffd166","#70d6ff","#ac91f7","#6ee7b7"];
function Confetti({ burst }: { burst: number }) {
  return burst > 0 ? <div className="bday-confetti" key={burst} aria-hidden>{Array.from({length: 36}, (_, i) => <i key={i} style={{ left: (i * 37 % 100) + "%", background: colors[i % colors.length], animationDelay: (i % 9) * .045 + "s", rotate: i * 29 + "deg" }}/>)}</div> : null;
}
function Cake({ wish, celebrate, id }: { wish: string; celebrate: () => void; id: string }) {
  const [blown, setBlown] = useState<number[]>([]);
  const all = blown.length === 5;
  function blow(i: number) {
    if (blown.includes(i)) return;
    const next = [...blown, i]; setBlown(next);
    if (next.length === 5) celebrate();
  }
  return <section id={id} className="bday-card bday-cake">
    <CakeSlice size={25}/><h2>Make a wish</h2><p>Tap the candles or blow them all out.</p>
    <div className="bday-cake-art">
      <svg viewBox="0 0 320 230" role="img" aria-label="Two-tier birthday cake">
        <ellipse cx="160" cy="211" rx="122" ry="15" fill="#bfb2b9" opacity=".4"/>
        <rect x="60" y="134" width="200" height="73" rx="15" fill="#f7c8d0"/>
        <path d="M60 150 Q85 169 110 150 T160 150 T210 150 T260 150 V137 Q260 126 245 126 H75 Q60 126 60 137Z" fill="#fff1f3"/>
        <rect x="94" y="79" width="132" height="55" rx="13" fill="#ef9fb7"/>
        <path d="M94 96 Q116 112 138 96 T182 96 T226 96 V81 Q226 72 212 72 H106 Q94 72 94 81Z" fill="#fff"/>
        {Array.from({length: 12},(_,i)=><circle key={i} cx={82+(i*29)%155} cy={158+(i*13)%34} r="3.2" fill={colors[i%5]}/>)}
      </svg>
      <div className="bday-candles">{colors.map((color,i)=><button type="button" key={i} disabled={blown.includes(i)} aria-label={"Blow out candle "+(i+1)} onClick={()=>blow(i)} className={blown.includes(i)?"is-blown":""} style={{"--candle": color} as React.CSSProperties}><span/><i/></button>)}</div>
    </div>
    {all ? <><p className="bday-wish" role="status">{wish || "May all your wishes come true!"}</p><button type="button" className="bday-secondary" onClick={()=>setBlown([])}>Relight candles</button></> : <button type="button" onClick={()=>{setBlown([0,1,2,3,4]);celebrate();}}>Blow out candles</button>}
  </section>;
}
export function BirthdayPage({doc,assets={},editorPreview=false}:{doc:SiteDocument;assets?:Record<string,string>;editorPreview?:boolean}) {
  const b = readBirthday(doc);
  const jumpId = useId();
  const [opened,setOpened] = useState(editorPreview);
  const [opening,setOpening] = useState(false);
  const introTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(()=>()=>{if(introTimer.current) clearTimeout(introTimer.current);},[]);
  const [burst,setBurst] = useState(0);
  const [revealed,setRevealed] = useState<string[]>([]);
  const [photo,setPhoto] = useState<null | { src:string; caption:string }>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{ if(photo && dialog.current && !dialog.current.open) dialog.current.showModal(); },[photo]);
  const celebrate = ()=>setBurst(n=>n+1);
  function openGift() {
    if(opening) return;
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){setOpened(true);celebrate();return;}
    setOpening(true);
    introTimer.current = setTimeout(()=>{setOpened(true);setOpening(false);celebrate();},450);
  }
  const intro = b.intro && !opened;
  const title = b.heading || "Happy Birthday!";
  return <article className="bday" data-birthday-theme={b.theme}>
    <Confetti burst={burst}/>
    {intro ? <div className="bday-intro">
      <span className="bday-kicker"><Gift size={15}/> A birthday surprise</span>
      <h1>{b.recipient ? <>A special delivery for <em>{b.recipient}</em></> : title}</h1>
      <p>Something lovely is waiting inside.</p>
      <button className={"bday-envelope"+(opening?" is-opening":"")} type="button" aria-label="Open your gift" disabled={opening} onClick={openGift}><span className="bday-flap"/><span className="bday-seal"><Heart fill="currentColor" size={24}/></span><span className="bday-address">{b.recipient ? "For "+b.recipient : "Just for you"}</span></button>
      <button type="button" disabled={opening} onClick={openGift}>Open your surprise <Sparkles size={17}/></button>
    </div> : <>
      <header className="bday-hero">
        {b.music && <BirthdayMusic/>}
        {b.milestone && <span className="bday-kicker"><Sparkles size={15}/>{b.milestone}</span>}
        <h1>{title}</h1>
        {b.subtitle && <p>{b.subtitle}</p>}
        {assets[b.cover] && <Image className="bday-cover" src={assets[b.cover]} width={460} height={300} alt={b.recipient ? "Birthday photo of "+b.recipient : "Birthday photo"} unoptimized/>}
        <div className="bday-jumps">{b.cake && <a href={"#"+jumpId+"-cake"}>Make a wish ↓</a>} {b.letter && <a href={"#"+jumpId+"-letter"}>Read your letter ↓</a>}</div>
      </header>
      <div className="bday-content">
        {b.cake && <Cake id={jumpId+"-cake"} wish={b.wish} celebrate={celebrate}/>}
        {b.letter && <section id={jumpId+"-letter"} className="bday-card bday-letter"><Heart size={23}/><h2>{b.recipient ? "Dear "+b.recipient+"," : "A note from the heart"}</h2><p>{b.letter}</p>{b.sender && <div className="bday-signature">{b.sender}</div>}</section>}
        {(b.memories.length > 0 || b.legacyMemory) && <section className="bday-gallery"><h2>Favorite memories</h2>{b.legacyMemory && <p>{b.legacyMemory}</p>}<div className="bday-photo-grid">{b.memories.filter(m=>m.caption || assets[m.assetId]).map(m=><figure key={m.id}>{assets[m.assetId] ? <button type="button" className="bday-photo-button" onClick={()=>setPhoto({src: assets[m.assetId],caption:m.caption})} aria-label={"View photo: "+(m.caption||"Memory")}><Image src={assets[m.assetId]} width={360} height={260} alt={m.caption||"Birthday memory"} unoptimized/></button>:<div className="bday-photo-placeholder"><Heart size={42}/></div>}{m.caption && <figcaption>{m.caption}</figcaption>}</figure>)}</div></section>}
        {b.notes.some(n=>n.front||n.back) && <section className="bday-gallery"><h2>Little notes for you</h2><p>Tap a card to reveal its message.</p><div className="bday-note-grid">{b.notes.filter(n=>n.front||n.back).map(n=><button key={n.id} type="button" aria-expanded={revealed.includes(n.id)} className={"bday-note "+(revealed.includes(n.id)?"is-revealed":"")} onClick={()=>setRevealed(old=>old.includes(n.id)?old.filter(id=>id!==n.id):[...old,n.id])}><Heart size={20}/><strong>{revealed.includes(n.id)?n.back:n.front||"A note for you"}</strong><small>{revealed.includes(n.id)?"Tap to close":"Tap to reveal"}</small></button>)}</div></section>}
        {!b.cake && b.wish && <p className="bday-wish">{b.wish}</p>}
      </div>
      <footer><Heart size={16}/> {b.recipient ? "Made with love for "+b.recipient : "Made with love"} {b.intro && <button className="bday-secondary" type="button" onClick={()=>{setOpened(false);setRevealed([]);}}>Replay gift intro</button>}</footer>
    </>}
    {photo && <dialog ref={dialog} className="bday-lightbox" aria-label="Photo memory" onCancel={()=>setPhoto(null)}><button type="button" onClick={()=>setPhoto(null)} aria-label="Close photo"><X/></button><Image src={photo.src} width={700} height={500} alt={photo.caption||"Birthday memory"} unoptimized/><p>{photo.caption}</p></dialog>}
  </article>;
}
