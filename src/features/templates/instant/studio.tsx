"use client";
import {useHistory} from "@/features/designs/use-history";
import { useRef, useEffect, useState, type ReactNode } from "react";
import type { SiteDocument, JsonValue } from "../template-types";
import { snapshot, replacePageLayout, palettes, packageLayouts, missingPackageField, pageLayout, type Package } from "../../designs/package";
import { keys, type Design } from "./model";
import { StudioFormControls } from "../../designs/form-controls";
import { InstantPage } from "./page";
import { SectionEditor } from "../../designs/section-editor";
import { ContentCheck, TextReview } from "../../designs/content-check";
import { FieldFinder } from "../../designs/field-finder";
import { firstIncomplete, fieldName } from "../../designs/edit-guide";
import { LayoutFields, PagePicker } from "../../designs/custom";
import { inspectLayout } from "../../designs/layout";
import { studioMedia, withStudioPhoto, studioMenuMedia, withMenuPhoto, retainMenuPhotos } from "../../designs/media";
import { Controls } from "../../designs/controls";
import "./panel.css";
import { setFieldText } from "../../designs/layout";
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
  const history=useHistory(initial);
  const {value:doc,set:update}=history;
  const
    [saved, mark] = useState(initial),
    [saving, setSaving] = useState(false),
    [error, report] = useState(""),
    [review, reviewing] = useState(false),
    [mobilePreview, setMobilePreview] = useState(false),
    [introPreview, setIntroPreview] = useState(false),
    [previewRevision, setPreviewRevision] = useState(0),
    [images, setImages] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;
  const [uploadError,setUploadError] = useState("");
  const [panel, pick] = useState("Content");
  const [selectedPage,choosePage]=useState("home");
  const [opening] = useState(()=>{
    const spec=snapshot(initial,d.slug);
    return spec ? packageLayouts(spec).map(page=>({
      slug:page.slug,title:page.title,fields:inspectLayout(page.layout).fields
    })) : [];
  });
  const [positions,setPositions]=useState<Record<string,number>>({});
  const returnField=useRef<{page:string;index:number}|null>(null);
  function rememberField(page:string,index:number){
    setPositions(old=>({...old,[page]:index}));
  }
  const [step, setStep] = useState(1);
  const [previewHint,hint]=useState("");
  const preview = useRef<HTMLDivElement>(null);
  function previewField(index:number){
    returnField.current={page:selectedPage,index};
    hint("");
    setMobilePreview(true);
    requestAnimationFrame(()=>{
      const canvas = preview.current;
      if (!canvas) return;
      const target = canvas.querySelector<HTMLElement>('[data-text-index="'+index+'"]');
      const stage = activeLayout?.children?.findIndex(child=>{
        const field=layoutInfo?.fields[index];
        return field && child.children?.includes(field);
      });
      const fallback = activeLayout?.tag==="story" && stage!==undefined && stage>=0
        ? canvas.querySelectorAll<HTMLElement>(".bm-cinema-panel")[stage] : undefined;
      for(let parent=target?.parentElement;parent && parent!==canvas;parent=parent.parentElement){
        if(parent instanceof HTMLDetailsElement)parent.open=true;
      }
      const visible = target?.getClientRects().length && !target.closest('[hidden],[aria-hidden="true"]');
      const anchor = visible ? target : fallback;
      if(!visible) hint("This field may appear after opening a tab or completing an action.");
      if(!anchor) return;
      anchor.scrollIntoView({block:anchor===fallback?"start":"center",behavior:"instant"});
      if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        anchor.animate([{outline:"3px solid #9875ed"},{outline:"3px solid transparent"}],{duration:1600});
    });
  }
  const rail = useRef<HTMLElement>(null);
  const [narrow, resize] = useState(false);
  function selectPanel(name: string, index?: string) {
    returnField.current=null;
    hint("");
    setStep(name === "Content" ? 1 : 2);
    pick(name);
    setMobilePreview(false);
    reviewing(false);
    requestAnimationFrame(() => {
      const area = rail.current;
      if (!area) return;
      if (index === undefined) {
        area.scrollTop = 0;
        return;
      }
      if (name === "Photo") {
        const photo = Array.from(area.querySelectorAll<HTMLInputElement>("input[data-photo-input]"))
          .find(input => input.dataset.photoInput === index);
        photo?.focus({preventScroll:true});
        photo?.scrollIntoView({block:"center"});
        return;
      }
      const target = area.querySelector<HTMLTextAreaElement>(
        'textarea[data-field-index="' + index + '"]',
      );
      const group = target?.closest("details");
      if (group) group.open = true;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
    });
  }
  const dirty = doc !== saved;
  const p = doc.sections[0].props as Record<string, string>;
  const birthday = d.slug === "birthday-surprise";
  const shop = d.slug === "product-catalogue",
    cv = d.slug === "interactive-resume";
  const spec = snapshot(doc, d.slug);
  const activeLayout=spec? pageLayout(spec,selectedPage):undefined;
  const original=opening.find(page=>page.slug===selectedPage)?.fields;
  const pages=spec?packageLayouts(spec):[];
  const layoutInfo = spec?.layout ? inspectLayout(activeLayout??spec.layout) : undefined;
  const allInfo=pages.map(p=>inspectLayout(p.layout));
  const searchPages = pages.map((page, i) => ({
    slug: page.slug, title: page.title, fields: allInfo[i].fields,
  }));
  const incomplete = searchPages.map(page => ({ ...page, index: firstIncomplete(page.fields) }))
    .find(page => page.index >= 0);
  function jumpToField(slug: string, index: number) {
    rememberField(slug,index);
    choosePage(slug);
    selectPanel("Content", String(index));
  }
  const photoRefs = studioMedia(doc);
  const imageUrl = (id: string) => images[id] || assets[id];
  const tabs = [
    "Content",
    ...(spec ? ["Design"] : []),
    ...(spec?.menu ? ["Menu"] : []),
    ...(spec?.forms ? ["Forms"] : []),
    ...(!layoutInfo || allInfo.some(info=>info.covers || info.photos.length) ? ["Photo"] : []),
  ];
  const stepTabs = birthday
    ? ["Design", "Photo", "Notes"]
    : tabs.filter((t) => t !== "Content");
  const fields = [
    ...(spec?.labels ?? d.labels),
    ...(shop
      ? ["WhatsApp number with country code"]
      : cv
        ? ["Contact email (optional)"]
        : []),
  ];
  function edit(k: string, v: JsonValue) {
    update((prev) => ({
      ...prev,
      site: {
        ...prev.site,
        ...(k === "heading" && typeof v === "string" ? { title: v } : {}),
      },
      sections: [
        { ...prev.sections[0], props: { ...prev.sections[0].props, [k]: v } },
      ],
    }));
    report("");
  }
  async function uploadPhoto(file: File, done: (id: string) => void) {
    if (busy) return;
    setUploading(true);
    setUploadError("");
    try {
      const result = await upload(file);
      setImages((old) => ({ ...old, [result.assetId]: result.publicUrl }));
      done(result.assetId);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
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
      setSaving(true);
      try {
        await save(doc);
        mark(doc);
      } catch (e) {
        report(e instanceof Error ? e.message : "Could not save changes.");
      } finally {
        setSaving(false);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [dirty, busy, error, doc, save]);
  function changeLayout(next:Package){
    const title=inspectLayout(next.layout!).fields.find(f=>f.tag==="h1")?.text?.trim().slice(0,120)||next.name;
    update(prev=>({...prev,site:{...prev.site,title},metadata:{...prev.metadata,studio:JSON.parse(JSON.stringify(next))}}));
    report("");
  }
  const issue =
    (spec?.layout ? missingPackageField(spec) : "") ||
    (!spec?.layout && (!p.heading.trim() || !p.body.trim())
        ? "Add a title and a message before publishing."
        : spec?.menu &&
            (!/^[1-9]\d{7,14}$/.test(p.contact) ||
              spec.menu.items.some(
                (item) => !item.name.trim() || !item.price,
              ) ||
              !spec.menu.items.some((item) => item.available))
          ? "Enter your WhatsApp number with country code, name and price every item and enable at least one."
          : spec?.menu && !p.details.trim()
            ? "Add a menu heading in " + (spec.layout ? "Customize → Menu." : "Content.")
          : shop && (!p.details.trim() || !/^\d{8,15}$/.test(p.contact))
            ? "Add a product and WhatsApp number with country code, digits only."
            : cv &&
                p.contact &&
                !/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(p.contact)
              ? "Check your contact email."
              : "");
  function go(next: number) {
    setMobilePreview(false);
    if (next === 1) selectPanel("Content");
    else if (next === 2) {
      if (stepTabs.length)
        selectPanel(stepTabs.includes(panel) ? panel : stepTabs[0]);
      else {
        setStep(2);
        reviewing(false);
      }
    } else {
      setStep(3);
      reviewing(true);
      if (rail.current) rail.current.scrollTop = 0;
    }
  }
  return (
    <div
      className={
        "ix-editor" +
        (" ix-workroom" +
          (spec?.layout ? " ix-guided" : "") +
          (birthday ? " bday-studio" : "") +
          (mobilePreview ? " ix-show-page bday-mobile-preview" : ""))
      }
    >
      <aside ref={rail}>
        <div className="ix-top">
          <div>
            <button type="button" disabled={dirty || busy} onClick={exit}>
              ← My sites
            </button>
            <span role="status" className="ix-save-label" data-state={error||uploadError?"error":busy||dirty?"pending":"saved"}>
              {error || uploadError
                ? "Check changes"
                : uploading ? "Uploading…"
                : dirty || busy
                  ? "Saving…"
                  : "Saved"}
            </span>
            <button
              type="button"
              className="ix-mobile"
              onClick={() => {returnField.current=null;hint("");setMobilePreview(true)}}
            >
              Preview →
            </button>
          </div>
          <div className="ix-heading-row">
          <h1>{spec?.name ?? d.name}</h1>
          <div className="ix-history">{[false,true].map(forward=><button key={String(forward)} type="button" disabled={busy||!(forward?history.canRedo:history.canUndo)} onClick={()=>{history.move(forward);report("");if(review)go(1);}}>{forward?"Redo ↷":"↶ Undo"}</button>)}</div>
          </div>
          <nav className="ix-steps" aria-label="Editing progress">
            {["Content", "Customize", "Publish"].map((label, i) => (
              <button
                type="button"
                key={label}
                aria-current={step === i + 1 ? "step" : undefined}
                aria-label={i === 2 ? "Review and publish" : undefined}
                onClick={() => go(i + 1)}
              >
                <b>{i + 1}</b>
                {spec?.layout && i === 0 ? "Text" : label}
              </button>
            ))}
          </nav>
          {step === 2 && stepTabs.length > 1 && (
            <nav aria-label="Customization tools">
              {stepTabs.map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={panel === t}
                  onClick={() => selectPanel(t)}
                >
                  {t === "Photo" ? "Photos" : t}
                </button>
              ))}
            </nav>
          )}
        </div>
        {uploadError && <p className="ix-error" role="alert">Photo upload failed. {uploadError} <button type="button" onClick={()=>setUploadError("")}>Dismiss</button></p>}
        {error && (
          <p className="ix-error" role="alert">
            {error} <button onClick={() => report("")}>{dirty ? "Retry save" : "Dismiss"}</button>
          </p>
        )}
        {review ? (
          <>
            <button type="button" className="bm-review-edit" onClick={() => go(1)}>← Edit content</button>
            <p>
              Check your text and photos before publishing. Anyone with the link can view the published site.
            </p>
            {spec?.layout && <TextReview pages={searchPages} opening={opening} jump={jumpToField}/>}
            {!d.trial && <p>Paid publishing only · No auto-renewal</p>}
            {issue && <div className="ix-correction">
              <p role="alert">{issue}</p>
              {incomplete ? <button type="button" onClick={() => jumpToField(incomplete.slug, incomplete.index)}>
                Edit {fieldName(incomplete.fields[incomplete.index], incomplete.index)} →
              </button> : spec?.menu && spec.layout ? <button type="button" onClick={() => selectPanel("Menu")}>Check menu and WhatsApp →</button> : null}
            </div>}
            {(dirty || busy) && (
              <p role="status">
                Wait until changes are saved before publishing.
              </p>
            )}
            {!dirty && !busy && !issue && !error && !uploadError && publication}
          </>
        ) : (
          <>
            {step === 2 && !stepTabs.length ? (
              <p className="ix-help">
                This template has no additional settings. Check the preview and
                continue.
              </p>
            ) : birthday ? (
              <BirthdayFields
                tab={
                  step === 1 ? "Details" : panel === "Photo" ? "Photos" : panel
                }
                doc={doc}
                edit={edit}
                assets={{ ...assets, ...images }}
                busy={busy}
                upload={uploadPhoto}
              />
            ) : (
              <>
                {spec?.layout && panel === "Content" && (
                  <div className="ix-guide">
                    <ContentCheck pages={searchPages} jump={jumpToField}/>

                    {searchPages.some(page => page.fields.length > 6) || searchPages.length > 1
                      ? <FieldFinder pages={searchPages} jump={jumpToField} /> : null}
                    <div className="ix-shortcuts">
                      {stepTabs.map(tool => <button type="button" key={tool}
                        onClick={() => selectPanel(tool)}>{tool === "Photo" ? "Photos" : tool === "Design" ? "Colours & fonts" : tool}</button>)}
                    </div>
                  </div>
                )}
                {spec?.pages?.length && (panel === "Content" || panel === "Design") ? <PagePicker spec={spec} page={selectedPage} select={choosePage} change={panel==="Content"?changeLayout:undefined}/> : null}
                {panel === "Content" && !spec?.layout && (
                  <p className="ix-help">Replace sample text before publishing.</p>
                )}
                {panel === "Design" &&
                  spec &&
                  !spec.profile && !spec.layout && (
                    <div className="ix-swatches" aria-label="Colour palette">
                      {Object.entries(palettes).map(([name, [color]]) => (
                        <button
                          key={name}
                          aria-pressed={name === spec.theme}
                          onClick={() => {
                            update({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                studio: JSON.parse(
                                  JSON.stringify({ ...spec, theme: name }),
                                ),
                              },
                            });
                            report("");
                          }}
                        >
                          <i style={{ background: color }} />
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                {spec &&
                  ((spec.menu && panel === "Menu") ||
                    (spec.profile && panel === "Design")) && (
                    <Controls
                      spec={spec}
                      photos={spec.menu ? {
                        urls:Object.fromEntries(Object.entries(studioMenuMedia(doc)).map(([id,assetId])=>[id,images[assetId]??assets[assetId]??""])),
                        ids:Object.keys(studioMenuMedia(doc)),
                        busy,
                        upload:(id,file)=>void uploadPhoto(file,assetId=>{update(prev=>snapshot(prev,d.slug)?.menu?.items.some(item=>item.id===id)?withMenuPhoto(prev,id,assetId):prev);report("");}),
                        remove:id=>{update(prev=>withMenuPhoto(prev,id,""));report("");}
                      } : undefined}
                      change={(next) => {
                        update(prev=>{
                          const updated={...prev,metadata:{...prev.metadata,studio:JSON.parse(JSON.stringify(next))}};
                          return next.menu?retainMenuPhotos(updated,next.menu.items.flatMap(item=>item.id?[item.id]:[])):updated;
                        });
                        report("");
                      }}
                    />
                  )}
                {panel === "Forms" && spec?.forms && <StudioFormControls forms={spec.forms} change={forms=>{update(prev=>({...prev,metadata:{...prev.metadata,studio:JSON.parse(JSON.stringify({...spec,forms}))}}));report("");}}/>}
                {panel === "Menu" && spec?.menu && (
                  <p>
                    Use your business number with country code, digits only.
                    Customers must send the message in WhatsApp. Open the
                    published link to download your menu QR.
                  </p>
                )}
                {panel === "Menu" && spec?.layout && spec.menu && (
                  <>
                    <label>
                      WhatsApp number with country code
                      <input
                        type="tel"
                        value={p.contact}
                        placeholder="e.g. 919876543210"
                        autoComplete="tel"
                        maxLength={22}
                        onChange={(e) =>
                          edit("contact", e.target.value.replace(/\D/g, "").slice(0,15))
                        }
                      />
                    </label>
                    <label>
                      Menu heading (required)
                      <input value={p.details} maxLength={1600} aria-required="true"
                        onChange={e=>edit("details",e.target.value)} />
                    </label>
                    <label>
                      Order instructions
                      <input
                        value={p.extra}
                        maxLength={1600}
                        onChange={(e) => edit("extra", e.target.value)}
                      />
                    </label>
                  </>
                )}
                {spec?.layout
                  ? (panel === "Content" || panel === "Design") && (
                      <LayoutFields
                        panel={panel === "Design" ? "design" : "content"}
                        spec={spec}
                        page={selectedPage}
                        key={selectedPage}
                        change={changeLayout}
                        contentEditor={panel==="Content" && activeLayout && layoutInfo ? (
                          <SectionEditor
                            fields={layoutInfo.fields}
                            original={original}
                            selected={positions[selectedPage]??0}
                            select={index=>rememberField(selectedPage,index)}
                            preview={previewField}
                            edit={(index,text)=>{
                              const next=structuredClone(activeLayout);
                              setFieldText(next, index, text);
                              changeLayout(replacePageLayout(spec,selectedPage,next));
                            }}
                          />
                        ) : undefined}

                      />
                    )
                  : panel === "Content" &&
                    fields.map((label, i) => (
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
                {panel === "Photo" && (
                  <div className="ix-photo-list">
                    <p>Choose a JPG, PNG or WebP image. Check the crop in the preview.</p>
                    {[
                      ...(!layoutInfo || allInfo.some(info=>info.covers)
                        ? [{slot:"",label:spec?.profile ? "Profile photo" : "Cover photo",defaultImageUrl:allInfo.find(info=>info.covers)?.coverImage}]
                        : []),
                      ...allInfo.flatMap(info=>info.photos)
                    ].map(photo=>{
                      const slot=photo.slot??"";
                      const copies=slot ? allInfo.reduce((count, info)=>count + info.photoCopies.filter(copy=>copy.photoRef===slot).length,0) : 0;
                      const id=slot ? photoRefs[slot] : p.heroImageAssetId;
                      const src=(id && imageUrl(id)) || photo.defaultImageUrl;
                      const setPhoto=(next:string)=>{
                        if(slot) update(prev=>withStudioPhoto(prev,slot,next));
                        else edit("heroImageAssetId",next);
                        report("");
                      };
                      return <div className="ix-photo-card" key={slot}>
                        <label>
                          {photo.label || slot}
                          {copies > 0 && <small>Updates {copies + 1} places on this page</small>}
                          {src && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy"/>
                          )}
                          <input data-photo-input={slot} type="file" accept="image/jpeg,image/png,image/webp"
                            disabled={busy} onChange={e=>{
                              const file=e.target.files?.[0];
                              e.target.value="";
                              if(file) void uploadPhoto(file,setPhoto);
                            }}/>
                        </label>
                        {id ? <button type="button" disabled={busy} onClick={()=>setPhoto("")}>
                          {photo.defaultImageUrl ? "Restore default photo" : "Remove photo"}
                        </button> : <small>{src ? "Default photo" : "Optional"}</small>}
                      </div>;
                    })}
                  </div>
                )}
              </>
            )}
            <div className="ix-foot">
              <div className="ix-step-actions">
                {step > 1 && (
                  <button
                    type="button"
                    className="ix-back"
                    onClick={() => go(step - 1)}
                  >
                    Back
                  </button>
                )}
                <button type="button" className="ix-next" onClick={() => go(step + 1)}>
                  {step === 1 ? "Next: Customize →" : "Review & publish →"}
                </button>
              </div>
            </div>
          </>
        )}
      </aside>
      <div className="ix-preview-pane">
        {!birthday && (
          <div className="ix-tools">
            <button
              className="ix-mobile"
              onClick={() => {
                const back=returnField.current;
                if(back) jumpToField(back.page,back.index);
                else setMobilePreview(false);
              }}
            >
              ← Edit
            </button>
            <strong>{spec?.layout && !review ? "Tap text or photos to edit" : "Live preview"}</strong>
            <div>
              <button aria-pressed={!narrow} onClick={() => resize(false)}>
                Full width
              </button>
              <button aria-pressed={narrow} onClick={() => resize(true)}>
                Phone
              </button>
            </div>
          </div>
        )}
        {birthday && (
          <div className="bday-preview-toolbar">
            <button
              type="button"
              className="bday-mobile-only"
              onClick={() => setMobilePreview(false)}
            >
              ← Edit surprise
            </button>
            <button
              type="button"
              onClick={() => {
                setIntroPreview(true);
                setPreviewRevision((n) => n + 1);
              }}
            >
              Preview gift intro
            </button>
            <button
              type="button"
              onClick={() => {
                setIntroPreview(false);
                setPreviewRevision((n) => n + 1);
              }}
            >
              View full page
            </button>
          </div>
        )}
        {previewHint && <div className="ix-preview-note" role="status"><span>{previewHint}</span><button type="button" onClick={()=>hint("")}>Dismiss</button></div>}
        <div ref={preview}
          className={
            birthday ? undefined : "ix-canvas" + (narrow ? " ix-phone" : "")
          }
          onClick={(e) => {
            if (!spec?.layout || review || !(e.target instanceof Element))
              return;
            if (e.target.closest("a[href^='#'],button,input,select,textarea")) return;
            const slot = e.target.closest<HTMLElement>("[data-photo-slot]")?.dataset.photoSlot;
            if (slot !== undefined) {
              selectPanel("Photo",slot);
              return;
            }
            const index =
              e.target.closest<HTMLElement>("[data-text-index]")?.dataset
                .textIndex;
            if (index !== undefined) jumpToField(selectedPage, Number(index));
          }}
        >
          <InstantPage
            key={previewRevision}
            design={d}
            doc={doc}
            assets={{ ...assets, ...images }}
            editorPreview={!introPreview}
            page={selectedPage}
            onPageChange={choosePage}
          />
        </div>
      </div>
    </div>
  );
}

