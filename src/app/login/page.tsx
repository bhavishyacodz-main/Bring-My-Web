import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthForm } from "@/features/auth/auth-form";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";
import { ArrowUpRight, CalendarDays, Gift, ListChecks } from "lucide-react";
import "@/features/auth/login-page.css";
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
    <main className="login-page">
      <aside className="login-brand-panel" aria-label="About BringMyWeb">
        <Link href="/" className="login-brand"><span className="login-brand-mark">B</span> BringMyWeb</Link>
        <div className="login-brand-content">
          <h2>From an idea to a link.</h2>
          <p>Make a website for the moments that matter. Make it yours, then share it with anyone.</p>
          <div className="login-showcase" aria-hidden="true">
            <div className="login-showcase-card login-showcase-birthday"><Gift size={24} strokeWidth={1.5}/><span>Birthday surprise</span><strong>Make a wish.</strong><i>With love ♡</i></div>
            <div className="login-showcase-card login-showcase-invite"><CalendarDays size={24} strokeWidth={1.5}/><span>Digital invitation</span><strong>You’re invited!</strong><i>Save the date ↗</i></div>
            <div className="login-showcase-card login-showcase-registration"><ListChecks size={24} strokeWidth={1.5}/><span>Registration</span><strong>Find your place.</strong><i>Join the event ↗</i></div>
          </div>
          <div className="login-process"><span>Choose a design</span><ArrowUpRight size={15}/><span>Make it yours</span><ArrowUpRight size={15}/><span>Share your link</span></div>
        </div>
        <p className="login-brand-footer">No coding required. Your draft stays private until you publish.</p>
      </aside>
      <div className="login-main">
      <Link className="login-mobile-brand login-brand" href="/"><span className="login-brand-mark">B</span> BringMyWeb</Link>
      <div className="auth-layout">
        <nav className="auth-top-nav" aria-label="Authentication navigation">{nextPath.startsWith("/dashboard/billing") ? <Link className="back-link" href="/pricing">← Back to template selection</Link> : <Link className="back-link" href="/">← Back to home</Link>}</nav>
        {authUnavailable ? <section className="form-message form-error" role="alert"><p>We couldn&apos;t check your sign-in session. Your account hasn&apos;t been signed out.</p><Link href={"/login" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Retry connection</Link></section> : null}
        {error === "auth_callback_cancelled" ? <p className="form-message" role="status">Google sign-in was cancelled. You can try again whenever you&apos;re ready.</p> : error === "auth_callback_unavailable" ? <p className="form-message form-error" role="alert">Google sign-in is temporarily unavailable. Check your connection and try again.</p> : error === "auth_callback_failed" ? <p className="form-message form-error" role="alert">We couldn&apos;t complete sign-in. Request a fresh sign-in and try again.</p> : error === "google_signin_failed" ? <p className="form-message form-error" role="alert">Google sign-in couldn&apos;t be completed. Try again in your browser. If you opened this page inside Instagram or Facebook, use the browser menu to open it in Chrome or Safari.</p> : null}
        {message === "session-expired" ? <p className="form-message form-error" role="alert">Your session has expired. Sign in again to continue.</p> : message === "google-only-signup" ? <p className="form-message form-success" role="status">New BringMyWeb accounts are created with Google. Existing customers can still sign in with their BringMyWeb password.</p> : message === "password-updated" ? <p className="form-message form-success" role="status">Your password has been updated. Sign in with your new password.</p> : message === "reset-link-invalid" ? <p className="form-message form-error" role="alert">That password-reset link is invalid or expired. <Link href={"/forgot-password" + (nextPath !== "/dashboard" ? "?next=" + encodeURIComponent(nextPath) : "")}>Request a new link</Link>.</p> : null}
        {message === "check-email" ? <><p className="form-message form-success" role="status">If the address can be registered, a confirmation email is on its way. Check your inbox and spam folder.</p><section className="auth-panel" aria-labelledby="resend-confirmation-heading"><h2 id="resend-confirmation-heading">Didn&apos;t receive the email?</h2><p className="dashboard-note">You can request another confirmation email below.</p><ResendConfirmationForm nextPath={nextPath} /></section></> : null}
        {user && allowAccountSwitch ? <p className="form-message" role="status">You&apos;re currently signed in. Signing in below will switch the active account.</p> : null}
        <AuthForm nextPath={nextPath} allowAccountSwitch={Boolean(user && allowAccountSwitch)} />
        {user && allowAccountSwitch ? <Link className="back-link" href="/dashboard">Cancel account switch</Link> : null}
        <p className="login-legal"><Link href="/pricing">View publishing plans</Link></p>
      </div>
      </div>
    </main>
  );
}
