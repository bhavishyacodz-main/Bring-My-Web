"use client";

import { useEffect, useId, useRef, useState } from "react";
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

function customerError(code: string | undefined): string {
  switch (code) {
    case "DRAFT_LIMIT_REACHED": return "You've reached the limit of unpublished websites. Publish or remove an existing draft before creating another.";
    case "TEMPLATE_UNAVAILABLE": return "This template is temporarily unavailable. Try again later.";
    case "INVALID_CREATE_REQUEST": return "Check the website name and try again.";
    case "ORIGIN_NOT_ALLOWED": return "This request couldn't be verified. Refresh the page and try again.";
    case "AUTH_UNAVAILABLE": return "Sign-in is temporarily unavailable. Please try again shortly.";
    case "REQUEST_TOO_LARGE": return "Shorten the website name and try again.";
    case "JSON_REQUIRED": return "Refresh this page and try again.";
    default: return "We couldn't complete that step. Your original attempt is protected; check its status before trying again.";
  }
}

export default function CreateSiteForm({
  templateId,
  accountScope,
  nextPath = "/dashboard",
  initialName,
}: {
  templateId: string;
  templateName: string;
  accountScope: string;
  nextPath?: string;
  initialName?: string;
}) {
  const router = useRouter();
  const nameInputId = useId();
  const nameHelpId = useId();
  const errorId = useId();
  const [name, setName] = useState(initialName?.trim() || "");
  const [pendingRequestKey, setPendingRequestKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState("");
  const [requestUncertain, setRequestUncertain] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [supportReference, setSupportReference] = useState("");
  const [copiedReference, setCopiedReference] = useState(false);
  const recoveryStorageKey = "bringmyweb:create-site:" + accountScope + ":" + templateId;

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(recoveryStorageKey);
        if (saved) {
          const value: unknown = JSON.parse(saved);
          if (value && typeof value === "object" && !Array.isArray(value)) {
            const pending = value as { accountScope?: unknown; templateId?: unknown; requestKey?: unknown; name?: unknown };
            if (pending.accountScope === accountScope && pending.templateId === templateId &&
                typeof pending.requestKey === "string" && REQUEST_KEY_PATTERN.test(pending.requestKey) &&
                typeof pending.name === "string" && pending.name.trim().length >= 1 && pending.name.length <= 80) {
              setPendingRequestKey(pending.requestKey);
              setName(pending.name);
              setRequestUncertain(true);
              setError("A previous attempt may already have created this website. Check it before starting another one.");
            } else {
              sessionStorage.removeItem(recoveryStorageKey);
            }
          } else {
            sessionStorage.removeItem(recoveryStorageKey);
          }
        }
      } catch {
        // The in-memory request key still protects retries while this form remains open.
      } finally {
        setRecoveryReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [accountScope, recoveryStorageKey, templateId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || busy || navigating || !recoveryReady) return;
    const rawName = new FormData(event.currentTarget).get("name");
    const name = typeof rawName === "string" ? rawName.trim() : "";
    const normalizedName = name;
    if (!name || name.length > 80) {
      setError("Enter a website name between 1 and 80 characters.");
      document.getElementById(nameInputId)?.focus();
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    setError("");
    const requestKey = pendingRequestKey ?? newRequestKey();
    setPendingRequestKey(requestKey);
    const key = requestKey;
    let keepBusyForNavigation = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
    try {
      try {
        sessionStorage.setItem(recoveryStorageKey, JSON.stringify({
          accountScope, templateId, requestKey: key, name: normalizedName,
        }));
      } catch {
        // Server-side idempotency still protects a retry in this mounted form.
      }

      const response = await fetch("/api/sites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId, name, requestKey }),
        signal: controller.signal,
      });

      if (response.status === 401) {
        const params = new URLSearchParams();
        params.set("draftName", normalizedName);
        params.set("draftTemplate", templateId);
        const returnUrl = new URL(nextPath, window.location.origin);
        params.forEach((value, name) => returnUrl.searchParams.set(name, value));
        keepBusyForNavigation = true;
        setNavigating(true);
        router.replace("/login?next=" + encodeURIComponent(returnUrl.pathname + returnUrl.search));
        return;
      }

      const responseText = await response.text();
      let result: { siteId?: string; error?: string; code?: string; supportReference?: string; existing?: boolean };
      try {
        result = JSON.parse(responseText) as { siteId?: string; error?: string; code?: string; supportReference?: string; existing?: boolean };
        if (typeof result.supportReference === "string") setSupportReference(result.supportReference);
      } catch {
        setRequestUncertain(true);
        setError("We couldn't confirm whether your website was created. Check My Sites before retrying.");
        return;
      }

      if (!response.ok) {
        const definitiveNoWrite = [400, 403, 404, 409, 413, 415].includes(response.status);
        if (definitiveNoWrite) {
          setRequestUncertain(false);
          setPendingRequestKey(null);
          try { sessionStorage.removeItem(recoveryStorageKey); } catch { /* storage may be unavailable */ }
          setError(result.code === "DRAFT_LIMIT_REACHED" && result.error ? result.error : customerError(result.code));
        } else {
          setRequestUncertain(true);
          setError(customerError(result.code));
        }
        return;
      }

      if (typeof result.siteId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.siteId)) {
        setRequestUncertain(true);
        setError("We couldn't confirm your new website. Check My Sites before retrying.");
        return;
      }

      setRequestUncertain(false);
      try { sessionStorage.removeItem(recoveryStorageKey); } catch { /* storage may be unavailable */ }
      const destination = "/dashboard/sites/" + encodeURIComponent(result.siteId) +
        "/edit?returnTo=" + encodeURIComponent(nextPath);
      keepBusyForNavigation = true;
      setNavigating(true);
      router.push(destination);
    } catch {
      setRequestUncertain(true);
      setError("The connection ended before we could confirm your website. Check My Sites or retry the original attempt; it won't create a duplicate.");
    } finally {
      window.clearTimeout(timeoutId);
      if (!keepBusyForNavigation) {
        submittingRef.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <form className="create-site-form" onSubmit={submit} aria-busy={busy || navigating}>
      <label htmlFor={nameInputId}>Website name</label>
      <input
        id={nameInputId}
        aria-describedby={error ? nameHelpId + " " + errorId : nameHelpId}
        aria-invalid={Boolean(error && !name.trim())}
        name="name"
        value={name}
        onChange={(event) => {
          if (requestUncertain || busy || navigating) return;
          setName(event.target.value);
          setError("");
        }}
        disabled={busy || navigating || requestUncertain || !recoveryReady}
        maxLength={80}
        required
        autoComplete="organization"
        placeholder="e.g. Sunrise Academy"
      />
      <p id={nameHelpId} className="create-site-help">This is your private website name. You can rename it later; it does not change your public website link.</p>
      {error ? <p id={errorId} role="alert">{error}</p> : null}
      {!recoveryReady ? <p role="status">Preparing your template…</p> : null}
      {busy || navigating ? <p role="status">{navigating ? "Opening your website…" : "Creating your website…"}</p> : null}
      <button className="primary-button" type="submit" disabled={busy || navigating || !recoveryReady || !name.trim()}>
        {busy || navigating ? "Creating your website…" : requestUncertain ? "Check website creation" : "Create draft"}
      </button>
      {requestUncertain ? (
        <div className="create-site-recovery-actions">
          <p role="status">{"Retrying won't create another website."}</p>
          <button className="secondary-button" type="button" disabled={busy || navigating} onClick={() => router.push("/dashboard")}>Check My Sites</button>
        </div>
      ) : null}
      {supportReference ? <div className="create-site-support-reference"><p>If you contact support, share this reference: <strong>{supportReference}</strong></p><button className="secondary-button" type="button" onClick={async () => { try { await navigator.clipboard.writeText(supportReference); setCopiedReference(true); } catch { setCopiedReference(false); } }}>{copiedReference ? "Copied" : "Copy support reference"}</button></div> : null}
      <p className="customer-catalogue-note">Your draft stays private until you publish. Naming it does not set or change its public link.</p>
    </form>
  );
}
