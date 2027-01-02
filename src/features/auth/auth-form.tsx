"use client";

import Link from "next/link";
import { ChevronDown, Mail } from "lucide-react";
import { useActionState, useState } from "react";
import { TurnstileCaptcha } from "./turnstile-captcha";
import { signInAction, signInWithGoogleAction, type AuthFormState } from "./actions";
import "./auth-ui.css";

const initialState: AuthFormState = {};
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

export function AuthForm({ nextPath = "/dashboard", allowAccountSwitch = false }: { nextPath?: string; allowAccountSwitch?: boolean }) {
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const [state, formAction, pending] = useActionState(async (previous: AuthFormState, formData: FormData) => {
    const result = await signInAction(previous, formData);
    setCaptchaToken("");
    setCaptchaVersion((version) => version + 1);
    return result;
  }, initialState);
  const [googleState, googleAction, googlePending] = useActionState(signInWithGoogleAction, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const authenticationPending = pending || googlePending;
  const forgotHref = "/forgot-password?email=" + encodeURIComponent(email) + (nextPath !== "/dashboard" ? "&next=" + encodeURIComponent(nextPath) : "");

  return (
    <section className="auth-panel" aria-labelledby="auth-title" aria-busy={authenticationPending}>

      <h1 id="auth-title">{allowAccountSwitch ? "Switch account" : "Sign in to BringMyWeb"}</h1>
      <p className="auth-intro">{allowAccountSwitch ? "Choose the account you want to use." :
        nextPath.startsWith("/templates") ? "Continue to your templates. Customize and preview for free before you publish." :
        nextPath.startsWith("/dashboard/billing") ? "Continue to your plans and payments." :
        "Create a private draft or continue editing a saved website."}</p>
      <form action={googleAction} className="auth-form">
        {allowAccountSwitch && <input type="hidden" name="switch" value="1" />}
        <input type="hidden" name="next" value={nextPath} />
        {googleState.error ? <p className="form-message form-error" role="alert">{googleState.error}</p> : null}
        <button className="login-google-button bmw-ui-button bmw-ui-button--secondary" disabled={authenticationPending} type="submit"><span className="login-google-mark" aria-hidden="true">G</span>{googlePending ? "Connecting to Google…" : allowAccountSwitch ? "Continue with another Google account" : "Continue with Google"}</button>
      </form>
      {!allowAccountSwitch ? <p className="auth-switch auth-google-note">New here? Continuing with Google creates your account.</p> : null}
      <details className="login-email-details">
        <summary><Mail size={17} aria-hidden="true"/> Sign in with an existing email & password <ChevronDown size={17} aria-hidden="true"/></summary>
        <p className="auth-switch">For customers who already have a BringMyWeb password.</p>
      <form action={formAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        <label htmlFor="email">Email address</label>
        <input autoComplete="email" disabled={authenticationPending} id="email" className="bmw-ui-input" maxLength={254} name="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        <div className="auth-field-heading"><label htmlFor="password">BringMyWeb password</label><Link href={forgotHref}>Forgot password?</Link></div>
        <div className="auth-password-field">
          <input autoComplete="current-password" disabled={authenticationPending} id="password" className="bmw-ui-input" maxLength={128} name="password" required type={showPassword ? "text" : "password"} />
          <button aria-label={showPassword ? "Hide password" : "Show password"} aria-controls="password" aria-pressed={showPassword} className="auth-visibility-toggle" disabled={authenticationPending} onClick={() => setShowPassword((value) => !value)} title={showPassword ? "Hide password" : "Show password"} type="button">
            {showPassword ? <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 9 4.8 10 7-.4.9-1.4 2.4-3 3.8M6.2 6.2C3.9 7.6 2.5 10 2 12c1 2.2 4.8 7 10 7 1.2 0 2.3-.2 3.3-.6" /></svg> : <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>}
            <span>{showPassword ? "Hide" : "Show"}</span>
          </button>
        </div>
        {turnstileSiteKey ? <><p className="field-hint">Complete the security check to protect your account.</p><TurnstileCaptcha key={captchaVersion} siteKey={turnstileSiteKey} onVerify={setCaptchaToken} /><input type="hidden" name="captchaToken" value={captchaToken} /></> : null}
        {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
        <button className="primary-button bmw-ui-button bmw-ui-button--primary" disabled={authenticationPending || Boolean(turnstileSiteKey && !captchaToken)} type="submit">{pending ? "Signing in…" : "Sign in with email"}</button>
      </form>
      </details>
      {allowAccountSwitch ? <p className="auth-switch"><Link href="/dashboard">Cancel account switch</Link></p> : null}
    </section>
  );
}
