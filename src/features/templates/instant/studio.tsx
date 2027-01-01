"use client";
import {useHistory} from "@/features/designs/use-history";
import { useRef, useEffect, useState, type ReactNode } from "react";
import type { SiteDocument, JsonValue } from "../template-types";
import { snapshot, palettes, packageLayouts, missingPackageField, pageLayout, type Package } from "../../designs/package";
import { keys, type Design } from "./model";
import { StudioFormControls } from "../../designs/form-controls";
import { InstantPage } from "./page";
import { LayoutFields, PagePicker } from "../../designs/custom";
import { inspectLayout } from "../../designs/layout";
import { studioMedia, withStudioPhoto, studioMenuMedia, withMenuPhoto, retainMenuPhotos } from "../../designs/media";
import { Controls } from "../../designs/controls";
import "./panel.css";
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
    [busy, setBusy] = useState(false),
    [error, report] = useState(""),
    [review, reviewing] = useState(false),
    [mobilePreview, setMobilePreview] = useState(false),
    [introPreview, setIntroPreview] = useState(false),
    [previewRevision, setPreviewRevision] = useState(0),
    [images, setImages] = useState<Record<string, string>>({});
  const [panel, pick] = useState("Content");
  const [selectedPage,choosePage]=useState("home");
  const [step, setStep] = useState(1);
  const rail = useRef<HTMLElement>(null);
  const [narrow, resize] = useState(false);
  function selectPanel(name: string, index?: string) {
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
  const pages=spec?packageLayouts(spec):[];
  const layoutInfo = spec?.layout ? inspectLayout(activeLayout??spec.layout) : undefined;
  const allInfo=pages.map(p=>inspectLayout(p.layout));
  const photoRefs = studioMedia(doc);
  const accentAvailable =
    spec &&
    (!spec.layout ||
      !!spec.menu ||
      allInfo.some(info=>info.forms>0) ||
      JSON.stringify(pages).includes("var(--accent)"));
  const designAvailable =
    spec && (accentAvailable || !!spec.profile || !!spec.layout);
  const tabs = [
    "Content",
    ...(designAvailable ? ["Design"] : []),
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
    setBusy(true);
    try {
      const result = await upload(file);
      setImages((old) => ({ ...old, [result.assetId]: result.publicUrl }));
      done(result.assetId);
    } catch (e) {
      report(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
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
            <span role="status">
              {error
                ? "Save needs attention"
                : dirty || busy
                  ? "Saving…"
                  : "✓ Saved"}
            </span>
            <button
              type="button"
              className="ix-mobile"
              onClick={() => setMobilePreview(true)}
            >
              Preview →
            </button>
          </div>
          <h1>{spec?.name ?? d.name}</h1>
          <div style={{display:"flex",gap:8,marginBlock:10}}>{[false,true].map(forward=><button key={String(forward)} type="button" disabled={busy||!(forward?history.canRedo:history.canUndo)} onClick={()=>{history.move(forward);report("");reviewing(false);}}>{forward?"Redo ↷":"↶ Undo"}</button>)}</div>
          <nav className="ix-steps" aria-label="Editing progress">
            {["Content", "Customize", "Review"].map((label, i) => (
              <button
                type="button"
                key={label}
                aria-current={step === i + 1 ? "step" : undefined}
                disabled={i + 1 > step + 1}
                onClick={() => go(i + 1)}
              >
                <b>{i + 1}</b>
                {label}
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
                  {t}
                </button>
              ))}
            </nav>
          )}
        </div>
        {error && (
          <p role="alert">
            {error} <button onClick={() => report("")}>Retry</button>
          </p>
        )}
        {review ? (
          <>
            <button onClick={() => go(2)}>← Edit details</button>
            <p>
              Anyone with your link can see these details. Remove private
              information before sharing.
            </p>
            {!d.trial && <p>Paid publishing only · No auto-renewal</p>}
            {issue && <p role="alert">{issue}</p>}
            {(dirty || busy) && (
              <p role="status">
                Wait until changes are saved before publishing.
              </p>
            )}
            {!dirty && !busy && !issue && !error && publication}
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
                {spec?.pages?.length ? <PagePicker spec={spec} page={selectedPage} select={choosePage} change={panel==="Content"?changeLayout:undefined}/> : null}
                {panel === "Content" && (
                  <p className="ix-help">
                    {spec?.layout
                      ? "Tap text in the preview to jump to its field. "
                      : ""}
                    Replace sample text before publishing.
                  </p>
                )}
                {panel === "Design" &&
                  accentAvailable &&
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
                    Use the restaurant’s public WhatsApp number, digits only.
                    Customers must send the message in WhatsApp. Open the
                    published link to download your menu QR.
                  </p>
                )}
                {panel === "Menu" && spec?.layout && spec.menu && (
                  <>
                    <label>
                      Restaurant WhatsApp number
                      <input
                        type="tel"
                        value={p.contact}
                        maxLength={15}
                        onChange={(e) =>
                          edit("contact", e.target.value.replace(/\D/g, ""))
                        }
                      />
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
                {panel === "Photo" && (!layoutInfo || allInfo.some(info=>info.covers)) && (
                  <label>
                    {spec?.profile ? "Profile photo" : "Cover photo"} (optional)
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
                          setImages((old) => ({
                            ...old,
                            [result.assetId]: result.publicUrl,
                          }));
                          edit("heroImageAssetId", result.assetId);
                        } catch (e) {
                          report(
                            e instanceof Error ? e.message : "Upload failed.",
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                )}
                {panel === "Photo" && (!layoutInfo || allInfo.some(info=>info.covers)) && p.heroImageAssetId && (
                  <button onClick={() => edit("heroImageAssetId", "")}>
                    Remove photo
                  </button>
                )}
                {panel === "Photo" && allInfo.flatMap(info=>info.photos).map(photo => (
                  <div key={photo.slot} className="bm-text-group">
                    <label>{photo.label || photo.slot} (optional)
                      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{
                        const file=e.target.files?.[0]; e.target.value="";
                        if(file) void uploadPhoto(file,id=>{update(prev=>withStudioPhoto(prev,photo.slot!,id));report("");});
                      }}/>
                    </label>
                    {photo.defaultImageUrl && !photoRefs[photo.slot!] && <small>Default image included. Upload another to replace it.</small>}
                    {photoRefs[photo.slot!] && <button type="button" disabled={busy} onClick={()=>{update(prev=>withStudioPhoto(prev,photo.slot!,""));report("");}}>{photo.defaultImageUrl ? "Restore default photo" : "Remove " + (photo.label || "photo")}</button>}
                  </div>
                ))}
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
                <button className="ix-next" onClick={() => go(step + 1)}>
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
              onClick={() => setMobilePreview(false)}
            >
              ← Edit
            </button>
            <strong>Live preview</strong>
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
        <div
          className={
            birthday ? undefined : "ix-canvas" + (narrow ? " ix-phone" : "")
          }
          onClick={(e) => {
            if (!spec?.layout || review || !(e.target instanceof Element))
              return;
            const index =
              e.target.closest<HTMLElement>("[data-text-index]")?.dataset
                .textIndex;
            if (index !== undefined) selectPanel("Content", index);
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
