"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isCustomPublicLinkSlug, normalizePublicLinkSlug } from "./public-link-slug";

export function SiteLinkEditor({ siteId, publicSlug, publicOrigin }: {
  siteId: string; publicSlug?: string; publicOrigin: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);
  const slug = normalizePublicLinkSlug(value);
  const valid = isCustomPublicLinkSlug(slug) && slug !== publicSlug;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true); setFeedback(""); setFailed(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/public-link", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }), signal: controller.signal, cache: "no-store",
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.publicSlug !== slug || result?.siteId !== siteId) {
        throw new Error(result?.error || "The address change could not be confirmed. Refresh My Sites before retrying.");
      }
      setOpen(false); setFeedback("Website link updated. Previously shared links still work.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error && error.name !== "AbortError" ? error.message :
        "Request timed out. Refresh My Sites to confirm the saved address.");
    } finally {
      window.clearTimeout(timeout); setBusy(false);
    }
  }

  return <div className="workspace-site-link-editor">
    {!open ? <button className="sites-secondary-button" type="button" onClick={() => {
      setValue(isCustomPublicLinkSlug(publicSlug ?? "") ? publicSlug! : "");
      setFeedback(""); setOpen(true);
    }}>Edit website link</button> : <form onSubmit={save}>
      <label htmlFor={inputId}>New website address</label>
      <div className="workspace-link-address"><span>{publicOrigin.replace(/\/$/, "")}/s/</span>
        <input id={inputId} value={value} onChange={event => setValue(event.target.value)}
          maxLength={48} autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="my-website" disabled={busy} required aria-describedby={inputId + "-hint"} />
      </div>
      <small id={inputId + "-hint"}>Use 3–48 letters, numbers or hyphen-separated words. You can reserve up to five addresses for this website; previous links stay active while the site is published.</small>
      <div className="workspace-site-link-editor-actions">
        <button type="button" className="sites-secondary-button" disabled={busy} onClick={() => { setOpen(false); setFeedback(""); }}>Cancel</button>
        <button type="submit" className="sites-primary-button" disabled={busy || !valid}>{busy ? "Saving…" : "Save website link"}</button>
      </div>
    </form>}
    {feedback && <p role={failed ? "alert" : "status"}>{feedback}</p>}
  </div>;
}
