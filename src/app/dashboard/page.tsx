import type { Metadata } from "next";
import { signOutAction } from "@/features/auth/actions";
import { requireUser } from "@/server/auth/require-user";

export const metadata: Metadata = {
  title: "Your workspace",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <main className="page-shell">
      <section className="dashboard-panel" aria-labelledby="dashboard-title">
        <p className="eyebrow">Your account</p>
        <h1 id="dashboard-title">Workspace ready</h1>
        <p className="intro">
          Signed in as <strong>{user.email ?? "your account"}</strong>.
        </p>
        <p className="dashboard-note">
          Your website creation workspace is the next product milestone.
        </p>
        <form action={signOutAction}>
          <button className="primary-button" type="submit">Sign out</button>
        </form>
      </section>
    </main>
  );
}
