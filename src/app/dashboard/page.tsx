import type { Metadata } from "next";
import Link from "next/link";
import { signOutAction } from "@/features/auth/actions";
import { listSitesForUser } from "@/server/sites/list-sites";
import { requireUser } from "@/server/auth/require-user";

export const metadata: Metadata = {
  title: "Your workspace",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);

  return (
    <main className="page-shell">
      <section className="dashboard-panel" aria-labelledby="dashboard-title">
        <p className="eyebrow">Your account</p>
        <h1 id="dashboard-title">Workspace ready</h1>
        <p className="intro">
          Signed in as <strong>{user.email ?? "your account"}</strong>.
        </p>

        <div className="home-actions" style={{ margin: "20px 0 28px" }}>
          <Link className="primary-button" href="/templates">Browse website templates</Link>
        </div>

        <section className="workspace-sites" aria-labelledby="sites-title">
          <div className="workspace-section-heading">
            <div>
              <p className="eyebrow">Your workspace</p>
              <h2 id="sites-title">Your websites</h2>
            </div>
            <span className="site-count" aria-label={`${sites.length} websites`}>
              {sites.length}
            </span>
          </div>

          {sites.length === 0 ? (
            <div className="sites-empty-state">
              <h3>No websites yet</h3>
              <p>
                Your workspace is ready. Your websites will appear here when you
                create your first draft.
              </p>
            </div>
          ) : (
            <ul className="site-list">
              {sites.map((site) => (
                <li className="site-list-item" key={site.id}>
                  <div className="site-list-copy">
                    <h3><Link href={'/dashboard/sites/' + site.id + '/edit'}>{site.name}</Link></h3>
                    <p>/{site.slug}</p>
                  </div>
                  <span className="site-status">{site.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <form action={signOutAction}>
          <button className="primary-button" type="submit">Sign out</button>
        </form>
      </section>
    </main>
  );
}
