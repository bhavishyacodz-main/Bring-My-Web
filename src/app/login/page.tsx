import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthForm } from "@/features/auth/auth-form";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export const metadata: Metadata = {
  title: "Sign in",
};

type LoginPageProps = {
  searchParams: Promise<{ message?: string; next?: string; error?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { message, next, error } = await searchParams;
  const nextPath = getSafeNextPath(typeof next === "string" ? next : null, "https://bringmyweb.invalid");
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (user) redirect(nextPath);
  const authUnavailable = Boolean(authError && (authError.status === 0 || authError.status === 429 || (authError.status ?? -1) >= 500));

  const backHref = nextPath.startsWith("/templates") ? nextPath : "/";
  const backLabel = nextPath.startsWith("/templates") ? "Back to templates" : "Back to home";

  return (
    <main className="page-shell">
      <div className="auth-layout">
        {authUnavailable ? (
          <section className="form-message form-error" role="alert">
            <p>We couldn't check your sign-in session. Your account has not been signed out.</p>
            <Link href={"/login" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Try again</Link>
          </section>
        ) : null}
        {error === "auth_callback_failed" ? (
          <p className="form-message form-error" role="alert">This sign-in link is invalid or has expired. Sign in again to continue.</p>
        ) : error === "google_signin_failed" ? (
          <p className="form-message form-error" role="alert">Google sign-in couldn't be completed. Check that pop-ups are allowed, then try again in your browser.</p>
        ) : null}
        {message === "google-only-signup" ? (
          <p className="form-message form-success" role="status">New BringMyWeb accounts are created with Google. Existing customers can still sign in below with their BringMyWeb password.</p>
        ) : message === "password-updated" ? (
          <p className="form-message form-success" role="status">Your password has been updated. You can now sign in.</p>
        ) : message === "reset-link-invalid" ? (
          <p className="form-message form-error" role="alert">That password-reset link is invalid or expired. Request a new link.</p>
        ) : null}
        {message === "check-email" ? (
          <p className="form-message form-success" role="status">
            If the address can be registered, a confirmation email is on its way. Open it and follow the link to finish setting up your account.
          </p>
        ) : null}
        <AuthForm nextPath={nextPath} />
        {message === "check-email" ? (
          <section className="auth-panel" aria-labelledby="resend-confirmation-heading">
            <h2 id="resend-confirmation-heading">Didn't receive the email?</h2>
            <p className="dashboard-note">You can request another confirmation email below.</p>
            <ResendConfirmationForm nextPath={nextPath} />
          </section>
        ) : null}
        <Link className="back-link" href={backHref}>{backLabel}</Link>
      </div>
    </main>
  );
}
