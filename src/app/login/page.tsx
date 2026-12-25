import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthForm } from "@/features/auth/auth-form";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export const metadata: Metadata = { title: "Sign in" };

type LoginPageProps = {
  searchParams: Promise<{ message?: string; next?: string; error?: string; switch?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { message, next, error, switch: switchAccount } = await searchParams;
  const nextPath = getSafeNextPath(typeof next === "string" ? next : null, "https://bringmyweb.invalid");
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  const allowAccountSwitch = switchAccount === "1";
  if (user && !allowAccountSwitch) redirect(nextPath);
  const authUnavailable = Boolean(authError && (authError.status === 0 || authError.status === 429 || (authError.status ?? -1) >= 500));

  return (
    <main className="page-shell">
      <div className="auth-layout">
        <nav className="auth-top-nav" aria-label="Authentication navigation"><Link className="back-link" href="/">← Back to home</Link></nav>
        {authUnavailable ? <section className="form-message form-error" role="alert"><p>We couldn't check your sign-in session. Your account hasn't been signed out.</p><Link href={"/login" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Retry connection</Link></section> : null}
        {error === "auth_callback_cancelled" ? <p className="form-message" role="status">Google sign-in was cancelled. You can try again whenever you're ready.</p> : error === "auth_callback_unavailable" ? <p className="form-message form-error" role="alert">Google sign-in is temporarily unavailable. Check your connection and try again.</p> : error === "auth_callback_failed" ? <p className="form-message form-error" role="alert">We couldn't complete sign-in. Request a fresh sign-in and try again.</p> : error === "google_signin_failed" ? <p className="form-message form-error" role="alert">Google sign-in couldn't be completed. Try again in your browser. If you opened this page inside Instagram or Facebook, use the browser menu to open it in Chrome or Safari.</p> : null}
        {message === "google-only-signup" ? <p className="form-message form-success" role="status">New BringMyWeb accounts are created with Google. Existing customers can still sign in with their BringMyWeb password.</p> : message === "password-updated" ? <p className="form-message form-success" role="status">Your password has been updated. Sign in with your new password.</p> : message === "reset-link-invalid" ? <p className="form-message form-error" role="alert">That password-reset link is invalid or expired. <Link href={"/forgot-password" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Request a new link</Link>.</p> : null}
        {message === "check-email" ? <><p className="form-message form-success" role="status">If the address can be registered, a confirmation email is on its way. Check your inbox and spam folder.</p><section className="auth-panel" aria-labelledby="resend-confirmation-heading"><h2 id="resend-confirmation-heading">Didn't receive the email?</h2><p className="dashboard-note">You can request another confirmation email below.</p><ResendConfirmationForm nextPath={nextPath} /></section></> : null}
        {user && allowAccountSwitch ? <p className="form-message" role="status">You're currently signed in. Signing in below will switch the active account.</p> : null}
        <AuthForm nextPath={nextPath} allowAccountSwitch={Boolean(user && allowAccountSwitch)} />
        {user && allowAccountSwitch ? <Link className="back-link" href="/dashboard">Cancel account switch</Link> : null}
      </div>
    </main>
  );
}
