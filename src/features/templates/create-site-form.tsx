"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

const REQUEST_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  const nameHelpId = useId();
  const [name, setName] = useState(initialName?.trim() || templateName);
  const [requestKey, setRequestKey] = useState(newRequestKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestUncertain, setRequestUncertain] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const recoveryStorageKey = "bringmyweb:create-site:" + templateId;

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(recoveryStorageKey);
        if (saved) {
          const value: unknown = JSON.parse(saved);
          if (value && typeof value === "object" && !Array.isArray(value)) {
            const pending = value as { requestKey?: unknown; name?: unknown };
            if (typeof pending.requestKey === "string" && REQUEST_KEY_PATTERN.test(pending.requestKey) &&
                typeof pending.name === "string" && pending.name.trim().length >= 1 && pending.name.length <= 80) {
              setRequestKey(pending.requestKey);
              setName(pending.name);
              setRequestUncertain(true);
              setError("A previous attempt may already have created this website. Retry to check before starting another one.");
            } else {
              sessionStorage.removeItem(recoveryStorageKey);
            }
          } else {
            sessionStorage.removeItem(recoveryStorageKey);
          }
        }
      } catch {
        // Storage can be unavailable in private browsing. The in-memory request key
        // still makes retries safe while this form remains open.
      } finally {
        setRecoveryReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [recoveryStorageKey]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !recoveryReady || !name.trim()) return;
    setBusy(true);
    setError("");

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
    try {
      try {
        sessionStorage.setItem(recoveryStorageKey, JSON.stringify({ requestKey, name }));
      } catch {
        // The server-side idempotency key remains stable for retries in this tab.
      }

      const response = await fetch("/api/sites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId, name, requestKey }),
        signal: controller.signal,
      });
      const responseText = await response.text();
      let result: { siteId?: string; error?: string };
      try {
        result = JSON.parse(responseText) as { siteId?: string; error?: string };
      } catch {
        setRequestUncertain(true);
        setError("We couldn't confirm whether your website was created. Retry to check before starting another one.");
        return;
      }

      if (response.status === 401) {
        setRequestUncertain(true);
        const returnPath = nextPath + (nextPath.includes("?") ? "&" : "?") + "draftName=" + encodeURIComponent(name) + "&draftTemplate=" + encodeURIComponent(templateId);
        router.push("/login?next=" + encodeURIComponent(returnPath));
        return;
      }

      if (!response.ok) {
        if (response.status >= 500) {
          setRequestUncertain(true);
          setError(result.error ?? "The server could not confirm whether your website was created. Retry to check before starting another one.");
        } else {
          setRequestUncertain(false);
          try { sessionStorage.removeItem(recoveryStorageKey); } catch { /* ignore unavailable storage */ }
          setError(result.error ?? "The website draft could not be created. Review the details and try again.");
        }
        return;
      }

      if (typeof result.siteId !== "string" || !REQUEST_KEY_PATTERN.test(result.siteId)) {
        setRequestUncertain(true);
        setError("We couldn't confirm your new website. Retry to check whether it was created.");
        return;
      }

      setRequestUncertain(false);
      // Keep the key until the destination editor mounts. If navigation is
      // interrupted, retrying this form still resolves to the same draft.
      const destination = templateId === "tpl_gym_membership_manager_v1"
        ? "/dashboard/sites/" + encodeURIComponent(result.siteId) + "/edit?returnTo=" + encodeURIComponent("/dashboard/sites/" + result.siteId + "/gym")
        : "/dashboard/sites/" + encodeURIComponent(result.siteId) + "/edit?returnTo=" + encodeURIComponent(nextPath);
      router.push(destination);
    } catch {
      setRequestUncertain(true);
      setError("The connection ended before we could confirm your website. Retry to check the original attempt; it won't create a duplicate.");
    } finally {
      window.clearTimeout(timeoutId);
      setBusy(false);
    }
  }

  return (
    <form className="create-site-form" onSubmit={submit}>
      <label htmlFor={nameInputId}>Name your website</label>
      <input
        id={nameInputId}
        aria-describedby={nameHelpId}
        name="name"
        value={name}
        onChange={(event) => {
          if (requestUncertain) return;
          setName(event.target.value);
          setRequestKey(newRequestKey());
          setError("");
          try { sessionStorage.removeItem(recoveryStorageKey); } catch { /* ignore unavailable storage */ }
        }}
        disabled={busy || requestUncertain || !recoveryReady}
        maxLength={80}
        required
        autoComplete="off"
      />
      <p id={nameHelpId} className="create-site-help">This is the name shown in My Sites. Add your public business name during guided website setup. You can change this website name later.</p>
      {busy ? <p role="status">Your website name is temporarily locked while this request is being confirmed.</p> : null}
      {!name.trim() ? <p role="status">Enter a website name to enable creation.</p> : null}
      <button className="primary-button" type="submit" disabled={busy || !recoveryReady || !name.trim()}>
        {busy ? "Creating draft…" : requestUncertain ? "Retry creation check" : "Use this template"}
      </button>
      {requestUncertain ? <><p role="status">This attempt is protected against duplicate websites. Retrying checks for the original draft before creating anything new.</p><button className="secondary-button" type="button" disabled={busy} onClick={() => router.push("/dashboard")}>Go to My Sites to check</button></> : null}
      {error ? <p role="alert">{error}</p> : null}
      <p className="customer-catalogue-note">This creates a private, unpublished draft. It does not publish a website or connect a domain.</p>
    </form>
  );
}
