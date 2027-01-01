"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isCustomPublicLinkSlug, normalizePublicLinkSlug } from "./public-link-slug";

export function SiteLinkEditor({ siteId, publicSlug, publicOrigin, setup = false, initiallyOpen = setup, disabled = false, onSaved, onPendingChange }: {
  siteId: string; publicSlug?: string; publicOrigin: string; setup?: boolean; initiallyOpen?: boolean; disabled?: boolean;
  onSaved?: (slug: string) => void; onPendingChange?: (pending: boolean) => void;
}) {
  const router = useRouter();
  const inputId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [value, setValue] = useState(() => isCustomPublicLinkSlug(publicSlug ?? "") ? publicSlug! : "");
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);
  const slug = normalizePublicLinkSlug(value);
  const currentSlug = savedSlug ?? publicSlug;
  const valid = isCustomPublicLinkSlug(slug) && slug !== currentSlug;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled || !valid) return;
    setBusy(true); onPendingChange?.(true); setFeedback(""); setFailed(false);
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
      setSavedSlug(slug); setOpen(false);
      setFeedback(setup ? "Website address reserved. It will be used when you publish." : "Website link updated. Previously shared links still work.");
      onSaved?.(slug); onPendingChange?.(false); if (!onSaved) router.refresh();
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error && error.name !== "AbortError" ? error.message :
        "Request timed out. Refresh My Sites to confirm the saved address.");
    } finally {
      window.clearTimeout(timeout); setBusy(false);
    }
  }

  return <div className={"workspace-site-link-editor" + (setup ? " workspace-site-link-editor--setup" : "")}>
    {setup && <><strong>Website address</strong><p className="workspace-address-current">{publicOrigin.replace(/\/$/, "")}/s/{currentSlug ?? siteId}</p></>}
    {!open ? <button className="sites-secondary-button" type="button" disabled={disabled} onClick={() => {
      setValue(isCustomPublicLinkSlug(currentSlug ?? "") ? currentSlug! : "");
      setFeedback(""); setOpen(true);
    }}>Edit website link</button> : <form onSubmit={save}>
      <label htmlFor={inputId}>{setup ? "Choose your public address (optional)" : "New website address"}</label>
      <div className="workspace-link-address"><span>{publicOrigin.replace(/\/$/, "")}/s/</span>
        <input id={inputId} value={value} onChange={event => {
          const next = event.target.value;
          setValue(next); setFeedback(""); onPendingChange?.(Boolean(next.trim()) && normalizePublicLinkSlug(next) !== currentSlug);
        }}
          maxLength={48} autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="my-website" disabled={busy || disabled} required aria-describedby={inputId + "-hint"} />
      </div>
      <small id={inputId + "-hint"}>{setup ? "Use 3–48 letters, numbers or hyphen-separated words. Reserve your preferred address before publishing, or keep the generated address. Draft websites remain private." : "Use 3–48 letters, numbers or hyphen-separated words. You can reserve up to five addresses for this website; previous links stay active while the site is published."}</small>
      <div className="workspace-site-link-editor-actions">
        <button type="button" className="sites-secondary-button" disabled={busy} onClick={() => { setOpen(false); setFeedback(""); onPendingChange?.(false); }}>{setup ? "Keep current address" : "Cancel"}</button>
        <button type="submit" className="sites-primary-button" disabled={busy || disabled || !valid}>{busy ? "Saving…" : setup ? "Reserve address" : "Save website link"}</button>
      </div>
    </form>}
    {feedback && <p role={failed ? "alert" : "status"}>{feedback}</p>}
  </div>;
}
