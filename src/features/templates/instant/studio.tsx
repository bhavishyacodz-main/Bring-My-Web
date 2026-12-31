"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { SiteDocument, JsonValue } from "../template-types";
import { snapshot,palettes } from "../../designs/package";
import { keys, type Design } from "./model";
import { InstantPage } from "./page";
import { LayoutFields } from "../../designs/custom";
import {inspectLayout} from "../../designs/layout";
import { Controls } from "../../designs/controls";
import { BirthdayFields } from "./birthday-fields";

type Props = {
  design: Design;
  initial: SiteDocument;
  assets: Record<string, string>;
  save: (doc: SiteDocument) => Promise<unknown>;
  upload: (file: Blob) => Promise<{ assetId: string; publicUrl: string }>;
  exit: () => void;
  publication: ReactNode;
};
export function InstantStudio({
  design: d,
  initial,
  assets,
  save,
  upload,
  exit,
  publication,
}: Props) {
  const [doc, update] = useState(initial),
    [saved, mark] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, report] = useState(""),
    [review, reviewing] = useState(false),
    [mobilePreview, setMobilePreview] = useState(false),
    [introPreview, setIntroPreview] = useState(false),
    [previewRevision, setPreviewRevision] = useState(0),
    [images, setImages] = useState<Record<string, string>>({});
  const dirty = doc !== saved;
  const p = doc.sections[0].props as Record<string, string>;
  const birthday = d.slug === "birthday-surprise";
  const shop = d.slug === "product-catalogue",
    cv = d.slug === "interactive-resume";
  const spec=snapshot(doc,d.slug);
  const fields = [
    ...(spec?.labels??d.labels),
    ...(shop
      ? ["WhatsApp number with country code"]
      : cv
        ? ["Contact email (optional)"]
        : []),
  ];
  function edit(k: string, v: JsonValue) {
    update((prev) => ({
      ...prev,
      site: { ...prev.site, ...(k === "heading" && typeof v === "string" ? { title: v } : {}) },
      sections: [
        { ...prev.sections[0], props: { ...prev.sections[0].props, [k]: v } },
      ],
    }));
    report("");
  }
  async function uploadPhoto(file: File, done: (id: string) => void) {
    setBusy(true);
    try {
      const result = await upload(file);
      setImages(old => ({ ...old, [result.assetId]: result.publicUrl }));
      done(result.assetId);
    } catch (e) {
      report(e instanceof Error ? e.message : "Upload failed.");
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  useEffect(() => {
    if (!dirty || busy || error) return;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        await save(doc);
        mark(doc);
      } catch (e) {
        report(e instanceof Error ? e.message : "Could not save changes.");
      } finally {
        setBusy(false);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [dirty, busy, error, doc, save]);
  const issue =
    spec?.layout&&!inspectLayout(spec.layout).fields.some(f=>f.text?.trim())?"Add page content before publishing.":
    !spec?.layout&&(!p.heading.trim() || !p.body.trim())
      ? "Add a title and a message before publishing."
      : spec?.menu && (!/^[1-9]\d{7,14}$/.test(p.contact)||spec.menu.items.some(item=>!item.name.trim()||!item.price)||!spec.menu.items.some(item=>item.available))
        ? "Enter your WhatsApp number with country code, name and price every item and enable at least one."
      : shop && (!p.details.trim() || !/^\d{8,15}$/.test(p.contact))
        ? "Add a product and WhatsApp number with country code, digits only."
        : cv && p.contact && !/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(p.contact)
          ? "Check your contact email."
          : "";
  return (
    <div className={"ix-editor"+(birthday ? " bday-studio"+(mobilePreview?" bday-mobile-preview":""):"")}>
      <aside>
        <button type="button" disabled={dirty || busy} onClick={exit}>
          ← My sites
        </button>
        <h1>{spec?.name??d.name}</h1>
        {birthday && <button type="button" className="bday-mobile-only" onClick={()=>setMobilePreview(true)}>View live preview →</button>}
        <p role="status">
          {busy || dirty ? "Saving changes…" : "Saved privately"}
        </p>
        {error && (
          <p role="alert">
            {error} <button onClick={() => report("")}>Retry</button>
          </p>
        )}
        {review ? (
          <>
            <button onClick={() => reviewing(false)}>← Edit details</button>
            <p>
              Anyone with your link can see these details. Remove private
              information before sharing.
            </p>
            {!d.trial && <p>Paid publishing only · No auto-renewal</p>}
            {!dirty && !busy && !issue && publication}
          </>
        ) : (
          <>
            <p>
              Review all prefilled text before publishing. Only empty field placeholders stay private.
            </p>
            {birthday ? <BirthdayFields doc={doc} edit={edit} assets={{...assets,...images}} busy={busy} upload={uploadPhoto}/> : <>
            {spec && !spec.profile && <label>Colour palette<select value={spec.theme} onChange={e=>{const theme=e.target.value;update({...doc,metadata:{...doc.metadata,studio:JSON.parse(JSON.stringify({...spec,theme}))}})}}>{Object.keys(palettes).map(t=><option key={t}>{t}</option>)}</select></label>}
            {spec&&<Controls spec={spec} change={next=>{update({...doc,metadata:{...doc.metadata,studio:JSON.parse(JSON.stringify(next))}});report("")}}/>}
            {spec?.menu&&<p>Use the restaurant’s public WhatsApp number, digits only. Customers must send the message in WhatsApp. Open the published link to download your menu QR.</p>}
            {spec?.layout&&spec.menu&&<><label>Restaurant WhatsApp number<input type="tel" value={p.contact} maxLength={15} onChange={e=>edit("contact",e.target.value.replace(/\D/g,""))}/></label><label>Order instructions<input value={p.extra} maxLength={1600} onChange={e=>edit("extra",e.target.value)}/></label></>}
            {spec?.layout?<LayoutFields spec={spec} change={next=>{
              const title=inspectLayout(next.layout!).fields.find(f=>f.tag==="h1")?.text?.trim().slice(0,120)||spec.name;
              update({...doc,site:{...doc.site,title},metadata:{...doc.metadata,studio:JSON.parse(JSON.stringify(next))}});report("")
            }}/>:fields.map((label, i) => (
              <label key={i}>
                {label}
                {i >= 2 && i < 5 ? (
                  <textarea
                    rows={3}
                    maxLength={1600}
                    placeholder={d.sample[i]}
                    value={p[keys[i]]}
                    onChange={(e) => edit(keys[i], e.target.value)}
                  />
                ) : (
                  <input
                    maxLength={i === 1 ? 180 : 120}
                    placeholder={d.sample[i]}
                    value={p[keys[i]]}
                    onChange={(e) => edit(keys[i], e.target.value)}
                  />
                )}
              </label>
            ))}
            {(!spec?.layout||inspectLayout(spec.layout).covers>0)&&<label>
              {spec?.profile?"Profile photo":"Cover photo"} (optional)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setBusy(true);
                  try {
                    const result = await upload(file);
                    setImages(old => ({ ...old, [result.assetId]: result.publicUrl }));
                    edit("heroImageAssetId", result.assetId);
                  } catch (e) {
                    report(e instanceof Error ? e.message : "Upload failed.");
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>}
            {p.heroImageAssetId && (
              <button onClick={() => edit("heroImageAssetId", "")}>
                Remove photo
              </button>
            )}
            </>}
            {issue && <p>{issue}</p>}
            <button
              className="ix-next"
              disabled={!!issue || dirty || busy}
              onClick={() => reviewing(true)}
            >
              Review &amp; publish →
            </button>
          </>
        )}
      </aside>
      <div className="ix-preview-pane">
        {birthday && <div className="bday-preview-toolbar"><button type="button" className="bday-mobile-only" onClick={()=>setMobilePreview(false)}>← Edit surprise</button><button type="button" onClick={()=>{setIntroPreview(true);setPreviewRevision(n=>n+1);}}>Preview gift intro</button><button type="button" onClick={()=>{setIntroPreview(false);setPreviewRevision(n=>n+1);}}>View full page</button></div>}
        <InstantPage key={previewRevision} design={d} doc={doc} assets={{ ...assets, ...images }} editorPreview={!introPreview} />
      </div>
    </div>
  );
}
