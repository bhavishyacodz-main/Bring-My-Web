import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/features/auth/auth-form";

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
        {error === "auth_callback_failed" ? (\n          <p className="form-message form-error" role="alert">Your sign-in link could not be verified or has expired. Sign in again to continue.</p>\n        ) : null}\n        {message === "password-updated" ? (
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
        <Link className="back-link" href="/">Back to home</Link>
      </div>
    </main>
  );
}
