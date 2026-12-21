import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth/require-user";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { ProfileSettingsForm } from "@/features/auth/profile-settings-form";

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

  if (error) {
    throw new Error("Account settings could not be loaded.");
  }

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
            <ProfileSettingsForm displayName={profile?.display_name ?? ""} />
            {!user.email_confirmed_at ? (
              <p className="field-hint">Your email is not verified yet. <Link href="/login?message=check-email">Request another confirmation email</Link>.</p>
            ) : null}
          </section>
          <p className="dashboard-note">Password changes are available through the secure password-reset flow. Account deletion is not offered here because financial-record retention and customer-data handling still need a published policy.</p>
        </div>
      </section>
    </main>
  );
}
