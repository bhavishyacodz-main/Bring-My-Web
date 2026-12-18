import Link from "next/link";

export default function HomePage() {
  return (
    <main className="page-shell">
      <section className="welcome-panel" aria-labelledby="welcome-title">
        <p className="eyebrow">The foundation is in place</p>
        <h1 id="welcome-title">BringMyWeb</h1>
        <p className="intro">
          A fresh start for creating, managing, and publishing websites.
        </p>
        <div className="home-actions">
          <Link className="primary-button" href="/signup">Create account</Link>
          <Link className="secondary-button" href="/login">Sign in</Link>
        </div>
      </section>
      <footer className="page-footer">
        Built with Next.js, React, TypeScript, and Supabase.
      </footer>
    </main>
  );
}
