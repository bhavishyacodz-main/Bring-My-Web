"use client";

import Link from "next/link";
import { ChevronDown, LoaderCircle } from "lucide-react";
import { useActionState, useState } from "react";
import { TurnstileCaptcha } from "./turnstile-captcha";
import { signInAction, signInWithGoogleAction, type AuthFormState } from "./actions";
import "./auth-ui.css";

const initialState: AuthFormState = {};
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

export function AuthForm({
  nextPath = "/dashboard",
  allowAccountSwitch = false,
  passwordUpdated = false,
}: {
  nextPath?: string;
  allowAccountSwitch?: boolean;
  passwordUpdated?: boolean;
}) {
  const [emailOpen, setEmailOpen] = useState(passwordUpdated);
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
  const forgotHref =
    "/forgot-password?email=" +
    encodeURIComponent(email) +
    (nextPath !== "/dashboard" ? "&next=" + encodeURIComponent(nextPath) : "");

  return (
    <section className="auth-panel" aria-labelledby="auth-title">
      <div className="login-logo" aria-hidden="true">
        <span className="ribbon-mark" />
      </div>
      <h1 id="auth-title">{allowAccountSwitch ? "Switch account" : "Welcome to BringMyWeb"}</h1>
      <p className="auth-intro">
        {allowAccountSwitch ? "Choose another account to continue." : "Sign in or create an account with Google."}
      </p>
      <form action={googleAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        {googleState.error ? (
          <p className="form-message form-error" role="alert">
            {googleState.error}
          </p>
        ) : null}
        <button className="google-signin" disabled={authenticationPending} type="submit" aria-busy={googlePending}>
          {googlePending ? <LoaderCircle className="login-spinner" aria-hidden="true" /> : <GoogleIcon />}
          {googlePending
            ? "Connecting to Google…"
            : allowAccountSwitch
              ? "Continue with another Google account"
              : "Continue with Google"}
        </button>
      </form>
      <details
        className="login-email"
        open={emailOpen}
        onToggle={(event) => {
          setEmailOpen(event.currentTarget.open);
          if (!event.currentTarget.open) {
            setShowPassword(false);
            setCaptchaToken("");
          }
        }}
      >
        <summary>
          Sign in with email and password <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <form action={formAction} className="auth-form">
          <input type="hidden" name="next" value={nextPath} />
          <label htmlFor="email">Email address</label>
          <input
            autoComplete="email"
            disabled={authenticationPending}
            id="email"
            maxLength={254}
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
          <div className="auth-field-heading">
            <label htmlFor="password">BringMyWeb password</label>
            <Link href={forgotHref}>Forgot password?</Link>
          </div>
          <div className="auth-password-field">
            <input
              autoComplete="current-password"
              disabled={authenticationPending}
              id="password"
              maxLength={128}
              name="password"
              required
              type={showPassword ? "text" : "password"}
            />
            <button
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-controls="password"
              aria-pressed={showPassword}
              className="auth-visibility-toggle"
              disabled={authenticationPending}
              onClick={() => setShowPassword((value) => !value)}
              title={showPassword ? "Hide password" : "Show password"}
              type="button"
            >
              {showPassword ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
                  <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 9 4.8 10 7-.4.9-1.4 2.4-3 3.8M6.2 6.2C3.9 7.6 2.5 10 2 12c1 2.2 4.8 7 10 7 1.2 0 2.3-.2 3.3-.6" />
                </svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
              <span>{showPassword ? "Hide" : "Show"}</span>
            </button>
          </div>
          {emailOpen && turnstileSiteKey ? (
            <>
              <p className="field-hint">Complete the security check to protect your account.</p>
              <TurnstileCaptcha key={captchaVersion} siteKey={turnstileSiteKey} onVerify={setCaptchaToken} />
              <input type="hidden" name="captchaToken" value={captchaToken} />
            </>
          ) : null}
          {state.error ? (
            <p className="form-message form-error" role="alert">
              {state.error}
            </p>
          ) : null}
          <button
            className="primary-button"
            disabled={authenticationPending || Boolean(turnstileSiteKey && !captchaToken)}
            type="submit"
          >
            {pending ? "Signing in…" : "Sign in with email"}
          </button>
        </form>
      </details>
      {allowAccountSwitch ? (
        <p className="auth-switch">
          <Link href="/dashboard">Cancel account switch</Link>
        </p>
      ) : null}
    </section>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"
      />
      <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.15a11 11 0 0 0 0 9.9Z" />
      <path
        fill="#EA4335"
        d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.14-3.14A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.85 6.05l3.69 2.84A6.56 6.56 0 0 1 12 5.36Z"
      />
    </svg>
  );
}
