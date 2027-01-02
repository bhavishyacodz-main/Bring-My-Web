"use client";
import { fieldWarnings, repairInstructions } from "./edit-guide";
import { unreachablePages } from "./page-check";
import {ManageListing,PlanPicker} from "./plan-picker";
import {useHistory} from "./use-history";
import {ListingImages} from "./listing-images";
import {studioFormMessage} from "./forms";
import { topics, groups, topicFor, isTopic } from "./categories";
import { starters } from "./starters";
import Link from "next/link";
import {
  adaptHTML, htmlLimitations,
  importSections,
  MAX_SOURCE_BYTES,
  MAX_PACKAGE_BYTES,
} from "./adapt-html";
import {assertPackageSize} from "./limits";
import { formatIndiaTimestamp } from "./format-date";
import { customPrompt, fromHTML, demos } from "./import-html";
import { LayoutFields, PagePicker } from "./custom";
import { includesTag, inspectLayout } from "./layout";
import { convertResume } from "./resume-import";
import { StudioFormControls } from "./form-controls";
import { Controls } from "./controls";
import { buildPrompt, initialBrief } from "./template-brief";
import { BriefControls } from "./brief-controls";
import { sourceLine } from "./preview-document";
import { HtmlPreview } from "./html-preview";
import { FieldMapper } from "./field-mapper";
import { Diagnosis } from "./diagnosis";
import { inspectSource } from "./import-check";
import { cleanSource, importReport, shellSource } from "./import-report";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Listing } from "@/server/templates/studio";
import type { PublicCommercialPlan } from "@/server/billing/list-commercial-plans";
import { InstantPage } from "../templates/instant/page";
import { designFor } from "../templates/instant/model";
import { birthdayThemes } from "../templates/instant/birthday-model";
import { palettes, packageLayouts, parsePackage, seed, defaultImageCount, type Package } from "./package";
import { samples, prompt } from "./examples";
import { peaceStory } from "./peace-story";
import { sdkExample } from "./sdk-prompt";
import { MAX_ZIP_BYTES, readSDKZip } from "./sdk-zip";
import { validatedStudioPackage } from "./validate-draft";
import "./library.css";
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
export function Library({
  rows,
  plans,
}: {
  rows: Listing[];
  plans: PublicCommercialPlan[];
}) {
  const history=useHistory<Package|undefined>(undefined);
  const {value:spec,set:show,reset}=history;
  const [tool,selectTool]=useState("Details");
  const [raw, write] = useState(""),

    [notice, tell] = useState(""),
    [busy, wait] = useState(false);
  const [responses, setResponses] = useState<string[]>([]);
  const [saved, remember] = useState<{
    id: string;
    raw: string;
    listed: boolean;
  }>();
  const [author,setAuthor]=useState("BringMyWeb");
  const [rightsConfirmed,setRightsConfirmed]=useState(false);
  const [customPrices,setCustomPrices]=useState<Record<string,string>>({});
  const [imageRightsConfirmed, setImageRightsConfirmed] = useState(false);
  const [tab, setTab] = useState("All");
  const [versionSearch,setVersionSearch]=useState("");
  const [mode, setMode] = useState("SDK");
  const [previewWidth, setPreviewWidth] = useState(0);
  const [page,choosePage]=useState("home");
  const router = useRouter();
  const [brief,setBrief]=useState(initialBrief);
  const [failure,setFailure]=useState<ReturnType<typeof importReport>>();
  const [original,setOriginal]=useState<string>();
  const sourceBox=useRef<HTMLTextAreaElement>(null);
  const promptText =
    mode === "SDK" ? buildPrompt(brief) : mode === "HTML" ? customPrompt : prompt;
  const counts = {
    Published: rows.filter(r=>!r.archived && r.listed).length,
    Private: rows.filter(r=>!r.archived && !r.listed).length,
    Trash: rows.filter(r=>r.archived).length,
  };
  const visible = rows.filter(r=>!!r.archived===(tab==="Trash")&&(tab==="Trash"||tab==="All"||(tab==="Published")===r.listed)&&[r.package.name,r.package.slug,r.author_name].join(" ").toLowerCase().includes(versionSearch.trim().toLowerCase()));
  const versionGroups=new Map<string,typeof rows>();
  for(const row of visible)versionGroups.set(row.package.slug,[...(versionGroups.get(row.package.slug)??[]),row]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [ack, acknowledge] = useState(false);
  const [sections, setSections] = useState<ReturnType<typeof importSections>>(
    [],
  );
  const [section, selectSection] = useState("");
  const current = saved?.raw === raw ? saved : undefined;
  const disconnected = spec ? unreachablePages(spec) : [];
  const layouts = spec ? packageLayouts(spec) : [];
  const pageInfos = layouts.map(p=>inspectLayout(p.layout));
  const repairPrompt = repairInstructions(pageInfos);
  const layoutInfo=pageInfos.length ? {
    fields:pageInfos.flatMap(i=>i.fields),colors:pageInfos.flatMap(i=>i.colors),photos:pageInfos.flatMap(i=>i.photos),links:pageInfos.flatMap(i=>i.links),covers:pageInfos.reduce((sum,i)=>sum+i.covers,0),forms:pageInfos.reduce((sum,i)=>sum+i.forms,0)
  }:undefined;
  function modify(next: Package) {
    show(next);
    write(pretty(next));
    tell("");
  }
  function load(value: string, autoAdapt = false, before?:string) {
    setOriginal(before);
    setFailure(undefined);
    selectTool("Details");
    remember(undefined);
    setImageRightsConfirmed(false);
    setRightsConfirmed(false);setAuthor("BringMyWeb");setCustomPrices({});
    choosePage("home");
    setSections([]);
    selectSection("");
    setWarnings([]);
    acknowledge(false);
    write(value);
    reset(undefined);
    setResponses([]);
    tell("");
    try {
      const clean = cleanSource(value);

      if (clean.startsWith("<")) {
        const limits=htmlLimitations(clean);
        if(shellSource(clean)||limits.length){
          setFailure(importReport(value,new Error("This HTML uses features that the static converter cannot preserve."),[],limits));
          return;
        }
        setOriginal(value);
        {const loaded=validatedStudioPackage(fromHTML(clean));reset(loaded);write(pretty(loaded));}
        tell("HTML converted. Check your layout and fields before saving.");
        return;
      }
      if(clean.length>MAX_SOURCE_BYTES)throw Error("Source is too large. Supply a JSON package under 256 KB.");
      const parsed = JSON.parse(clean);
      if(!parsed?.personal || !parsed?.settings || parsed.base)assertPackageSize(parsed);
      const findings=inspectSource(clean);
      if(findings.length){
        setFailure(importReport(value,new Error("Check the highlighted fields."),findings));
        return;
      }
      if (parsed?.personal && parsed?.settings && !parsed.base) {
        const result = convertResume(parsed);
        reset(result);
        write(pretty(result));
        tell(
          "Résumé converted. Photo, phone and email omitted. Review names, links and all remaining text. Use fictional details for shared templates.",
        );
      } else {reset(validatedStudioPackage(parsed));}
    } catch (e) {
      const html = value.trim().replace(/^```html\s*/i,"").replace(/\s*```$/, "");
      if (autoAdapt && html.startsWith("<")) {
        adapt(undefined, value);
        return;
      }
      if(value.trim()) setFailure(importReport(value,e));
    }
  }
  function adapt(sectionIndex?: number, source = raw) {
    try {
      setFailure(undefined);
      const result = adaptHTML(cleanSource(source), sectionIndex);
      setOriginal(source);
      setSections([]);
      selectSection("");
      remember(undefined);
      {const loaded=validatedStudioPackage(result.spec);reset(loaded);write(pretty(loaded));}
      setResponses([]);
      setWarnings(result.notices);
      acknowledge(!result.notices.length);
      tell("Adapted HTML. Review the conversion report and preview.");
    } catch (e) {
      setFailure(importReport(source,e));
      if (sectionIndex === undefined) {
        try {
          setSections(importSections(cleanSource(source)));
        } catch {
          setSections([]);
        }
      }
    }
  }
  async function send(action: string, id?: string,extra?:Record<string,unknown>) {
    if(action==="save"&&Object.values(customPrices).some(v=>!Number.isInteger(+v)||+v<1||+v>10000000)){tell("Enter a whole-rupee price for each selected plan.");return;}
    if (action === "save" && warnings.length && !ack) {
      tell("Review and accept the conversion report first.");
      return;
    }
    if(action==="save"&&!rightsConfirmed){tell("Confirm your permission to distribute this template.");return;}
    if(action === "save" && spec && defaultImageCount(spec) && !imageRightsConfirmed) {selectTool("Pricing");tell("Confirm you have permission to use the default images.");return;}
    wait(true);
    tell("");
    try {
      if (action === "save") validatedStudioPackage(spec);
      const res = await fetch("/api/owner/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { action, id,...extra } : { action, package: spec, imageRightsConfirmed, author,rightsConfirmed,prices:Object.fromEntries(Object.entries(customPrices).filter(([,v])=>v.trim()).map(([k,v])=>[k,Number(v)])) }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      if (action === "save") remember({ id: result.id, raw, listed: false });
      else if(saved?.id===id&&action==="archive")remember(undefined);
      else if(saved?.id===id&&action==="plans")setCustomPrices(Object.fromEntries(Object.entries(extra?.prices??{}).map(([d,v])=>[d,String(v)])));
      else if (saved && saved.id === id && (action==="hide"||action==="list"))
        remember({ ...saved, listed: action === "list" });
      tell(
        action==="archive"?"Moved to Trash. Existing sites are unchanged.":action==="restore"?"Restored to Private.":action==="plans"?"Plans updated.":action==="curate"?"Gallery updated.":action === "save"
          ? "Saved privately. Ready to publish to the gallery."
          : action === "list"
            ? "Published in gallery."
            : "Hidden from new customers. Existing sites are unchanged.",
      );
      router.refresh();
    } catch (e) {
      tell(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      wait(false);
    }
  }
  const base = spec && designFor(spec.base);
  const previewSource = cleanSource(spec ? original ?? "" : raw);
  return (
    <div className="bm-library">
      <div className="bm-overview" aria-label="Filter saved versions">
        {Object.entries(counts).map(([status,count])=>
          <a key={status} href="#bm-versions" onClick={()=>{setTab(status);setVersionSearch("");}}>
            <strong>{count}</strong>{status}
          </a>)}
      </div>
      <nav className="bm-top">
        <a href="#bm-import">Import a design</a>
        {spec && <a href="#bm-preview">Check preview</a>}
        <a href="#bm-versions">Saved templates ({rows.filter(r=>!r.archived).length})</a>
        <Link href="/templates">View gallery ↗</Link>
      </nav>
      <details>
        <summary>Create with any AI · Copy master prompt</summary>
        <button aria-pressed={mode === "SDK"} onClick={() => setMode("SDK")}>
          Template SDK V1.8
        </button>
        <button aria-pressed={mode === "HTML"} onClick={() => setMode("HTML")}>
          Custom HTML layout
        </button>
        <button aria-pressed={mode === "JSON"} onClick={() => setMode("JSON")}>
          Native package
        </button>
        <p>
          {mode==="SDK" && brief.level>=5 ? "Use this plan to scope engineering work. It cannot be imported." : <>Choose Template SDK V1.8 for a new design. Send your AI the prompt with your design brief or HTML, then upload the JSON it returns.
          Check the page labels and phone preview before saving. Remove private data before sharing.</>}
        </p>
        {mode==="SDK" && <BriefControls value={brief} change={setBrief}/>}
        <textarea
          aria-label="Conversion instructions"
          readOnly
          value={promptText}
          onFocus={(e) => e.target.select()}
        />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(promptText);
              tell("Prompt copied.");
            } catch {
              tell("Select the prompt above and copy it manually.");
            }
          }}
        >
          Copy prompt
        </button>
        {mode === "SDK" && brief.level<5 && (
          <button onClick={() => load(pretty(sdkExample))}>
            Try SDK example
          </button>
        )}
      </details>
      <div className="bm-grid">
        <section>
          <h2 id="bm-import">Import a design</h2>
          <button type="button" onClick={()=>load(pretty(peaceStory))}>Try interactive Peace Treaty</button>
          <p>
            Upload a file or paste your design below. Review the conversion, check the phone preview, then set prices and save privately.
          </p>
          <label>
            HTML up to 5 MB · JSON up to 256 KB · SDK ZIP up to {MAX_ZIP_BYTES/1024} KB
            <input
              type="file"
              accept=".html,.htm,text/html,.json,application/json,.zip,application/zip"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const zip = /\.zip$/i.test(file.name);
                if (
                  file.size >
                  (zip
                    ? MAX_ZIP_BYTES
                    : /\.html?$/i.test(file.name)
                      ? MAX_SOURCE_BYTES
                      : MAX_PACKAGE_BYTES)
                ) {
                  load("");
                  tell(
                    "Choose HTML up to 5 MB, JSON up to 256 KB or SDK ZIP up to "+MAX_ZIP_BYTES/1024+" KB.",
                  );
                  return;
                }
                try {
                  const source = zip
                    ? await readSDKZip(new Uint8Array(await file.arrayBuffer()))
                    : await file.text();
                  if (zip) {
                    try {parsePackage(JSON.parse(source));}
                    catch(error){
                      load("");
                      write(source);
                      setFailure(importReport(source,error));
                      return;
                    }
                  }
                  load(source, !zip);
                } catch (e) {
                  load("");
                  tell(e instanceof Error ? e.message : "Could not read file.");
                }
              }}
            />
          </label>
          {!spec && raw.length > 120_000 && cleanSource(raw).startsWith("<") ? (
            <div className="bm-adapt">
              <p>
                Large HTML source loaded (
                {(new TextEncoder().encode(raw).length / 1024 / 1024).toFixed(
                  2,
                )}{" "}
                MB). The source is kept in memory rather than displayed in the
                editor.
              </p>
              <button onClick={() => load("")}>Remove file</button>
            </div>
          ) : (
            <textarea
              ref={sourceBox}
              placeholder="Paste HTML or a .bmw.json package"
              value={raw}
              aria-label="HTML or template JSON"
              onChange={(e) => {
                setFailure(undefined);
                setOriginal(undefined);
                remember(undefined);
                write(e.target.value);
                setSections([]);
                selectSection("");
                setWarnings([]);
                acknowledge(false);
                reset(undefined);
                tell("");
                setResponses([]);
              }}
            />
          )}
          {previewSource.startsWith("<") && <HtmlPreview
            source={previewSource}
            converted={!!spec}
            showLine={spec || raw.length>120_000 ? undefined : line=>{
              const range=sourceLine(raw,line);
              const box=sourceBox.current;
              if(!box||!range)return;
              box.focus();
              box.setSelectionRange(...range);
            }}
          />}
          {!spec && failure && <Diagnosis report={failure}
            show={at=>{
              const el=sourceBox.current;
              if(!el)return;
              const offset=raw.slice(0,at).replace(/\r\n/g,"\n").length;
              el.focus();
              el.setSelectionRange(offset,offset+1);
            }}
            apply={fixed=>load(fixed,false,raw)}
          />}
          {spec && original && <button type="button" onClick={()=>{
            if(!confirm("Replace this preview and its edits with the original source?"))return;
            load("");
            write(original);
          }}>Restore original source</button>}
          {!spec && <button className="bm-primary" disabled={!raw.trim()} onClick={() => load(raw, true)}>
            Validate & preview
          </button>}
          {!spec && cleanSource(raw).startsWith("<") && (
            <div className="bm-adapt">
              <button onClick={() => adapt()}>Adapt incompatible HTML</button>
              <small>
                Converts supported styles and text. Scripts, external assets and
                unsupported actions are removed and reported. Original HTML
                stays on your device.
              </small>
            </div>
          )}
          {!spec && sections.length > 0 && (
            <section className="bm-report" aria-label="Import one section">
              <h3>Import part of this page</h3>
              <p>
                The whole design could not be converted within the editable
                package limits. Choose one section to use as a smaller starting
                point.
              </p>
              <label>
                Page section
                <select
                  value={section}
                  onChange={(e) => selectSection(e.target.value)}
                >
                  <option value="">Choose a section</option>
                  {sections.map((s) => (
                    <option key={s.index} value={s.index}>
                      {s.label} · {s.elements} elements
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={section === ""}
                onClick={() => adapt(Number(section))}
              >
                Adapt selected section
              </button>
            </section>
          )}
          {layoutInfo && (
            <section className="bm-report" aria-label="Editable features">
              <h3>What customers can edit</h3>
              {disconnected.length>0 && <p role="alert">
                No path from Home to {disconnected.join(", ")}. Add page links in the package and import again before sharing.
              </p>}
              <p>
                {pageInfos.length} {pageInfos.length===1?"page":"pages"} · {layoutInfo.fields.length} text blocks ·{" "}
                {layoutInfo.colors.length} detected colour settings
              </p>
              <p>
                {layoutInfo.covers || layoutInfo.photos.length
                  ? (layoutInfo.covers + layoutInfo.photos.length) + " editable photo slots."
                  : "No editable photo slot."}{" "}
                {layoutInfo.links.length > 0 && layoutInfo.links.length + " links. "}
                {layoutInfo.forms
                  ? "Native form or menu settings included."
                  : "No working form or menu included."}
              </p>
              <small>
                Text and supported typography are editable. Original scripts and
                arbitrary page structure are not customer controls.
              </small>
            </section>
          )}
          {warnings.length > 0 && (
            <section id="bm-conversion" className="bm-report" aria-label="Conversion report">
              <h3>Review conversion changes</h3>
              <ul>
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <label>
                <input
                  type="checkbox"
                  checked={ack}
                  onChange={(e) => acknowledge(e.target.checked)}
                />{" "}
                I checked the preview and accept these changes.
              </label>
            </section>
          )}
          {!spec && (
            <>
              <h3>Or try a starter</h3>{" "}
              <button className="bm-demo night" onClick={() => load(demos[0])}>
                After Hours <small>Registration</small>
              </button>
              <button className="bm-demo lunch" onClick={() => load(demos[1])}>
                The Sunday Table <small>RSVP</small>
              </button>
              <h3>Browse by purpose</h3>
              {Object.entries(groups).map(([key, name]) => (
                <details key={key}>
                  <summary>{name}</summary>
                  {starters
                    .filter((s) => s.topic && topics[s.topic][0] === key)
                    .map((s) => (
                      <button key={s.slug} onClick={() => load(pretty(s))}>
                        {s.name}
                      </button>
                    ))}
                </details>
              ))}
              <h3>Native starters</h3>
              <p>
                Paste a package or choose a starter. For Resume Studio, use
                Export JSON without a photo. Use fictional details only. Gallery
                templates are shared with other users.
              </p>
              {samples.map((p) => (
                <button key={p.slug} onClick={() => load(pretty(p))}>
                  {"menu" in p || "profile" in p
                    ? p.name
                    : designFor(p.base)!.name}
                </button>
              ))}
            </>
          )}
          {spec && (
            <button
              onClick={() => {
                if (!current && !confirm("Discard this unsaved design?"))
                  return;
                remember(undefined);
                setWarnings([]);
                acknowledge(false);
                reset(undefined);
                tell("");
                setOriginal(undefined);
                write("");
                setResponses([]);
              }}
            >
              Start over
            </button>
          )}
          {spec && base && (
            <>
              <h3 id="bm-settings">Personalize</h3>
              <div className="bm-history">{[false,true].map(forward=><button key={String(forward)} type="button" disabled={busy||!(forward?history.canRedo:history.canUndo)} onClick={()=>{
                const next=history.move(forward);
                if(next){write(pretty(next));tell("");choosePage("home");}
              }}>{forward?"Redo ↷":"↶ Undo"}</button>)}</div>
              <div className="bm-tools" role="group" aria-label="Template settings">
                {["Details","Design","Pricing"].map(t=><button key={t} type="button" aria-pressed={tool===t} onClick={()=>selectTool(t)}>{t}</button>)}
              </div>
              <div hidden={tool!=="Details"}>
              <label>
                Gallery category
                <select
                  value={topicFor(spec.base, spec.topic, !!spec.menu)}
                  onChange={(e) => {
                    const topic = e.target.value;
                    if (!isTopic(topic)) return;
                    const next = { ...spec, topic };
                    show(next);
                    write(pretty(next));
                  }}
                >
                  {Object.entries(groups).map(([key, name]) => (
                    <optgroup label={name} key={key}>
                      {Object.entries(topics)
                        .filter(([, v]) => v[0] === key)
                        .map(([value, v]) => (
                          <option value={value} key={value}>
                            {v[1]}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <small>
                Changing the category moves the listing. Its features stay the same; default
                publishing durations follow the template family.
              </small>
              {!spec.profile && !spec.colorPalettes && (
                <label>
                  Theme
                  <select
                    value={spec.theme}
                    onChange={(e) => {
                      const next = { ...spec, theme: e.target.value };
                      show(next);
                      write(pretty(next));
                    }}
                  >
                    {(spec.base === "birthday-surprise"
                      ? birthdayThemes
                      : Object.keys(palettes)
                    ).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              )}
              {spec.base === "birthday-surprise" && (
                <label>
                  Recipient
                  <input
                    value={spec.recipient}
                    onChange={(e) => {
                      const next = { ...spec, recipient: e.target.value };
                      show(next);
                      write(pretty(next));
                    }}
                  />
                </label>
              )}
              {["name", "slug", "description"].map((k) => (
                <label key={k}>
                  {k}
                  <input
                    value={String(spec[k as keyof Package])}
                    onChange={(e) => {
                      const next = { ...spec, [k]: e.target.value };
                      show(next);
                      write(pretty(next));
                    }}
                  />
                </label>
              ))}
              <button onClick={()=>selectTool("Design")}>Edit design →</button>
              </div>
              <div hidden={tool!=="Design"}>
              <ListingImages spec={spec} change={next=>{setImageRightsConfirmed(false);modify(next);}}/>
              {spec.forms && <details><summary>Forms ({spec.forms.length})</summary><StudioFormControls forms={spec.forms} change={forms=>modify({...spec,forms})}/></details>}
              {(spec.menu||spec.profile)&&<details className="bm-editor-group"><summary>{spec.menu?"Menu & ordering":"Résumé settings"}</summary><Controls spec={spec} change={modify}/></details>}
              <button
                type="button"
                onClick={() => {
                  const link = document.createElement("a");
                  link.href = URL.createObjectURL(
                    new Blob([pretty(spec)], { type: "application/json" }),
                  );
                  link.download = spec.slug + ".bmw.json";
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
                }}
              >
                Download JSON
              </button>
              {spec.layout ? (
                <>
                  <PagePicker spec={spec} page={page} select={choosePage} change={modify}/>
                  <FieldMapper key={"mapping-"+page} spec={spec} page={page} change={modify} />
                  <LayoutFields key={page} spec={spec} page={page} change={modify} />
                  {!spec.forms && packageLayouts(spec).some(p=>includesTag(p.layout, "registration")) && (
                    <details>
                      <summary>
                        Registration questions ({spec.questions?.length})
                      </summary>
                      <p>
                        Name, phone and consent are included. Add up to five
                        extra fields.
                      </p>
                      {spec.questions?.map((q, i) => (
                        <div key={i}>
                          <label>
                            Field label
                            <input
                              maxLength={36}
                              value={q.label}
                              onChange={(e) =>
                                modify({
                                  ...spec,
                                  questions: spec.questions?.map((x, j) =>
                                    j === i
                                      ? { ...x, label: e.target.value }
                                      : x,
                                  ),
                                })
                              }
                            />
                          </label>
                          <select
                            aria-label="Question type"
                            value={q.type}
                            onChange={(e) =>
                              modify({
                                ...spec,
                                questions: spec.questions?.map((x, j) =>
                                  j === i
                                    ? {
                                        label: q.label,
                                        required: q.required,
                                        type: e.target.value as typeof q.type,
                                        ...(e.target.value === "select"
                                          ? {
                                              choices: ["Option A", "Option B"],
                                            }
                                          : {}),
                                      }
                                    : x,
                                ),
                              })
                            }
                          >
                            {["text", "select", "email", "number", "date"].map(
                              (t) => (
                                <option key={t}>{t}</option>
                              ),
                            )}
                          </select>
                          {q.type === "select" && (
                            <label>
                              Options, one per line
                              <textarea
                                value={q.choices?.join("\n")}
                                onChange={(e) =>
                                  modify({
                                    ...spec,
                                    questions: spec.questions?.map((x, j) =>
                                      j === i
                                        ? {
                                            ...x,
                                            choices: e.target.value.split("\n"),
                                          }
                                        : x,
                                    ),
                                  })
                                }
                              />
                            </label>
                          )}
                          <label>
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={() =>
                                modify({
                                  ...spec,
                                  questions: spec.questions?.map((x, j) =>
                                    j === i
                                      ? { ...x, required: !x.required }
                                      : x,
                                  ),
                                })
                              }
                            />{" "}
                            Required
                          </label>
                          <button
                            onClick={() =>
                              modify({
                                ...spec,
                                questions: spec.questions?.filter(
                                  (_, j) => i !== j,
                                ),
                              })
                            }
                          >
                            Remove field
                          </button>
                        </div>
                      ))}
                      <button
                        disabled={spec.questions?.length === 5}
                        onClick={() =>
                          modify({
                            ...spec,
                            questions: [
                              ...(spec.questions ?? []),
                              {
                                type: "text",
                                required: false,
                                label:
                                  "Question " +
                                  ((spec.questions?.length ?? 0) + 1),
                              },
                            ],
                          })
                        }
                      >
                        Add question
                      </button>
                    </details>
                  )}
                </>
              ) : (
                spec.content.map((v, i) => (
                  <label key={i}>
                    {spec.labels[i]}
                    <textarea
                      rows={2}
                      value={v}
                      onChange={(e) => {
                        const next = {
                          ...spec,
                          content: spec.content.map((s, j) =>
                            i === j ? e.target.value : s,
                          ),
                        };
                        show(next);
                        write(pretty(next));
                      }}
                    />
                  </label>
                ))
              )}
              <button className="bm-primary" onClick={()=>selectTool("Pricing")}>Review pricing →</button>
              </div>
              <div hidden={tool!=="Pricing"}>
                <h4>Listing &amp; publishing prices</h4>
                <label>Creator / studio name<input value={author} maxLength={80} onChange={e=>{setAuthor(e.target.value);remember(undefined);}}/></label>
                <label><input type="checkbox" checked={rightsConfirmed} onChange={e=>{setRightsConfirmed(e.target.checked);remember(undefined);}}/> I own or have permission to distribute this design and its included assets.</label>
          {spec && defaultImageCount(spec)>0 && <section className="bm-report" aria-label="Default images"><h3>Default images ({defaultImageCount(spec)})</h3><p>These images load from their original public hosts until the customer replaces them. External hosts may receive visitor IP addresses, and images can disappear if removed by the host.</p><label><input type="checkbox" checked={imageRightsConfirmed} onChange={e=>setImageRightsConfirmed(e.target.checked)}/> I have permission to reuse and serve these images to customers.</label></section>}
                <PlanPicker prices={customPrices} change={v=>{setCustomPrices(v);remember(undefined);}}/>
                {!Object.keys(customPrices).length&&<small>Default plans · {plans.filter(p=>p.templateId===base.id).map(p=>p.durationDays+" days ₹"+p.priceInr).join(" · ")||"No active plans"}</small>}
                <Link href="/dashboard/owner#owner-pricing-heading">Manage saved template prices ↗</Link>
              <p>Save privately, then choose Publish template to make it visible.</p>
              {warnings.length > 0 && !ack && <p><a href="#bm-conversion">Review conversion changes before saving ↑</a></p>}
              <button
                className="bm-primary"
                disabled={busy || (warnings.length > 0 && !ack)}
                onClick={() => send("save")}
              >
                Save private version
              </button>
              </div>
            </>
          )}
        </section>
        <section>
          <h2 id="bm-preview">Customer preview</h2>
          {spec && <a className="bm-return" href="#bm-settings">Return to settings ↑</a>}
          <div className="bm-preview-controls" role="group" aria-label="Customer preview device">
            {([["Full width", 0], ["Tablet", 768], ["Phone", 375], ["Small phone", 320]] as const).map(([label,width]) =>
              <button key={label} type="button" aria-pressed={previewWidth===width} onClick={()=>setPreviewWidth(width)}>{label}</button>)}
          </div>
          {layouts.length > 0 && <section className="bm-report" aria-label="Page checks">
            <h3>Check each page</h3>
            {repairPrompt && <details>
              <summary>Improve the editing panel with AI</summary>
              <p>These suggestions are optional. Paste this into the same AI chat that created your JSON, then validate the revised file. This prompt contains no customer text.</p>
              <textarea readOnly rows={5} aria-label="Editing panel improvements" value={repairPrompt} onFocus={e=>e.currentTarget.select()}/>
              <button type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(repairPrompt); tell("Improvement prompt copied."); }
                catch { tell("Select and copy the improvement prompt manually."); }
              }}>Copy improvement prompt</button>
            </details>}
            <small>Choose a page to preview it below. Device widths are limited by the available space.</small>
            {layouts.map(({slug,title},index) => {
              const info = pageInfos[index];
              return <div key={slug}>
                <button type="button" aria-pressed={page===slug} onClick={()=>choosePage(slug)}>{title}</button>{" "}
                <small>{info.fields.length} text blocks · {info.photos.length+info.covers} photo slots · {info.links.length} links · {info.forms} forms or menus</small>
                {disconnected.includes(title) && <p>Missing a link from Home. Check navigation before publishing.</p>}
                {fieldWarnings(info.fields).map(warning => <p key={warning}>{warning}</p>)}
              </div>;
            })}
          </section>}
          {spec && base ? (
            <>
              <p>
                Test submissions stay here. No enquiry is delivered to a customer inbox.
              </p>
              <div
                className="bm-window"
                style={{ maxWidth: previewWidth || "100%", margin: "auto" }}
              >
                <InstantPage
                  key={spec.slug + responses.length}
                  design={base}
                  doc={seed(spec)}
                  page={page}
                  onPageChange={choosePage}
                  send={
                    !base.inbox && !spec.forms
                      ? undefined
                      : async (data) => {
                          setResponses((prev) => [
                            String(data.name) +
                              " · " +
                              String(data.phone) +
                              " · " +
                              (spec.forms?.find(f=>f.id===data.formId) ? studioFormMessage(spec.forms.find(f=>f.id===data.formId)!,data.answers) : String(data.message)),
                            ...prev,
                          ]);
                        }
                  }
                />
              </div>
              {(base.inbox || spec.forms) && (
                <>
                  <h3>Test inbox · {responses.length}</h3>
                  {responses.length>0 && <button type="button" onClick={()=>setResponses([])}>Clear test responses</button>}
                  {responses.map((r, i) => (
                    <p key={i}>{r}</p>
                  ))}
                </>
              )}
            </>
          ) : (
            <p>Choose a starter or validate your package to see the result.</p>
          )}
        </section>
      </div>
      {(notice || current) && (
        <div className="bm-notice" role="status">
          <span>{notice || spec?.name}</span>
          {current &&
            (current.listed ? (
              <a href={"/templates/design/" + current.id}>
                View published design ↗
              </a>
            ) : (
              <button
                className="bm-primary"
                disabled={busy}
                onClick={() => {
                  if (confirm("Publish " + spec?.name + " to the gallery?"))
                    void send("list", current.id);
                }}
              >
                Publish to gallery →
              </button>
            ))}
        </div>
      )}
      <section>
        <h2 id="bm-versions">Saved templates</h2>
        <div className="bm-version-toolbar">
          <div role="group" aria-label="Template status">{["All","Private","Published","Trash"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
          <label>Find a template<input type="search" placeholder="Name, slug or creator" value={versionSearch} onChange={e=>setVersionSearch(e.target.value)}/></label>
        </div>
        <p>Open a version to edit it. Hide it to remove it from the gallery, or delete it to move it to Trash. Existing customer websites are not affected.</p>
        {!versionGroups.size&&<p>No saved templates match.</p>}
        {[...versionGroups.entries()].map(([slug,versions])=>{
          const active=versions.find(r=>r.listed)??versions[0];
          const older=versions.filter(r=>r.id!==active.id);
          const renderVersion=(row:typeof active)=>row.archived?<div className="bm-version-row" key={row.id}><div>{row.package.name}<small>{formatIndiaTimestamp(row.created_at)}</small></div><div className="bm-version-actions"><button type="button" disabled={busy} onClick={()=>send("restore",row.id)}>Restore privately</button></div></div>:<div className="bm-version-row" key={row.id}>
            <div><strong>{row.package.name}</strong> <span className="bm-version-state">{row.listed?"In gallery":"Private"}</span><small>{formatIndiaTimestamp(row.created_at)}{!row.rights_confirmed&&!row.listed?" · Rights confirmation needed":""}</small></div>
            <div className="bm-version-actions"><button onClick={()=>{
              load(pretty(row.package));
              setAuthor(row.author_name);setRightsConfirmed(row.rights_confirmed);setImageRightsConfirmed(row.rights_confirmed);setCustomPrices(Object.fromEntries(Object.entries(row.price_overrides??{}).map(([k,v])=>[k,String(v)])));
              remember({raw:pretty(row.package),id:row.id,listed:row.listed});requestAnimationFrame(()=>document.getElementById("bm-settings")?.scrollIntoView());
            }} disabled={busy} type="button">Open</button>
            <button type="button" className={row.listed?"":"bm-primary"} disabled={busy||(!row.listed&&!row.rights_confirmed)} onClick={()=>{if(window.confirm((row.listed?"Hide ":"Publish ")+row.package.name+"?"))void send(row.listed?"hide":"list",row.id);}}>{row.listed?"Hide":"Publish template"}</button>
            <button type="button" className="bm-delete-version" disabled={busy} onClick={()=>{
              if(window.confirm("Move "+row.package.name+" to Trash? It will be removed from the gallery. Existing customer websites and their plans are unchanged. You can restore this version later."))void send("archive",row.id);
            }}>Delete</button></div>
            <ManageListing key={JSON.stringify([row.gallery_rank,row.gallery_badge,row.price_overrides])} row={row} busy={busy} send={send}/>
          </div>;
          return <article key={slug} className="bm-version-group">{renderVersion(active)}{older.length>0&&<details className="bm-older-versions"><summary>{older.length} other saved {older.length===1?"version":"versions"}</summary>{older.map(renderVersion)}</details>}</article>;
        })}
      </section>
    </div>
  );
}

