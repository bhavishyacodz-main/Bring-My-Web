"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { SiteDocument } from "../template-types";
import { keys, type Design } from "./model";
import { InstantPage } from "./page";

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
    [images, setImages] = useState<Record<string, string>>({});
  const dirty = doc !== saved;
  const p = doc.sections[0].props as Record<string, string>;
  const shop = d.slug === "product-catalogue",
    cv = d.slug === "interactive-resume";
  const fields = [
    ...d.labels,
    ...(shop
      ? ["WhatsApp number with country code"]
      : cv
        ? ["Contact email (optional)"]
        : []),
  ];
  function editBirthday(key: "theme" | "memories" | "notes", value: string) {
    update((prev) => ({ ...prev, metadata: { ...prev.metadata, birthdaySurprise: { ...(prev.metadata.birthdaySurprise && typeof prev.metadata.birthdaySurprise === "object" && !Array.isArray(prev.metadata.birthdaySurprise) ? prev.metadata.birthdaySurprise : {}), [key]: value } } }));
    report("");
  }
  const birthdayMeta = doc.metadata.birthdaySurprise && typeof doc.metadata.birthdaySurprise === "object" && !Array.isArray(doc.metadata.birthdaySurprise) ? doc.metadata.birthdaySurprise as Record<string, unknown> : {};
  function edit(k: string, v: string) {
    update((prev) => ({
      ...prev,
      site: { ...prev.site, ...(k === "heading" ? { title: v } : {}) },
      sections: [
        { ...prev.sections[0], props: { ...prev.sections[0].props, [k]: v } },
      ],
    }));
    report("");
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
    !p.heading.trim() || !p.body.trim()
      ? "Add a title and a message before publishing."
      : shop && (!p.details.trim() || !/^\d{8,15}$/.test(p.contact))
        ? "Add a product and WhatsApp number with country code, digits only."
        : cv && p.contact && !/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(p.contact)
          ? "Check your contact email."
          : "";
  return (
    <div className="ix-editor">
      <aside>
        <button type="button" disabled={dirty || busy} onClick={exit}>
          ← My sites
        </button>
        <h1>{d.name}</h1>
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
              Fill in your details and check the preview. Examples in empty
              fields stay private.
            </p>
            {fields.map((label, i) => (
              <label key={label}>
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
            {d.slug === "birthday-surprise" && (
              <section className="ix-birthday-controls" aria-label="Birthday experience settings">
                <h2>Birthday experience</h2>
                <label>Colour theme
                  <select value={typeof birthdayMeta.theme === "string" ? birthdayMeta.theme : "romantic-rose"} onChange={(e) => editBirthday("theme", e.target.value)}>
                    <option value="romantic-rose">Romantic rose</option><option value="midnight-gold">Midnight gold</option><option value="lavender-dream">Lavender dream</option><option value="sunshine">Sunshine</option>
                  </select>
                </label>
                <label>Photo memories (one caption per line)
                  <textarea rows={4} maxLength={1200} placeholder="Our favourite day together\nThat unforgettable adventure\nA moment I will always treasure" value={typeof birthdayMeta.memories === "string" ? birthdayMeta.memories : ""} onChange={(e) => editBirthday("memories", e.target.value)} />
                </label>
                <label>Hidden notes (one message per line)
                  <textarea rows={4} maxLength={1200} placeholder="You make every day brighter\nNever stop being wonderful\nHere is to many more memories" value={typeof birthdayMeta.notes === "string" ? birthdayMeta.notes : ""} onChange={(e) => editBirthday("notes", e.target.value)} />
                </label>
                <p>Changes save with your birthday draft. Your uploaded cover photo uses Bring-My-Web media storage.</p>
              </section>
            )}
            <label>
              Cover photo (optional)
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
                    setImages({ [result.assetId]: result.publicUrl });
                    edit("heroImageAssetId", result.assetId);
                  } catch (e) {
                    report(e instanceof Error ? e.message : "Upload failed.");
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>
            {p.heroImageAssetId && (
              <button onClick={() => edit("heroImageAssetId", "")}>
                Remove photo
              </button>
            )}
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
      <div>
        <InstantPage design={d} doc={doc} assets={{ ...assets, ...images }} />
      </div>
    </div>
  );
}
