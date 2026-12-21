"use client";

import { useActionState } from "react";
import { updateProfileAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = {};

export function ProfileSettingsForm({ displayName }: { displayName: string }) {
  const [state, formAction, pending] = useActionState(updateProfileAction, initialState);

  return (
    <form action={formAction} className="auth-form">
      <label htmlFor="displayName">Display name</label>
      <input
        id="displayName"
        name="displayName"
        type="text"
        autoComplete="name"
        minLength={0}
        maxLength={80}
        defaultValue={displayName}
        aria-describedby="display-name-help"
      />
      <p id="display-name-help" className="field-hint">Optional. Use up to 80 characters. Leave blank to remove your display name.</p>
      {state.error ? <p className="form-message form-error" role="alert">{state.error}</p> : null}
      {state.success ? <p className="form-message form-success" role="status">{state.success}</p> : null}
      <button className="primary-button" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save profile"}
      </button>
    </form>
  );
}
