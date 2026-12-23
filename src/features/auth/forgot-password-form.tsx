"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { TurnstileCaptcha } from "./turnstile-captcha";
import { requestPasswordResetAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = {};
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(requestPasswordResetAction, initialState);
  const [captchaToken, setCaptchaToken] = useState("");
  const [previousPending, setPreviousPending] = useState(pending);
  if (previousPending !== pending) {
    setPreviousPending(pending);
    if (!pending) setCaptchaToken("");
  }

  return (
    <section className="auth-panel" aria-labelledby="reset-title">
      <p className="eyebrow">BringMyWeb account</p>
      <h1 id="reset-title">Reset your password</h1>
      <p className="auth-intro">Enter the email address for your account. If an account exists, we&apos;ll send a secure reset link.</p>

      <form action={formAction} className="auth-form">
        <label htmlFor="email">Email address</label>
        <input autoComplete="email" id="email" maxLength={254} name="email" required type="email" />
        {turnstileSiteKey ? (
          <>
            <TurnstileCaptcha
              key={pending ? "captcha-pending" : "captcha-ready"}
              siteKey={turnstileSiteKey}
              onVerify={setCaptchaToken}
            />
            <input type="hidden" name="captchaToken" value={captchaToken} />
          </>
        ) : null}
        {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
        {state.success ? <p className="form-message form-success" role="status">{state.success}</p> : null}
        <button className="primary-button" disabled={pending} type="submit">
          {pending ? "Sending…" : "Send reset link"}
        </button>
      </form>

      <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
    </section>
  );
}
