"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updatePasswordAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = {};

export function UpdatePasswordForm() {
  const [state, formAction, pending] = useActionState(updatePasswordAction, initialState);

  return (
    <section className="auth-panel" aria-labelledby="update-password-title">
      <p className="eyebrow">BringMyWeb account</p>
      <h1 id="update-password-title">Choose a new password</h1>
      <p className="auth-intro">Use at least 12 characters. You&apos;ll be able to sign in with it after saving.</p>

      <form action={formAction} className="auth-form">
        <label htmlFor="password">New password</label>
        <input autoComplete="new-password" id="password" maxLength={128} minLength={12} name="password" required type="password" />
        <label htmlFor="confirmPassword">Confirm new password</label>
        <input autoComplete="new-password" id="confirmPassword" maxLength={128} minLength={12} name="confirmPassword" required type="password" />
        {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
        <button className="primary-button" disabled={pending} type="submit">
          {pending ? "Updating…" : "Update password"}
        </button>
      </form>

      <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
    </section>
  );
}
