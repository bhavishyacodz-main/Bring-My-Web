export default function HomePage() {
  return (
    <main className="page-shell">
      <section className="welcome-panel" aria-labelledby="welcome-title">
        <p className="eyebrow">The foundation is in place</p>
        <h1 id="welcome-title">BringMyWeb</h1>
        <p className="intro">
          A fresh start for creating, managing, and publishing websites.
        </p>
        <div className="status-row" role="status">
          <span className="status-dot" aria-hidden="true" />
          Application foundation
          <span className="status-label">Initialized</span>
        </div>
      </section>
      <footer className="page-footer">
        Built with Next.js, React, and TypeScript.
      </footer>
    </main>
  );
}
