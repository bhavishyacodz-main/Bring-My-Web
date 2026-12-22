"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";

type StepState = "loading" | "enrolling" | "challenge" | "ready" | "error";

export function OwnerMfaGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<StepState>("loading");
  const [factorId, setFactorId] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const prepare = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const client = createClient();
      const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      if (assurance.currentLevel === "aal2") {
        setState("ready");
        return;
      }

      const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
      if (factorsError) throw factorsError;
      const verified = factors.totp.find((factor) => factor.status === "verified");
      let selectedFactorId = verified?.id ?? "";

      if (!selectedFactorId) {
        const pendingFactor = factors.totp.find((factor) => factor.status !== "verified");
        if (pendingFactor) {
          const { error: removePendingError } = await client.auth.mfa.unenroll({ factorId: pendingFactor.id });
          if (removePendingError) throw removePendingError;
        }
        const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "BringMyWeb Owner Console",
        });
        if (enrollError || !enrolled?.totp) throw enrollError ?? new Error("MFA enrollment could not be started.");
        selectedFactorId = enrolled.id;
        setQrCode(enrolled.totp.qr_code);
        setSecret(enrolled.totp.secret);
        setState("enrolling");
      } else {
        setQrCode("");
        setSecret("");
        setState("challenge");
      }

      const { data: challenge, error: challengeError } = await client.auth.mfa.challenge({ factorId: selectedFactorId });
      if (challengeError || !challenge?.id) throw challengeError ?? new Error("MFA challenge could not be started.");
      setFactorId(selectedFactorId);
      setChallengeId(challenge.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "MFA verification could not be prepared.");
      setState("error");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void prepare(); }, 0);
    return () => clearTimeout(timer);
  }, [prepare]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code) || !factorId || !challengeId) return;
    setBusy(true);
    setError("");
    try {
      const client = createClient();
      const { error: verifyError } = await client.auth.mfa.verify({
        factorId,
        challengeId,
        code,
      });
      if (verifyError) throw verifyError;
      setState("ready");
      setCode("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The verification code was not accepted.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "ready") return <>{children}</>;

  return (
    <section className="owner-console-section" aria-labelledby="owner-mfa-title">
      <div className="owner-console-section-heading">
        <div>
          <p className="sites-eyebrow">FINANCIAL SECURITY</p>
          <h2 id="owner-mfa-title">Verify owner access</h2>
          <p>Pricing, offers, complimentary access and refunds require two-factor verification.</p>
        </div>
      </div>
      {state === "loading" ? <p role="status">Checking your security session…</p> : null}
      {state === "enrolling" ? (
        <div className="owner-mfa-enrollment">
          <p>Scan this QR code with an authenticator app, then enter its current six-digit code.</p>
          {qrCode ? <Image src={qrCode} alt="Authenticator setup QR code" width={220} height={220} unoptimized /> : null}
          <p><strong>Manual setup key</strong></p>
          <code>{secret}</code>
        </div>
      ) : null}
      {state === "challenge" ? <p>Enter the current six-digit code from your enrolled authenticator app.</p> : null}
      {state === "error" ? <p role="alert">{error}</p> : null}
      {state !== "loading" && state !== "error" ? (
        <form onSubmit={verify} className="owner-mfa-form">
          <label htmlFor="owner-mfa-code">Authenticator code</label>
          <input id="owner-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
          <button type="submit" className="sites-primary-button" disabled={busy || code.length !== 6}>
            {busy ? "Verifying…" : "Verify and open owner controls"}
          </button>
        </form>
      ) : null}
      {state === "error" ? <button type="button" className="sites-secondary-button" onClick={() => void prepare()}>Try again</button> : null}
      {error && state !== "error" ? <p role="alert">{error}</p> : null}
    </section>
  );
}
