import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth/require-user";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { ProfileSettingsForm } from "@/features/auth/profile-settings-form";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";

export const metadata: Metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function AccountSettingsPage() {
  const user = await requireUser("/dashboard/settings");
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();

  const profileLoadFailed = Boolean(error);

  return (
    <main className="workspace-shell workspace-shell-light">
      <WorkspaceNavigation active="settings" accountLabel={user.email ?? "Your account"} />
      <section className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light">
          <span>Account</span><Link className="sites-secondary-button" href="/dashboard/affiliate">Affiliate dashboard</Link>
        </header>
        <div className="workspace-content workspace-content-light bmw-account-page">
          <div className="sites-page-heading">
            <div>
              <p className="sites-eyebrow">YOUR ACCOUNT</p>
              <h1>Account</h1>
              <p className="sites-subtitle">Manage your profile and sign-in details.</p>
            </div>
            <Link className="sites-secondary-button" href="/dashboard">My Sites</Link>
          </div>
          <section className="auth-panel" aria-labelledby="profile-heading">
            <h2 id="profile-heading">Profile</h2>
            <p className="dashboard-note">Your email address is used for sign-in and account notices.</p>
            <dl className="account-email-details">
              <dt>Email address</dt>
              <dd>{user.email ?? "Email unavailable"}</dd>
              <dt>Email status</dt>
              <dd>
                <span className={user.email_confirmed_at ? "account-status account-status-verified" : "account-status account-status-pending"}>
                  {user.email_confirmed_at ? "Verified" : "Not yet verified"}
                </span>
              </dd>
            </dl>
            {profileLoadFailed ? (
              <div className="form-message form-error" role="alert">
                <p>Couldn&apos;t load your profile. Your saved details have not been changed.</p>
                <Link href="/dashboard/settings">Try loading again</Link>
              </div>
            ) : (
              <ProfileSettingsForm displayName={profile?.display_name ?? ""} />
            )}
            {!user.email_confirmed_at ? (
              <section className="auth-panel" aria-labelledby="resend-confirmation-heading">
                <h2 id="resend-confirmation-heading">Confirm your email</h2>
                <p className="dashboard-note">Request a new confirmation link without leaving Account.</p>
                <ResendConfirmationForm nextPath="/dashboard/settings" defaultEmail={user.email ?? ""} />
              </section>
            ) : null}
          </section>
          <section className="auth-panel" aria-labelledby="security-heading">
            <h2 id="security-heading">Sign-in security</h2>
            <p className="dashboard-note">A secure email link lets you set or change your BringMyWeb password. This does not change your Google account password.</p>
            <Link className="sites-secondary-button" href="/forgot-password">Set or change password</Link>
          </section>
        </div>
      </section>
    </main>
  );
}
