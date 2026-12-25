"use client";

import Link from "next/link";
import { useState, useActionState } from "react";
import { createClient } from "@/lib/supabase/client";
import { detectInAppBrowser } from "./in-app-browser";
import { signInAction, signUpAction, type AuthFormState } from "./actions";

type AuthFormProps = {
  mode: "login" | "signup";
  nextPath?: string;
};

const initialState: AuthFormState = {};

export function AuthForm({ mode, nextPath = "/dashboard" }: AuthFormProps) {
  const isSignup = mode === "signup";
  const action = isSignup ? signUpAction : signInAction;
  const [state, formAction, pending] = useActionState(action, initialState);
  const [googleError, setGoogleError] = useState("");
  const [googlePending, setGooglePending] = useState(false);

  async function beginGoogleSignIn() {
    setGoogleError("");
    setGooglePending(true);

    try {
      const supabase = createClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", nextPath);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callbackUrl.toString() },
      });

      if (error) {
        setGoogleError("Google sign-in is unavailable right now. Please try again or use your email and password.");
        setGooglePending(false);
      }
    } catch {
      setGoogleError("Google sign-in is unavailable right now. Please try again or use your email and password.");
      setGooglePending(false);
    }
  }

  function handleGoogleSignIn() {
    if (detectInAppBrowser(window.navigator.userAgent)) {
      window.dispatchEvent(
        new CustomEvent("bringmyweb:request-browser-prompt", {
          detail: { onContinue: () => void beginGoogleSignIn() },
        }),
      );
      return;
    }

    void beginGoogleSignIn();
  }

  return (
    <section className="auth-panel" aria-labelledby="auth-title">
      <p className="eyebrow">BringMyWeb account</p>
      <h1 id="auth-title">{isSignup ? "Create your account" : "Welcome back"}</h1>
      <p className="auth-intro">
        {isSignup
          ? "Start with an account. You can create your first website after signing in."
          : "Sign in to continue to your workspace."}
      </p>

      <button
        className="secondary-button"
        disabled={googlePending || pending}
        onClick={handleGoogleSignIn}
        type="button"
      >
        {googlePending ? "Connecting to Google…" : "Continue with Google"}
      </button>
      {googleError ? <p className="form-message form-error" role="alert">{googleError}</p> : null}
      <p className="field-hint">For the smoothest Google sign-in, open this page in Chrome or Safari.</p>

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
        />

        <label htmlFor="password">Password</label>
        <input
          autoComplete={isSignup ? "new-password" : "current-password"}
          id="password"
          maxLength={128}
          minLength={isSignup ? 12 : undefined}
          name="password"
          required
          type="password"
        />

        {isSignup ? (
          <>
            <label htmlFor="confirmPassword">Confirm password</label>
            <input
              autoComplete="new-password"
              id="confirmPassword"
              maxLength={128}
              minLength={12}
              name="confirmPassword"
              required
              type="password"
            />
            <p className="field-hint">Use at least 12 characters.</p>
          </>
        ) : null}

        {state.error ? (
          <p className="form-message form-error" role="alert">
            {state.error}
          </p>
        ) : null}

        <button className="primary-button" disabled={pending || googlePending} type="submit">
          {pending ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
        </button>
      </form>

      {!isSignup ? (
        <p className="auth-switch"><Link href="/forgot-password">Forgot password?</Link></p>
      ) : null}

      <p className="auth-switch">
        {isSignup ? "Already have an account?" : "New to BringMyWeb?"}{" "}
        <Link href={isSignup ? "/login" : "/signup"}>
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </section>
  );
}
