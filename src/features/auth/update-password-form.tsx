"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { updatePasswordAction, type AuthFormState } from "./actions";
import "./auth-ui.css";

const initialState: AuthFormState = {};

export function UpdatePasswordForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [state, formAction, pending] = useActionState(updatePasswordAction, initialState);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const passwordsMatch = confirmation.length > 0 && password === confirmation;
  const passwordValid = password.length >= 12 && password.length <= 128;
  const canSubmit = passwordValid && passwordsMatch;

  return (
    <section className="auth-panel" aria-labelledby="update-password-title">
      <p className="eyebrow">BringMyWeb account</p>
      <h1 id="update-password-title">Choose a new password</h1>
      <p className="auth-intro">Use at least 12 characters. You&apos;ll be able to continue to your account after saving.</p>
      <form action={formAction} className="auth-form">
        <input type="hidden" name="next" value={nextPath} />
        <label htmlFor="password">New password</label>
        <p className="field-hint" id="password-requirement">Use 12–128 characters.</p>
        <div className="auth-password-field">
          <input aria-describedby="password-requirement" autoComplete="new-password" disabled={pending} id="password" maxLength={128} minLength={12} name="password" onChange={(event) => setPassword(event.target.value)} required type={showPassword ? "text" : "password"} value={password} />
          <button aria-label={showPassword ? "Hide new password" : "Show new password"} aria-pressed={showPassword} className="auth-visibility-toggle" disabled={pending} onClick={() => setShowPassword((value) => !value)} type="button">{showPassword ? "Hide" : "Show"}</button>
        </div>
        <label htmlFor="confirmPassword">Confirm new password</label>
        <div className="auth-password-field">
          <input aria-describedby="confirm-password-error" autoComplete="new-password" disabled={pending} id="confirmPassword" maxLength={128} minLength={12} name="confirmPassword" onChange={(event) => setConfirmation(event.target.value)} required type={showConfirmation ? "text" : "password"} value={confirmation} />
          <button aria-label={showConfirmation ? "Hide confirmation" : "Show confirmation"} aria-pressed={showConfirmation} className="auth-visibility-toggle" disabled={pending} onClick={() => setShowConfirmation((value) => !value)} type="button">{showConfirmation ? "Hide" : "Show"}</button>
        </div>
        {confirmation && !passwordsMatch ? <p className="field-hint form-error" id="confirm-password-error" role="alert">Passwords don&apos;t match yet.</p> : null}
        {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
        <button className="primary-button" disabled={pending || !canSubmit} type="submit">{pending ? "Updating password…" : "Update password"}</button>
      </form>
      <p className="auth-switch"><Link href="/dashboard">Cancel password reset</Link></p>
    </section>
  );
}
