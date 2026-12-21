"use client";

import { signOutAction } from "@/features/auth/actions";

export function SignOutButton() {
  return (
    <form action={signOutAction} className="workspace-sign-out-form">
      <button className="workspace-sign-out" type="submit">Sign out</button>
    </form>
  );
}
