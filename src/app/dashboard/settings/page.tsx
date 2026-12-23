import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth/require-user";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { ProfileSettingsForm } from "@/features/auth/profile-settings-form";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";

export const metadata: Metadata = { title: "Account settings" };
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
      <WorkspaceNavigation active="settings" />
      <section className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light">
          <span>Workspace <span aria-hidden="true">/</span> Account settings</span>
          <span className="workspace-secure"><i /> PRIVATE ACCOUNT</span>
        </header>
        <div className="workspace-content workspace-content-light">
          <div className="sites-page-heading">
            <div>
              <p className="sites-eyebrow">YOUR ACCOUNT</p>
              <h1>Account settings</h1>
              <p className="sites-subtitle">Manage your profile and sign-in details.</p>
            </div>
            <Link className="sites-secondary-button" href="/dashboard">Back to My Sites</Link>
          </div>
          <section className="auth-panel" aria-labelledby="profile-heading">
            <h2 id="profile-heading">Profile</h2>
            <p className="dashboard-note">Your email address is used for sign-in and account notices.</p>
            <div className="auth-form">
              <label htmlFor="account-email">Email address</label>
              <input id="account-email" type="email" value={user.email ?? ""} readOnly />
              <p className="field-hint" role="status">
                Email status: {user.email_confirmed_at ? "Verified" : "Not yet verified"}
              </p>
            </div>
            {profileLoadFailed ? (
              <div className="form-message form-error" role="alert">
                <p>Your profile details could not be loaded. Your saved profile has not been changed.</p>
                <Link href="/dashboard/settings">Retry loading profile</Link>
              </div>
            ) : (
              <ProfileSettingsForm displayName={profile?.display_name ?? ""} />
            )}
            {!user.email_confirmed_at ? (
              <section className="auth-panel" aria-labelledby="resend-confirmation-heading">
                <h2 id="resend-confirmation-heading">Confirm your email</h2>
                <p className="dashboard-note">Request a new confirmation link without leaving account settings.</p>
                <ResendConfirmationForm nextPath="/dashboard/settings" defaultEmail={user.email ?? ""} />
              </section>
            ) : null}
          </section>
          <section className="auth-panel" aria-labelledby="security-heading">
            <h2 id="security-heading">Sign-in security</h2>
            <p className="dashboard-note">Set or change a BringMyWeb password using a secure email recovery link. This does not change your Google account password.</p>
            <Link className="sites-secondary-button" href="/forgot-password">Set or change password</Link>
          </section>
          <p className="dashboard-note">Account deletion requests are not available yet. We will provide this only after the financial-record retention and customer-data deletion policy is published, so you can understand what is deleted and what must be retained.</p>
        </div>
      </section>
    </main>
  );
}
