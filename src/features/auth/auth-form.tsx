"use client";

import Link from "next/link";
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
    <section className="auth-panel" aria-labelledby="auth-title">
      <p className="eyebrow">BringMyWeb</p>
      <h1 id="auth-title">{allowAccountSwitch ? "Switch account" : "Sign in to your account"}</h1>
      <p className="auth-intro">Create and manage your business website.</p>
      <form action={googleAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        {googleState.error ? <p className="form-message form-error" role="alert">{googleState.error}</p> : null}
        <button className="primary-button" disabled={authenticationPending} type="submit">{googlePending ? "Connecting to Google…" : allowAccountSwitch ? "Continue with another Google account" : "Continue with Google to create your account"}</button>
      </form>
      {!allowAccountSwitch ? <p className="auth-switch auth-google-note">New accounts are created with Google. Existing customers can sign in below with their BringMyWeb password.</p> : null}
      <div className="auth-divider" role="separator" aria-label="or sign in with email"><span>or sign in with email</span></div>
      <form action={formAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        <label htmlFor="email">Email address</label>
        <input autoComplete="email" disabled={authenticationPending} id="email" maxLength={254} name="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        <div className="auth-field-heading"><label htmlFor="password">BringMyWeb password</label><Link href={forgotHref}>Forgot password?</Link></div>
        <div className="auth-password-field">
          <input autoComplete="current-password" disabled={authenticationPending} id="password" maxLength={128} name="password" required type={showPassword ? "text" : "password"} />
          <button aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="auth-visibility-toggle" disabled={authenticationPending} onClick={() => setShowPassword((value) => !value)} type="button">{showPassword ? "Hide" : "Show"}</button>
        </div>
        {turnstileSiteKey ? <><p className="field-hint">Complete the security check to protect your account.</p><TurnstileCaptcha key={captchaVersion} siteKey={turnstileSiteKey} onVerify={setCaptchaToken} /><input type="hidden" name="captchaToken" value={captchaToken} /></> : null}
        {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
        <button className="primary-button" disabled={authenticationPending || Boolean(turnstileSiteKey && !captchaToken)} type="submit">{pending ? "Signing in…" : "Sign in with email"}</button>
      </form>
      {allowAccountSwitch ? <p className="auth-switch"><Link href="/dashboard">Cancel account switch</Link></p> : null}
    </section>
  );
}
