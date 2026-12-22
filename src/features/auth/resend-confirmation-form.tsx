"use client";

import { useActionState } from "react";
import { resendSignupConfirmationAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = {};

export function ResendConfirmationForm({ nextPath = "/dashboard", defaultEmail = "" }: { nextPath?: string; defaultEmail?: string }) {
  const [state, formAction, pending] = useActionState(resendSignupConfirmationAction, initialState);

  return (
    <form action={formAction} className="auth-form" aria-label="Resend confirmation email">
      <input type="hidden" name="next" value={nextPath} />
      <label htmlFor="resend-confirmation-email">Email address</label>
      <input
        id="resend-confirmation-email"
        name="email"
        type="email"
        autoComplete="email"
        maxLength={254}
        defaultValue={defaultEmail}
        required
      />
      {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
      {state.success ? <p className="form-message form-success" role="status">{state.success}</p> : null}
      <button className="secondary-button" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Resend confirmation email"}
      </button>
    </form>
  );
}
