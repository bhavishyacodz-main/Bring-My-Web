import Link from "next/link";

export default function HomePage() {
  return (
    <main className="marketing-shell">
      <header className="marketing-nav">
        <Link className="brand-lockup" href="/" aria-label="BringMyWeb home">
          <span className="brand-mark">B</span>
          <span>BringMyWeb</span>
        </Link>
        <nav aria-label="Main navigation" className="marketing-nav-links">
          <Link href="/templates">Explore templates</Link>
          <Link href="/login">Sign in</Link>
          <Link className="primary-button nav-cta" href="/signup">Get started <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>

      <section className="marketing-hero" aria-labelledby="welcome-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> YOUR IDEAS, ONLINE</p>
          <h1 id="welcome-title">A website that feels <span>like yours.</span></h1>
          <p className="hero-description">
            Create a polished website, shape every detail in a visual editor, and bring your next idea to life — without starting from a blank page.
          </p>
          <div className="home-actions">
            <Link className="primary-button hero-primary" href="/signup">Create your website <span aria-hidden="true">↗</span></Link>
            <Link className="secondary-button hero-secondary" href="/templates">Explore templates</Link>
          </div>
          <p className="hero-footnote">A clear, guided start. Your work stays yours.</p>
        </div>

        <div className="hero-visual" aria-label="Website workspace preview">
          <div className="preview-glow" />
          <div className="preview-window">
            <div className="preview-window-bar">
              <div className="window-dots"><i /><i /><i /></div>
              <span>YOUR WEBSITE · LIVE PREVIEW</span>
              <span className="preview-live"><i /> PREVIEW</span>
            </div>
            <div className="preview-site">
              <div className="preview-site-nav"><b>studio.</b><span>ABOUT　 WORK　 CONTACT</span><i>LET&apos;S TALK ↗</i></div>
              <div className="preview-site-content">
                <span className="preview-label">A SPACE TO GROW</span>
                <strong>Make room<br />for your <em>next.</em></strong>
                <p>Thoughtful design for ideas worth sharing.</p>
                <span className="preview-site-link">DISCOVER MORE ↗</span>
              </div>
              <div className="preview-site-orb" />
              <div className="preview-site-footer"><span>DESIGNED WITH INTENTION</span><span>01 — 03</span></div>
            </div>
          </div>
          <div className="preview-float-card"><span className="float-check">✓</span><span><b>Made to be yours</b><small>Customize as you go</small></span></div>
        </div>
      </section>

      <section className="value-strip" aria-label="How BringMyWeb helps">
        <div><span className="value-number">01</span><b>Start with a direction</b><p>Choose a template built for your goals.</p></div>
        <div><span className="value-number">02</span><b>Make it your own</b><p>Edit content and visuals with clarity.</p></div>
        <div><span className="value-number">03</span><b>Grow with confidence</b><p>Keep your website organized in one place.</p></div>
      </section>

      <footer className="marketing-footer"><span>© BringMyWeb</span><span>Build something meaningful.</span></footer>
    </main>
  );
}
