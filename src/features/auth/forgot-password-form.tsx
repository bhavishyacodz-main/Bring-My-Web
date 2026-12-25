"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { TurnstileCaptcha } from "./turnstile-captcha";
import { requestPasswordResetAction, type AuthFormState } from "./actions";
import "./auth-ui.css";

const initialState: AuthFormState = {};
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

export function ForgotPasswordForm({ defaultEmail = "", nextPath = "/dashboard" }: { defaultEmail?: string; nextPath?: string }) {
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const [state, formAction, pending] = useActionState(async (previous: AuthFormState, formData: FormData) => {
    const result = await requestPasswordResetAction(previous, formData);
    setCaptchaToken("");
    setCaptchaVersion((version) => version + 1);
    return result;
  }, initialState);

  if (state.success) {
    return <section className="auth-panel" aria-labelledby="reset-title"><p className="eyebrow">BringMyWeb account</p><h1 id="reset-title">Check your email</h1><p className="auth-intro" role="status">{state.success}</p><p className="field-hint">Check your inbox and spam folder. For security, we don&apos;t reveal whether an account exists for an address.</p><Link className="primary-button auth-link-button" href={"/login" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Back to sign in</Link></section>;
  }
  return (
    <section className="auth-panel" aria-labelledby="reset-title">
      <p className="eyebrow">BringMyWeb account</p><h1 id="reset-title">Reset your password</h1>
      <p className="auth-intro">Enter your BringMyWeb email. This resets your BringMyWeb password, not your Google account password.</p>
      <form action={formAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        <label htmlFor="email">Email address</label>
        <input autoComplete="email" defaultValue={defaultEmail} disabled={pending} id="email" maxLength={254} name="email" required type="email" />
        {turnstileSiteKey ? <><p className="field-hint">Complete the security check to request a reset link.</p><TurnstileCaptcha key={captchaVersion} siteKey={turnstileSiteKey} onVerify={setCaptchaToken} /><input type="hidden" name="captchaToken" value={captchaToken} /></> : null}
        {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
        <button className="primary-button" disabled={pending || Boolean(turnstileSiteKey && !captchaToken)} type="submit">{pending ? "Sending reset link…" : "Send reset link"}</button>
      </form>
      <p className="auth-switch"><Link href={"/login" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Back to sign in</Link></p>
    </section>
  );
}
