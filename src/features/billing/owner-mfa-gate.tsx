"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import Image from "next/image";
import { ownerQrSource } from "./owner-qr";
import { createClient } from "@/lib/supabase/client";

type StepState = "loading" | "enrolling" | "challenge" | "setup" | "error";

export function OwnerMfaGate() {
  const [state, setState] = useState<StepState>("loading");
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const prepare = useCallback(async (enroll = false) => {
    setState("loading");
    setError("");
    try {
      const client = createClient();
      const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      if (assurance.currentLevel === "aal2") {
        setError("Your session has changed. Reload this page to check access again.");
        setState("error");
        return;
      }

      const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
      if (factorsError) throw factorsError;
      const verified = factors.totp.find((factor) => factor.status === "verified");
      let selectedFactorId = verified?.id ?? "";

      if (!selectedFactorId) {
        if (!enroll) {
          setState("setup");
          return;
        }
        // The totp list only contains verified factors. Replace only our unfinished setup.
        for (const pending of factors.all.filter(f => f.factor_type === "totp" &&
          f.status === "unverified" && f.friendly_name === "BringMyWeb Owner Console")) {
          const { error } = await client.auth.mfa.unenroll({ factorId: pending.id });
          if (error) throw error;
        }
        const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "BringMyWeb Owner Console",
        });
        if (enrollError || !enrolled?.totp) throw enrollError ?? new Error("MFA enrollment could not be started.");
        selectedFactorId = enrolled.id;
        setQrCode(ownerQrSource(enrolled.totp.qr_code));
        setSecret(enrolled.totp.secret);
        setState("enrolling");
      } else {
        setQrCode("");
        setSecret("");
        setState("challenge");
      }

      setFactorId(selectedFactorId);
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
    if (!/^\d{6}$/.test(code) || !factorId || busy) return;
    setBusy(true);
    setError("");
    try {
      const client = createClient();
      const { error: verifyError } = await client.auth.mfa.challengeAndVerify({
        factorId,
        code,
      });
      if (verifyError) throw verifyError;
      setState("loading");
      setCode("");
      setSecret("");
      setQrCode("");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The verification code was not accepted.");
    } finally {
      setBusy(false);
    }
  }



  return (
    <section className="owner-console-section" aria-labelledby="owner-mfa-title">
      <div className="owner-console-section-heading">
        <div>
          <p className="sites-eyebrow">FINANCIAL SECURITY</p>
          <h2 id="owner-mfa-title">Verify owner access</h2>
          <p>Verify with your authenticator app to access payouts and other owner controls.</p>
        </div>
      </div>
      {state === "loading" ? <p role="status">Checking your security session…</p> : null}
      {state === "setup" && <button type="button" className="sites-primary-button" onClick={() => void prepare(true)}>Set up authenticator</button>}
      {state === "enrolling" ? (
        <div className="owner-mfa-enrollment">
          <p>{qrCode ? "Scan the QR code with a second device." : "Use the manual setup key."} On this phone, open your authenticator app, choose Enter a setup key and use the time-based option. Keep the key private.</p>
          {qrCode ? <Image src={qrCode} alt="Authenticator setup QR code" width={220} height={220} unoptimized /> : null}
          <p><strong>Manual setup key</strong></p>
          <code>{secret}</code>
        </div>
      ) : null}
      {state === "challenge" ? <p>Enter the current six-digit code from your enrolled authenticator app.</p> : null}
      {state === "error" ? <p role="alert">{error}</p> : null}
      {state === "challenge" || state === "enrolling" ? (
        <form onSubmit={verify} className="owner-mfa-form">
          <label htmlFor="owner-mfa-code">Authenticator code</label>
          <input id="owner-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
          <button type="submit" className="sites-primary-button" disabled={busy || code.length !== 6}>
            {busy ? "Verifying…" : "Verify and open owner controls"}
          </button>
        </form>
      ) : null}
      {state === "error" ? <button type="button" className="sites-secondary-button" onClick={() => window.location.reload()}>Reload and retry</button> : null}
      {error && state !== "error" ? <p role="alert">{error}</p> : null}
    </section>
  );
}
