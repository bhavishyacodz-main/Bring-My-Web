"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AcademyPage } from "./academy";
import {
  type Academy,
  readAcademy,
  withAcademy,
  review,
  palettes,
} from "./model";
import type { SiteDocument } from "../template-types";
import "./studio.css";

const hints = {
  Layout:
    "Pick a starting layout. You can switch any time without losing your text.",
  Content:
    "Say who you teach and what they’ll learn. Try “Maths for Classes 9 to 12”.",
  Courses:
    "Add a subject, days and fees. Leave the fee blank if you prefer to discuss it.",
  Teachers: "Optional. Introduce the people teaching your classes.",
  Contact:
    "Add a location or phone number if you like. The form always goes to this website’s dashboard.",
  Photo: "Use your own classroom photo or keep the book illustration.",
  Design:
    "Pick a colour for buttons and accents. Your visitors will see it immediately after you publish.",
  Sections:
    "Choose which sections to display. Remove any private information before publishing.",
  Review: "Check the preview and try the form before sharing your website.",
};
type Panel = keyof typeof hints;
const steps = Object.keys(hints) as Panel[];
type Props = {
  initial: SiteDocument;
  siteId: string;
  assets: Record<string, string>;
  disabled: boolean;
  seed: boolean;
  save: (doc: SiteDocument) => Promise<unknown>;
  upload: (file: Blob) => Promise<{ assetId: string; publicUrl: string }>;
  publication: ReactNode;
  exit: () => void;
};
type Snapshot = { data: Academy; photo: string };
export function ClassLinkStudio({
  initial,
  assets,
  save,
  upload,
  publication,
  exit,
  siteId,
  disabled,
  seed,
}: Props) {
  const [history, setHistory] = useState(() => {
    const photo = String(
      initial.sections.find((s) => s.type === "hero")?.props.heroImageAssetId ||
        "",
    );
    return {
      back: [] as Snapshot[],
      now: { data: readAcademy(initial)!, photo },
      forward: [] as Snapshot[],
    };
  });
  const { now, back, forward } = history;
  const { data, photo } = now;
  const [urls, setUrls] = useState(assets);
  const [saved, setSaved] = useState<Snapshot | null>(seed ? null : now);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [guide, setGuide] = useState(false);
  const [preview, setPreview] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [welcome, setWelcome] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const dirty = now !== saved;
  const unsafe = dirty || saving || uploading;
  const issues = review(data, !!photo);
  const index = panel ? steps.indexOf(panel) : 0;
  const guideKey = "classlink:guide:" + siteId;

  useEffect(() => {
    if (!unsafe) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsafe]);

  // A single in-flight save owns the revision. Changes made during that save
  // are debounced again after the new revision arrives, including undo.
  useEffect(() => {
    if (!dirty || saving || error || disabled) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        await save(withAcademy(initial, now.data, now.photo));
        setSaved(now);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not save your changes.",
        );
      } finally {
        setSaving(false);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [dirty, saving, error, initial, now, save, disabled]);

  function change(patch: Partial<Academy>, newPhoto?: string) {
    setError("");
    setHistory((h) => ({
      back: [...h.back.slice(-49), h.now],
      now: {
        data: { ...h.now.data, ...patch },
        photo: newPhoto ?? h.now.photo,
      },
      forward: [],
    }));
  }
  function open(step: Panel, guided = guide) {
    setWelcome(false);
    setPreview(false);
    setPanel(step);
    setGuide(guided);
    const target = {
      Layout: ".cl-intro",
      Content: ".cl-intro",
      Photo: ".cl-art",
      Design: ".cl-intro",
      Contact: ".cl-contact",
      Courses: ".cl-intro + section",
      Teachers: ".cl-teachers",
      Sections: ".cl-contact",
      Review: ".cl-site > header",
    }[step];

    if (guided)
      try {
        sessionStorage.setItem(guideKey, step);
      } catch {
        /* Optional resume */
      }
    requestAnimationFrame(() => {
      const sheet = panelRef.current;
      if (!sheet) return;
      sheet.scrollTop = 0;
      sheet.closest(".cls-root")
        ?.querySelector('.cls-tools [aria-pressed="true"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
      sheet
        .closest(".cls-work")
        ?.querySelector(target)
        ?.scrollIntoView({ block: "nearest" });
      sheet
        .querySelector<HTMLElement>('input[type="text"],textarea')
        ?.focus({ preventScroll: true });
    });
  }
  function resume() {
    let step = "Layout";
    try {
      step = sessionStorage.getItem(guideKey) || step;
    } catch {
      /* Optional resume */
    }
    open(steps.find((s) => s === step) ?? "Layout", true);
  }
  function textField(
    label: string,
    key: "name" | "title" | "intro" | "phone" | "address" | "alt",
    limit: number,
  ) {
    const props = {
      value: data[key],
      maxLength: limit,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => change({ [key]: e.target.value }),
    };
    return (
      <label>
        {label}
        {key === "intro" ? (
          <textarea rows={4} {...props} />
        ) : (
          <input type="text" {...props} />
        )}
      </label>
    );
  }
  function toggle(label: string, key: "showContact" | "showCourses") {
    return (
      <label>
        <input
          type="checkbox"
          checked={data[key]}
          onChange={(e) => change({ [key]: e.target.checked })}
        />{" "}
        {label}
      </label>
    );
  }
  return (
    <div className="cls-root">
      <header className="cls-bar">
        <button
          onClick={() => (unsafe ? setLeaving(true) : exit())}
          aria-label="Leave editor"
        >
          ←
        </button>
        <strong>ClassLink</strong>
        <span role="status">
          {error
            ? "Save failed"
            : uploading
              ? "Uploading…"
              : unsafe
                ? "Saving…"
                : "Saved"}
        </span>
        {!preview && (
          <>
            <button
              aria-label="Undo"
              disabled={!back.length}
              onClick={() => {
                setError("");
                setHistory({
                  back: back.slice(0, -1),
                  now: back.at(-1)!,
                  forward: [now, ...forward],
                });
              }}
            >
              ↶
            </button>
            <button
              aria-label="Redo"
              disabled={!forward.length}
              onClick={() => {
                setError("");
                setHistory({
                  back: [...back, now],
                  now: forward[0],
                  forward: forward.slice(1),
                });
              }}
            >
              ↷
            </button>
          </>
        )}
        <button className="cls-device" onClick={() => setMobile(!mobile)}>
          {mobile ? "Desktop" : "Phone"}
        </button>
        <button
          onClick={() => {
            setPreview(!preview);
            setWelcome(false);
          }}
        >
          {preview ? "Edit" : "Preview"}
        </button>
        <button className="cls-primary" onClick={() => open("Review")}>
          Publish
        </button>
      </header>
      {error && (
        <div className="cls-warning" role="alert">
          {error} <button onClick={() => setError("")}>Retry save</button>
        </div>
      )}
      {leaving && (
        <div className="cls-warning" role="alert">
          {unsafe ? "Some changes haven’t saved yet." : "All changes saved."}
          <button onClick={() => setLeaving(false)}>Stay</button>
          <button onClick={exit}>
            {unsafe ? "Leave without waiting" : "Back to My Sites"}
          </button>
        </div>
      )}
      {!preview && (
        <nav className="cls-tools" aria-label="Editing tools">
          <button
            className="cls-guide"
            onClick={() => (guide ? setGuide(false) : resume())}
          >
            {guide ? "Hide guide" : "Guide me"}
          </button>
          {steps.slice(0, -1).map((step) => (
            <button
              key={step}
              aria-pressed={step === panel}
              onClick={() => open(step)}
            >
              {step}
            </button>
          ))}
        </nav>
      )}
      <div className="cls-work">
        <div className="cls-canvas">
          <div className={mobile ? "cls-phone" : "cls-screen"}>
            <AcademyPage
              key={String(preview)}
              data={data}
              image={urls[photo]}
              edit={preview ? undefined : (section) => open(section as Panel)}
            />
          </div>
        </div>
        {!preview && (welcome || panel) && (
          <aside
            ref={panelRef}
            className="cls-sheet"
            aria-label="Editing panel"
          >
            <button
              className="cls-close"
              aria-label="Close panel"
              onClick={() => {
                setPanel(null);
                setWelcome(false);
              }}
            >
              ×
            </button>
            {welcome && (
              <>
                <small>YOUR WEBSITE</small>
                <h2>Make it yours</h2>
                <p>
                  Tap a heading, photo or course to edit it. Changes save to
                  your private draft.
                </p>
                <button className="cls-primary" onClick={resume}>
                  Guide me step by step →
                </button>
                <button onClick={() => setWelcome(false)}>
                  I’ll customize it myself
                </button>
              </>
            )}
            {panel && (
              <>
                {guide && (
                  <>
                    <small>
                      STEP {index + 1} OF {steps.length}
                    </small>
                    <progress value={index + 1} max={steps.length} />
                  </>
                )}
                <h2>{panel}</h2>
                {(guide || panel === "Review") && <p>{hints[panel]}</p>}
                {panel === "Layout" &&
                  ["Split", "Stacked"].map((layout) => (
                    <button
                      key={layout}
                      aria-pressed={data.layout === layout}
                      onClick={() => change({ layout })}
                    >
                      <span className={"cls-sample " + layout}>
                        <i />
                        <i />
                      </span>
                      {layout === "Split" ? "Side by side" : "Centred"}
                    </button>
                  ))}
                {panel === "Content" && (
                  <>
                    {textField("Centre name", "name", 80)}
                    {textField("Headline", "title", 100)}
                    {textField("Introduction", "intro", 280)}
                  </>
                )}
                {panel === "Courses" && (
                  <>
                    {toggle("Show courses", "showCourses")}
                    {data.showCourses &&
                      data.courses.map((course, i) => (
                        <div className="cls-course" key={i}>
                          {(["title", "schedule", "fee"] as const).map(
                            (k, j) => (
                              <label key={k}>
                                {["Course name", "Batch times", "Fees"][j]}
                                <input
                                  type="text"
                                  maxLength={90}
                                  value={course[k]}
                                  onChange={(e) =>
                                    change({
                                      courses: data.courses.map((c, n) =>
                                        n === i
                                          ? { ...c, [k]: e.target.value }
                                          : c,
                                      ),
                                    })
                                  }
                                />
                              </label>
                            ),
                          )}
                          <button
                            onClick={() =>
                              change({
                                courses: data.courses.filter((_, n) => n !== i),
                              })
                            }
                          >
                            Remove course
                          </button>
                        </div>
                      ))}
                    {data.showCourses && data.courses.length < 30 && (
                      <button
                        onClick={() =>
                          change({
                            courses: [
                              ...data.courses,
                              { title: "", schedule: "", fee: "" },
                            ],
                          })
                        }
                      >
                        + Add course
                      </button>
                    )}
                  </>
                )}
                {panel === "Teachers" && (
                  <>
                    {data.teachers.map((teacher, i) => (
                      <div className="cls-course" key={i}>
                        {(["name", "subject"] as const).map((k) => (
                          <label key={k}>
                            {k === "name" ? "Teacher name" : "Subject"}
                            <input
                              type="text"
                              maxLength={90}
                              value={teacher[k]}
                              onChange={(e) =>
                                change({
                                  teachers: data.teachers.map((t, n) =>
                                    n === i ? { ...t, [k]: e.target.value } : t,
                                  ),
                                })
                              }
                            />
                          </label>
                        ))}
                        <button
                          onClick={() =>
                            change({
                              teachers: data.teachers.filter((_, n) => n !== i),
                            })
                          }
                        >
                          Remove teacher
                        </button>
                      </div>
                    ))}
                    {data.teachers.length < 20 && (
                      <button
                        onClick={() =>
                          change({
                            teachers: [
                              ...data.teachers,
                              { name: "", subject: "" },
                            ],
                          })
                        }
                      >
                        + Add teacher
                      </button>
                    )}
                  </>
                )}
                {panel === "Contact" && (
                  <>
                    {toggle("Show contact details", "showContact")}
                    {data.showContact && (
                      <>
                        {textField("Location", "address", 180)}
                        {textField("Phone", "phone", 30)}
                      </>
                    )}
                    <p>Find admissions in My Sites → Open dashboard.</p>
                  </>
                )}
                {panel === "Photo" && (
                  <>
                    <label>
                      Cover photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploading}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          e.target.value = "";
                          setUploading(true);
                          setMediaError("");
                          try {
                            const result = await upload(file);
                            setUrls((prev) => ({
                              ...prev,
                              [result.assetId]: result.publicUrl,
                            }));
                            change(
                              { zoom: 100, x: 50, y: 50, alt: "" },
                              result.assetId,
                            );
                          } catch (err) {
                            setMediaError(
                              err instanceof Error
                                ? err.message
                                : "Upload failed.",
                            );
                          } finally {
                            setUploading(false);
                          }
                        }}
                      />
                    </label>
                    {mediaError && <p role="alert">{mediaError}</p>}
                    {photo && (
                      <>
                        {textField("Photo description", "alt", 160)}
                        {(["zoom", "x", "y"] as const).map((key, i) => (
                          <label key={key}>
                            {["Zoom", "Horizontal crop", "Vertical crop"][i]}
                            <input
                              type="range"
                              min={i ? 0 : 100}
                              max={i ? 100 : 250}
                              value={data[key]}
                              onChange={(e) =>
                                change({ [key]: Number(e.target.value) })
                              }
                            />
                          </label>
                        ))}
                        <button
                          onClick={() => change({ x: 50, y: 50, zoom: 100 })}
                        >
                          Reset crop
                        </button>
                        <button onClick={() => change({ alt: "" }, "")}>
                          Use illustration
                        </button>
                      </>
                    )}
                  </>
                )}
                {panel === "Design" &&
                  Object.entries(palettes).map(([palette, color]) => (
                    <button
                      key={palette}
                      aria-pressed={palette === data.palette}
                      onClick={() => change({ palette })}
                    >
                      <b style={{ color }}>● </b>
                      {palette}
                    </button>
                  ))}
                {panel === "Sections" && (
                  <>
                    {toggle("Course list", "showCourses")}
                    {toggle("Contact details", "showContact")}
                    <p>The admissions form stays available.</p>
                  </>
                )}
                {panel === "Review" && (
                  <>
                    {issues.map(([step, label]) => (
                      <button key={step} onClick={() => open(step as Panel)}>
                        {label} →
                      </button>
                    ))}
                    {unsafe ? (
                      <p>Finish saving before publishing.</p>
                    ) : (
                      !issues.length && (
                        <div className="cls-publish">{publication}</div>
                      )
                    )}
                  </>
                )}
                {guide && (
                  <footer>
                    {index > 0 && (
                      <button onClick={() => open(steps[index - 1])}>
                        Back
                      </button>
                    )}
                    {index < steps.length - 1 && (
                      <button
                        className="cls-primary"
                        onClick={() => open(steps[index + 1])}
                      >
                        Next · {steps[index + 1]} →
                      </button>
                    )}
                  </footer>
                )}
              </>
            )}
          </aside>
        )}
      </div>
      {!preview && !panel && !welcome && (
        <div className="cls-tip">Tap a section to edit it.</div>
      )}
    </div>
  );
}
