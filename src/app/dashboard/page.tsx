import type { Metadata } from "next";
import Link from "next/link";
import { signOutAction } from "@/features/auth/actions";
import { listSitesForUser } from "@/server/sites/list-sites";
import { requireUser } from "@/server/auth/require-user";

export const metadata: Metadata = { title: "Your workspace" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const sites = await listSitesForUser(user.id);

  return (
    <main className="workspace-shell">
      <aside className="workspace-rail">
        <Link className="brand-lockup" href="/dashboard"><span className="brand-mark">B</span><span>BringMyWeb</span></Link>
        <p className="rail-label">WORKSPACE</p>
        <Link className="rail-link rail-link-active" href="/dashboard"><span>▦</span> Overview</Link>
        <Link className="rail-link" href="/templates"><span>＋</span> Templates</Link>
        <div className="rail-bottom"><span className="rail-avatar">{(user.email ?? "U").slice(0, 1).toUpperCase()}</span><span className="rail-account">{user.email ?? "Your account"}</span><form action={signOutAction}><button className="rail-signout" type="submit" aria-label="Sign out">↗</button></form></div>
      </aside>

      <section className="workspace-main">
        <header className="workspace-topbar"><span>Workspace <span aria-hidden="true">/</span> Overview</span><span className="workspace-secure"><i /> PRIVATE WORKSPACE</span></header>
        <div className="workspace-content">
          <div className="workspace-welcome">
            <div><p className="eyebrow">YOUR CREATIVE SPACE</p><h1>Good to have you here.</h1><p>Everything you create, all in one place.</p></div>
            <Link className="primary-button" href="/templates">＋ Create a website</Link>
          </div>

          <div className="workspace-stats">
            <article className="workspace-stat-card"><span className="stat-icon">▦</span><span className="stat-label">YOUR WEBSITES</span><strong>{sites.length.toString().padStart(2, "0")}</strong><small>Projects in your workspace</small></article>
            <article className="workspace-stat-card"><span className="stat-icon">✳</span><span className="stat-label">NEXT STEP</span><strong className="stat-word">{sites.length === 0 ? "Create" : "Customize"}</strong><small>{sites.length === 0 ? "Start with a ready-made template" : "Keep shaping your website"}</small></article>
            <article className="workspace-stat-card workspace-tip-card"><span className="stat-icon">↗</span><span className="stat-label">A GOOD PLACE TO START</span><strong className="stat-word">Explore ideas</strong><small>Find a design that fits your purpose.</small><Link href="/templates">Browse templates <span aria-hidden="true">→</span></Link></article>
          </div>

          <section className="workspace-projects" aria-labelledby="sites-title">
            <div className="projects-heading"><div><p className="eyebrow">YOUR PROJECTS</p><h2 id="sites-title">Websites</h2></div><span className="project-count">{sites.length} {sites.length === 1 ? "project" : "projects"}</span></div>
            {sites.length === 0 ? (
              <div className="project-empty">
                <div className="empty-art" aria-hidden="true"><span>✳</span><i /><b /></div>
                <h3>Your first website starts here.</h3>
                <p>Choose a starting point, add your content, and shape it into something that feels like you.</p>
                <Link className="primary-button" href="/templates">Explore website templates <span aria-hidden="true">↗</span></Link>
              </div>
            ) : (
              <ul className="project-list">{sites.map((site) => (
                <li className="project-row" key={site.id}><div className="project-thumb" aria-hidden="true">B</div><div className="project-copy"><h3><Link href={"/dashboard/sites/" + site.id + "/edit"}>{site.name}</Link></h3><p>/{site.slug}</p></div><span className="site-status">{site.status}</span><Link className="project-open" href={"/dashboard/sites/" + site.id + "/edit"}>Open editor <span aria-hidden="true">→</span></Link></li>
              ))}</ul>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}
