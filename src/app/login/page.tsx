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
  const backLabel = nextPath.startsWith("/templates") ? "Back to template selection" : "Back to home";

  return (
    <main className="page-shell">
      <div className="auth-layout">
        {authUnavailable ? (
          <p className="form-message form-error" role="alert">We could not verify your session because the sign-in service is temporarily unavailable. Please retry in a moment; your account has not been signed out.</p>
        ) : null}
        {error === "auth_callback_failed" ? (
          <p className="form-message form-error" role="alert">Your sign-in link could not be verified or has expired. Sign in again to continue.</p>
        ) : error === "google_signin_failed" ? (
          <p className="form-message form-error" role="alert">Google sign-in could not be completed. Please try again.</p>
        ) : null}
        {message === "google-only-signup" ? (
          <p className="form-message form-success" role="status">New BringMyWeb accounts are created securely with Google. Existing customers can still sign in below with their email and password.</p>
        ) : message === "password-updated" ? (
          <p className="form-message form-success" role="status">Your password has been updated. You can now sign in.</p>
        ) : message === "reset-link-invalid" ? (
          <p className="form-message form-error" role="alert">That password-reset link is invalid or expired. Request a new one.</p>
        ) : null}
        {message === "check-email" ? (
          <p className="form-message form-success" role="status">
            If the address can be registered, a confirmation email is on its way. Follow its link to finish signing in.
          </p>
        ) : null}
        <AuthForm nextPath={nextPath} />
        {message === "check-email" ? (
          <section className="auth-panel" aria-labelledby="resend-confirmation-heading">
            <h2 id="resend-confirmation-heading">Didn&apos;t receive the email?</h2>
            <p className="dashboard-note">You can request another confirmation email below.</p>
            <ResendConfirmationForm nextPath={nextPath} />
          </section>
        ) : null}
        <Link className="back-link" href={backHref}>{backLabel}</Link>
      </div>
    </main>
  );
}
