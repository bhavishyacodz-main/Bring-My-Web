"use client";

import Link from "next/link";
import { useActionState } from "react";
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

  return (
    <section className="auth-panel" aria-labelledby="auth-title">
      <p className="eyebrow">BringMyWeb account</p>
      <h1 id="auth-title">{isSignup ? "Create your account" : "Welcome back"}</h1>
      <p className="auth-intro">
        {isSignup
          ? "Start with an account. You can create your first website after signing in."
          : "Sign in to continue to your workspace."}
      </p>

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

        <button className="primary-button" disabled={pending} type="submit">
          {pending ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
        </button>
      </form>

      {!isSignup ? (
        <p className="auth-switch"><Link href="/forgot-password">Forgot password?</Link></p>
      ) : null}

      <p className="auth-switch">
        {isSignup ? "Already have an account?" : "New to BringMyWeb?"}{" "}
        <Link href={(isSignup ? "/login" : "/signup") + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </section>
  );
}
