import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";

export default function TemplatesLoading() {
  return (
    <div className="workspace-shell workspace-shell-light customer-workspace-shell" aria-busy="true" aria-label="Loading template gallery">
      <WorkspaceNavigation active="templates" />
      <div className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light"><span>Workspace / Template Gallery</span></header>
        <main className="customer-catalogue-shell" role="status">
          <p className="eyebrow">BRINGMYWEB TEMPLATES</p>
          <h1>Loading the template gallery</h1>
          <p>Preparing the published website designs…</p>
          <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 20, marginTop: 24 }}>
            {[0, 1].map((item) => <div key={item} style={{ border: "1px solid var(--bmw-border, #e2e8f0)", borderRadius: 20, padding: 16, background: "var(--surface, #fff)" }}><div style={{ aspectRatio: "16 / 10", borderRadius: 14, background: "var(--bmw-border, #e2e8f0)" }}/><div style={{ height: 14, width: "55%", marginTop: 18, borderRadius: 8, background: "var(--bmw-border, #e2e8f0)" }}/><div style={{ height: 10, width: "90%", marginTop: 12, borderRadius: 8, background: "var(--bmw-border, #e2e8f0)" }}/></div>)}
          </div>
        </main>
      </div>
    </div>
  );
}
