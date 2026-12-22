export default function DashboardLoading() {
  return (
    <main className="workspace-shell workspace-shell-light" aria-busy="true" aria-label="Loading workspace">
      <div className="workspace-main" style={{ width: "100%", minWidth: 0 }}>
        <header className="workspace-topbar workspace-topbar-light"><span>Workspace</span><span className="workspace-secure">Loading…</span></header>
        <section className="workspace-content workspace-content-light" role="status">
          <p className="sites-eyebrow">YOUR WORKSPACE</p>
          <h1>Loading your sites</h1>
          <p className="sites-subtitle">Getting your workspace ready…</p>
          <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 16, marginTop: 24 }}>
            {[0, 1, 2].map((item) => <div key={item} style={{ minHeight: 190, border: "1px solid var(--bmw-border, #e2e8f0)", borderRadius: 18, background: "var(--surface, #fff)", padding: 18 }}><div style={{ height: 12, width: "42%", borderRadius: 8, background: "var(--bmw-border, #e2e8f0)" }}/><div style={{ height: 88, marginTop: 18, borderRadius: 12, background: "var(--bmw-border, #e2e8f0)", opacity: .55 }}/><div style={{ height: 12, width: "68%", marginTop: 18, borderRadius: 8, background: "var(--bmw-border, #e2e8f0)" }}/></div>)}
          </div>
        </section>
      </div>
    </main>
  );
}
