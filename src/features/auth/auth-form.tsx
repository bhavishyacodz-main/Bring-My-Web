"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { TurnstileCaptcha } from "./turnstile-captcha";
import {
  signInAction,
  signInWithGoogleAction,
  type AuthFormState,
} from "./actions";

const initialState: AuthFormState = {};
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

export function AuthForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);
  const [captchaToken, setCaptchaToken] = useState("");
  const [previousPending, setPreviousPending] = useState(pending);
  if (previousPending !== pending) {
    setPreviousPending(pending);
    if (!pending) setCaptchaToken("");
  }
  const [googleState, googleAction, googlePending] = useActionState(
    signInWithGoogleAction,
    initialState,
  );
  const authenticationPending = pending || googlePending;

  return (
    <section className="auth-panel" aria-labelledby="auth-title">
      <p className="eyebrow">BringMyWeb account</p>
      <h1 id="auth-title">Sign in to your account</h1>
      <p className="auth-intro">Sign in to build and manage your websites.</p>

      <form action={googleAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        {googleState.error ? (
          <p className="form-message form-error" role="alert">
            {googleState.error} If the sign-in window did not open, allow pop-ups or try again in your browser.
          </p>
        ) : null}
        <button className="primary-button" disabled={authenticationPending} type="submit">
          {googlePending ? "Connecting to Google…" : "Continue with Google"}
        </button>
      </form>

      <p className="auth-switch">
        New to BringMyWeb? Continue with Google to create your account. Existing customers can use their email and BringMyWeb password below.
      </p>
      <div className="auth-divider" role="separator" aria-label="or sign in with email">
        <span>or sign in with email</span>
      </div>

      <form action={formAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        <label htmlFor="email">Email address</label>
        <input
          autoComplete="email"
          id="email"
          maxLength={254}
          name="email"
          required
          type="email"
          disabled={authenticationPending}
        />

        <label htmlFor="password">BringMyWeb password</label>
        <input
          autoComplete="current-password"
          id="password"
          maxLength={128}
          name="password"
          required
          type="password"
          disabled={authenticationPending}
        />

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

        {state.error ? (
          <p className="form-message form-error" role="alert">{state.error}</p>
        ) : null}

        <button className="primary-button" disabled={authenticationPending} type="submit">
          {pending ? "Signing in…" : "Sign in with email"}
        </button>
      </form>

      <p className="auth-switch">
        <Link href="/forgot-password">Forgot your BringMyWeb password?</Link>
      </p>
      <p className="auth-switch">
        By continuing, you agree to our Terms of Service and Privacy Policy.
      </p>
    </section>
  );
}
