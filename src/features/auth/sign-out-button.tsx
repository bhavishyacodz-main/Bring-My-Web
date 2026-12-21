"use client";

export function SignOutButton() {
  return (
    <form action="/api/auth/signout" method="post" className="workspace-sign-out-form">
      <button className="workspace-sign-out" type="submit" aria-label="Sign out of BringMyWeb">Sign out</button>
    </form>
  );
}
