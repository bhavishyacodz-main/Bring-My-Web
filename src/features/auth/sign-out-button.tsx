"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/signout", { method: "POST", cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error ?? "We couldn't sign you out. Please try again.");
      }
      router.push("/login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't sign you out. Please try again.");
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
