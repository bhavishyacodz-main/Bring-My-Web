"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

export default function CreateSiteForm({ templateId, templateName, nextPath = "/dashboard", initialName }: {
  templateId: string;
  templateName: string;
  nextPath?: string;
  initialName?: string;
}) {
  const router = useRouter();
  const nameInputId = useId();
  const [name, setName] = useState(initialName?.trim() || templateName);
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
        body: JSON.stringify({ templateId, name }),
      });
      const result = await response.json() as { siteId?: string; error?: string };
      if (response.status === 401) {
        const returnPath = nextPath + (nextPath.includes("?") ? "&" : "?") + "draftName=" + encodeURIComponent(name) + "&draftTemplate=" + encodeURIComponent(templateId);\n        router.push("/login?next=" + encodeURIComponent(returnPath));
        return;
      }
      if (!response.ok || !result.siteId) {
        setError(result.error ?? "The website draft could not be created. Please try again.");
        return;
      }
      router.push("/dashboard/sites/" + encodeURIComponent(result.siteId) + "/edit");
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
        onChange={(event) => setName(event.target.value)}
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
