"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

function newRequestKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
}

export default function CreateSiteForm({ templateId, templateName, nextPath = "/dashboard", initialName }: {
  templateId: string;
  templateName: string;
  nextPath?: string;
  initialName?: string;
}) {
  const router = useRouter();
  const nameInputId = useId();
  const [name, setName] = useState(initialName?.trim() || templateName);
  const [requestKey, setRequestKey] = useState(newRequestKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId, name, requestKey }),
      });
      const result = await response.json() as { siteId?: string; error?: string };
      if (response.status === 401) {
        const returnPath = nextPath + (nextPath.includes("?") ? "&" : "?") + "draftName=" + encodeURIComponent(name) + "&draftTemplate=" + encodeURIComponent(templateId);
        router.push("/login?next=" + encodeURIComponent(returnPath));
        return;
      }
      if (!response.ok || !result.siteId) {
        setError(result.error ?? "The website draft could not be created. Please try again.");
        return;
      }
      router.push("/dashboard/sites/" + encodeURIComponent(result.siteId) + "/edit?returnTo=" + encodeURIComponent(nextPath));
    } catch {
      setError("The website draft could not be created. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="create-site-form" onSubmit={submit}>
      <label htmlFor={nameInputId}>Name your website</label>
      <input
        id={nameInputId}
        name="name"
        value={name}
        onChange={(event) => { setName(event.target.value); setRequestKey(newRequestKey()); }}
        disabled={busy}
        maxLength={80}
        required
        autoComplete="off"
      />
      <button className="primary-button" type="submit" disabled={busy || !name.trim()}>
        {busy ? "Creating draft…" : "Use this template"}
      </button>
      {error ? <p role="alert">{error}</p> : null}
      <p className="customer-catalogue-note">This creates a private, unpublished draft. It does not publish a website or connect a domain.</p>
    </form>
  );
}
