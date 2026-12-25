"use client";

import { useRef, useState } from "react";

export function SignOutButton() {
  const requestInProgress = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/signout", { method: "POST", cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error ?? "We couldn't sign you out. Please try again.");
      }
      window.location.replace("/login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't sign you out. Please try again.");
      requestInProgress.current = false;
      setBusy(false);
    }
  }

  return (
    <span className="workspace-sign-out-wrap">
      <button className="workspace-sign-out" type="button" disabled={busy} onClick={() => void signOut()}>
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error ? <span role="alert" className="workspace-sign-out-error">{error}</span> : null}
    </span>
  );
}
