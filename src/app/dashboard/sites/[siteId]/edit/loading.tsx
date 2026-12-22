export default function EditWebsiteLoading() {
  return (
    <main className="easy-editing" aria-busy="true" aria-label="Loading website editor">
      <header className="easy-editing__bar">
        <span className="easy-editing__back">← Exit editor</span>
        <div className="easy-editing__identity"><span>BRING MY WEB</span><strong>Easy Editing</strong><small>Loading your website…</small></div>
        <span className="easy-editing__status" role="status">Loading editor…</span>
      </header>
      <section className="easy-editing__canvas" aria-hidden="true">
        <div style={{ minHeight: "55vh", border: "1px solid var(--easy-line, #e2e8f0)", borderRadius: 20, background: "#fff", padding: 24 }}>
          <div style={{ height: 18, width: "36%", borderRadius: 8, background: "#e2e8f0" }}/>
          <div style={{ height: 140, marginTop: 28, borderRadius: 16, background: "#f1f5f9" }}/>
          <div style={{ height: 18, width: "62%", marginTop: 24, borderRadius: 8, background: "#e2e8f0" }}/>
        </div>
      </section>
    </main>
  );
}
