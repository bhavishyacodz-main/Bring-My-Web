"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function SiteRename({ siteId, siteName }: { siteId: string; siteName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(siteName);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    if (working) return;
    setOpen(false);
    setName(siteName);
    setError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    const nextName = name.trim().replace(/\s+/gu, " ");
    if (!nextName || Array.from(nextName).length > 80) {
      setError("Enter a website name between 1 and 80 characters.");
      return;
    }
    if (nextName === siteName) {
      close();
      return;
    }

    setWorking(true);
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/rename", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nextName }),
        cache: "no-store",
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null) as { name?: string; error?: string } | null;
      if (!response.ok || result?.name !== nextName) {
        throw new Error(result?.error ?? "The new website name could not be confirmed. Refresh My Sites before trying again.");
      }
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "AbortError"
        ? "The rename request timed out. Refresh My Sites to confirm whether it was saved."
        : cause instanceof Error ? cause.message : "The website could not be renamed.");
    } finally {
      window.clearTimeout(timeout);
      setWorking(false);
    }
  };

  return (
    <>
      <button className="workspace-site-menu-item" type="button" onClick={() => { setName(siteName); setError(""); setOpen(true); }}>
        Rename website
      </button>
      {open ? (
        <div className="workspace-site-dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
          <section className="workspace-site-dialog" role="dialog" aria-modal="true" aria-labelledby={"site-rename-title-" + siteId}>
            <h3 id={"site-rename-title-" + siteId}>Rename website</h3>
            <p>This changes the name shown in your dashboard. Your website address and published link will stay the same.</p>
            <form onSubmit={submit}>
              <label htmlFor={"site-rename-input-" + siteId}>Website name</label>
              <input
                id={"site-rename-input-" + siteId}
                value={name}
                onChange={event => setName(event.target.value.slice(0, 80))}
                maxLength={80}
                autoComplete="off"
                autoFocus
                disabled={working}
                required
              />
              <span className="workspace-site-dialog-counter">{Array.from(name).length}/80</span>
              {error ? <p className="workspace-site-dialog-error" role="alert">{error}</p> : null}
              <div className="workspace-site-dialog-actions">
                <button className="sites-secondary-button" type="button" onClick={close} disabled={working}>Cancel</button>
                <button className="sites-primary-button" type="submit" disabled={working || !name.trim() || name.trim() === siteName}>
                  {working ? "Saving…" : "Save name"}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
