"use client";
import { useRef, useState, useId, useEffect, type ReactNode } from "react";
type Photo = { id: string; label: string; src?: string; body: ReactNode };
export function GalleryWidget({
  photos,
  label,
  variant,
}: {
  photos: Photo[];
  label: string;
  variant: "grid" | "carousel";
}) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<Photo>();
  const dialog = useRef<HTMLDialogElement>(null);
  if (!photos.length) return null;
  const i = Math.min(index, photos.length - 1);
  function open(photo: Photo) {
    if (!photo.src) return;
    setZoom(photo);
    dialog.current?.showModal();
  }
  return (
    <section className={"bm-gallery bm-gallery-" + variant} aria-label={label}>
      <div className="bm-gallery-items">
        {(variant === "carousel" ? [photos[i]] : photos).map((photo) => (
          <div key={photo.id} className="bm-gallery-item">
            {photo.src ? (
              <button
                type="button"
                className="bm-gallery-image"
                aria-label={"Enlarge " + photo.label}
                onClick={() => open(photo)}
              >
                {photo.body}
              </button>
            ) : (
              photo.body
            )}
          </div>
        ))}
      </div>
      {variant === "carousel" && photos.length > 1 && (
        <div className="bm-gallery-controls">
          <button
            type="button"
            aria-label="Previous photo"
            onClick={() => setIndex((i + photos.length - 1) % photos.length)}
          >
            ‹
          </button>
          <span aria-live="polite">
            {i + 1} / {photos.length}
          </span>
          <button
            type="button"
            aria-label="Next photo"
            onClick={() => setIndex((i + 1) % photos.length)}
          >
            ›
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="bm-lightbox"
        onClose={() => setZoom(undefined)}
        aria-label={zoom?.label ?? label}
      >
        <button type="button" onClick={() => dialog.current?.close()}>
          Close ×
        </button>
        {zoom?.src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={zoom.src}
            alt={zoom.label}
            referrerPolicy="no-referrer"
            className="bm-lightbox-picture"
          />
        )}
      </dialog>
    </section>
  );
}

export function TabsWidget({tabs,label}:{tabs:{name:string;body:ReactNode}[];label:string}){
 const [selected,setSelected]=useState(0);
 const id=useId();
 const active=Math.min(selected,tabs.length-1);
 return <div className="bm-tabs">
 <div role="tablist" aria-label={label} className="bm-tabs-bar">{tabs.map((tab,i)=><button type="button" key={i} id={id+"-tab-"+i} role="tab" aria-selected={active===i} aria-controls={id+"-panel-"+i} tabIndex={active===i?0:-1} onClick={()=>setSelected(i)} onKeyDown={e=>{
  const next=e.key==="ArrowRight"?(i+1)%tabs.length:e.key==="ArrowLeft"?(i+tabs.length-1)%tabs.length:e.key==="Home"?0:e.key==="End"?tabs.length-1:-1;
  if(next<0)return;e.preventDefault();setSelected(next);document.getElementById(id+"-tab-"+next)?.focus();
 }}>{tab.name}</button>)}</div>
 {tabs.map((tab,i)=><div role="tabpanel" key={i} id={id+"-panel-"+i} aria-labelledby={id+"-tab-"+i} hidden={i!==active}>{tab.body}</div>)}
 </div>
}
export function CounterWidget({text}:{text:string}){
 const [value,setValue]=useState(text);
 useEffect(()=>{
  const match=/^(\d{1,9})([+%]?)$/.exec(text);
  if(!match||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  let start:number|undefined;
  let frame:number;
  const animate=(time:number)=>{start??=time;const progress=Math.min((time-start)/900,1);setValue(String(Math.round(Number(match[1])*progress))+match[2]);if(progress<1)frame=requestAnimationFrame(animate);};
  frame=requestAnimationFrame(animate);return()=>cancelAnimationFrame(frame);
 },[text]);
 return <span aria-label={text}><span aria-hidden="true">{value}</span></span>;
}
