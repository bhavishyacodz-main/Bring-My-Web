import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/features/auth/auth-form";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";

export const metadata: Metadata = {
  title: "Sign in",
};

type LoginPageProps = {
  searchParams: Promise<{ message?: string; next?: string; error?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { message, next, error } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  return (
    <main className="page-shell">
      <div className="auth-layout">
        {error === "auth_callback_failed" ? (
          <p className="form-message form-error" role="alert">Your sign-in link could not be verified or has expired. Sign in again to continue.</p>
        ) : null}
        {message === "password-updated" ? (
          <p className="form-message form-success" role="status">Your password has been updated. You can now sign in.</p>
        ) : message === "reset-link-invalid" ? (
          <p className="form-message form-error" role="alert">That password-reset link is invalid or expired. Request a new one.</p>
        ) : null}
        {message === "check-email" ? (
          <p className="form-message form-success" role="status">
            If the address can be registered, a confirmation email is on its way. Follow its link to finish signing in.
          </p>
        ) : null}
        <AuthForm mode="login" nextPath={nextPath} />
        {message === "check-email" ? (
          <section className="auth-panel" aria-labelledby="resend-confirmation-heading">
            <h2 id="resend-confirmation-heading">Didn't receive the email?</h2>
            <p className="dashboard-note">You can request another confirmation email below.</p>
            <ResendConfirmationForm nextPath={nextPath} />
          </section>
        ) : null}
        <Link className="back-link" href="/">Back to home</Link>
      </div>
    </main>
  );
}
