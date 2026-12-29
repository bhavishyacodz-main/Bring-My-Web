"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type ScenarioKey = "coaching" | "studio" | "clinic" | "gym" | "rental";
type Enquiry = { id: number; name: string; phone: string; message: string; unread: boolean; time: string };

const scenarios: Record<ScenarioKey, { url: string; title: string; name: string; phone: string; message: string }> = {
  coaching: { url: "apexcoaching.bringmyweb.in", title: "Enquire about courses", name: "Arjun Mehta", phone: "+91 97••• ••304", message: "Can you share the course details and batch timings?" },
  studio: { url: "pixelcraft.bringmyweb.in", title: "Request a design quote", name: "Rohan Kapoor", phone: "+91 98••• ••812", message: "Looking for a brand identity and website redesign for our cafe." },
  clinic: { url: "smilecare.bringmyweb.in", title: "Book an appointment", name: "Neha Verma", phone: "+91 96••• ••519", message: "Is there an evening slot available for a dental consultation?" },
  gym: { url: "fitclub.bringmyweb.in", title: "Ask about memberships", name: "Aarav Singh", phone: "+91 98••• ••640", message: "Please share your membership plans and joining details." },
  rental: { url: "driveeasy.bringmyweb.in", title: "Request a rental", name: "Ananya Patel", phone: "+91 97••• ••285", message: "I would like to enquire about vehicle availability and rental terms." },
};

const initialEnquiries: Enquiry[] = [
  { id: 1, name: "Priya Sharma", phone: "+91 98••• ••210", message: "I'd like to know more about pricing.", unread: true, time: "12 mins ago" },
];

function Brand() {
  return <Link className="lp-brand" href="/" aria-label="BringMyWeb home"><span className="lp-brand-mark" aria-hidden="true">B</span><span>BringMyWeb<span className="lp-brand-dot">.</span></span></Link>;
}

export function LandingPage() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [menuOpen, setMenuOpen] = useState(false);
  const [scenario, setScenario] = useState<ScenarioKey>("coaching");
  const [name, setName] = useState(scenarios.coaching.name);
  const [phone, setPhone] = useState(scenarios.coaching.phone);
  const [message, setMessage] = useState(scenarios.coaching.message);
  const [enquiries, setEnquiries] = useState(initialEnquiries);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    sync();
    window.addEventListener("bmw-theme-change", sync);
    return () => window.removeEventListener("bmw-theme-change", sync);
  }, []);

  function changeTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0b1020" : "#f8fafc");
    try {
      window.localStorage.setItem("bmw-theme", next);
      // Persistent preference now wins; remove any older tab-only fallback.
      try { window.sessionStorage.removeItem("bmw-theme-fallback"); } catch { /* Optional fallback only. */ }
    } catch {
      // Keep the selection across navigation when persistent storage is blocked.
      try { window.sessionStorage.setItem("bmw-theme-fallback", next); } catch { /* Current tab still changes theme. */ }
    }
    window.dispatchEvent(new Event("bmw-theme-change"));
  }

  const currentScenario = scenarios[scenario];
  const unreadCount = enquiries.filter((item) => item.unread).length;

  function selectScenario(key: ScenarioKey) {
    setScenario(key);
    setName(scenarios[key].name);
    setPhone(scenarios[key].phone);
    setMessage(scenarios[key].message);
    setNotice("");
  }

  function sendEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanMessage = message.trim();
    if (!cleanName || !cleanPhone || !cleanMessage) return;
    setEnquiries((current) => [{ id: Date.now(), name: cleanName, phone: cleanPhone, message: cleanMessage, unread: true, time: "Just now" }, ...current]);
    setNotice(`Demo enquiry received from ${cleanName}`);
  }

  function markRead() {
    setEnquiries((current) => current.map((item) => ({ ...item, unread: false })));
    setNotice("All sample enquiries marked as read");
  }

  return (
    <main className="lp-shell">
      <header className="lp-header">
        <div className="lp-nav-wrap">
          <Brand />
          <nav className={`lp-nav-links ${menuOpen ? "is-open" : ""}`} aria-label="Main navigation">
            <a href="#why-us" onClick={() => setMenuOpen(false)}>Why us</a>
            <a href="#demo" onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="#easy-editing" onClick={() => setMenuOpen(false)}>Easy editing</a>
            <Link href="/affiliate" onClick={() => setMenuOpen(false)}>Earn with us</Link>
            <Link href="/templates">Templates</Link>
            <Link href="/pricing">Pricing</Link>
          </nav>
          <div className="lp-nav-actions">
            <button className="lp-theme-toggle" type="button" onClick={changeTheme} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`} aria-pressed={theme === "dark"} title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}>
              <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span><span className="lp-theme-label">{theme === "light" ? "Dark" : "Light"}</span>
            </button>
            <Link className="lp-signin" href="/login">Sign in <span aria-hidden="true">↗</span></Link>
            <button className="lp-menu-toggle" type="button" aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><span/><span/><span/></button>
          </div>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-copy">
          <p className="lp-eyebrow"><span aria-hidden="true">✦</span> WEBSITE BUILDER + CUSTOMER DASHBOARD</p>
          <h1>Build your business website for free.<span> Manage what comes next.</span></h1>
          <p className="lp-hero-description">Create and edit your website for free, then publish with a one-time payment when you are ready. Use the tools included with your chosen template to manage customer enquiries and day-to-day business activity.</p>
          <div className="lp-hero-actions"><Link className="lp-button lp-button-primary" href="/login?next=%2Ftemplates&message=google-only-signup">Create your free website <span aria-hidden="true">→</span></Link><a className="lp-button lp-button-secondary" href="#demo">Try live demo <span aria-hidden="true">↓</span></a></div>
          <div className="lp-trust-row"><span>✓ Free to build and edit</span><span>✓ One free 24-hour trial per eligible template; no payment method required</span><span>✓ One-time publishing payment</span><span>✓ No automatic renewal</span><span>✓ Saved drafts retained after expiry</span></div>
        </div>
        <div className="lp-hero-art" aria-label="Website and customer dashboard illustration">
          <div className="lp-art-window"><div className="lp-art-bar"><i/><i/><i/><span>YOUR WEBSITE · LIVE PREVIEW</span></div><div className="lp-art-site"><span className="lp-art-kicker">A SPACE TO GROW</span><strong>Make room<br/>for your <em>next.</em></strong><p>Thoughtful design for ideas worth sharing.</p><span className="lp-art-link">DISCOVER MORE ↗</span></div></div>
          <div className="lp-art-float"><b>✓</b><span><strong>Made to be yours</strong><small>Customize as you go</small></span></div>
        </div>
      </section>

      <section className="lp-demo-section" id="demo">
        <div className="lp-section-heading"><p className="lp-eyebrow">SEE HOW IT WORKS</p><h2>From first visit to a new enquiry.</h2><p>Try the sample form. Your entries stay in this interactive preview only.</p></div>
        <div className="lp-demo-card">
          <div className="lp-demo-top"><span><i/> Interactive preview <small>· Sample business scenarios</small></span><div className="lp-scenarios" role="group" aria-label="Sample business scenarios">
            {(["coaching", "studio", "clinic", "gym", "rental"] as const).map((key) => <button key={key} type="button" className={scenario === key ? "active" : ""} aria-pressed={scenario === key} onClick={() => selectScenario(key)}>{{coaching:"Coaching class",studio:"Design studio",clinic:"Local clinic",gym:"Gym",rental:"Vehicle rental"}[key]}</button>)}
          </div></div>
          <div className="lp-demo-grid">
            <section className="lp-demo-panel"><div className="lp-panel-label">1. YOUR SAMPLE WEBSITE</div><div className="lp-browser"><div className="lp-browser-bar"><span>● ● ●</span><b>⌑ {currentScenario.url}</b></div><form className="lp-enquiry-form" onSubmit={sendEnquiry}><h3>{currentScenario.title}</h3><p>A visitor fills out your sample website form.</p><label htmlFor="lp-name">Full name</label><input id="lp-name" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)}/><label htmlFor="lp-phone">Phone number</label><input id="lp-phone" required maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)}/><label htmlFor="lp-message">Message</label><textarea id="lp-message" required maxLength={1000} rows={3} value={message} onChange={(event) => setMessage(event.target.value)}/><button className="lp-button lp-button-primary" type="submit">Send sample enquiry →</button></form></div></section>
            <div className="lp-transfer" aria-hidden="true"><span>✉</span><small>DEMO SYNC</small></div>
            <section className="lp-demo-panel"><div className="lp-panel-label">2. SAMPLE DASHBOARD <span>● Preview only</span></div><div className="lp-dashboard"><div className="lp-dashboard-head"><div><strong>BringMyWeb workspace</strong><small>Example enquiry dashboard</small></div><button type="button" onClick={markRead} aria-label="Mark all sample enquiries as read">♧ <span>{unreadCount || ""}</span></button></div><div className="lp-kpis"><div><small>Websites</small><b>01</b></div><div><small>New enquiries</small><b>{String(unreadCount).padStart(2, "0")}</b></div><div><small>Total enquiries</small><b>{String(enquiries.length).padStart(2, "0")}</b></div></div><div className="lp-feed-heading"><strong>Latest sample enquiries</strong><button type="button" onClick={markRead}>Mark all as read</button></div><div className="lp-feed" aria-live="polite">{enquiries.map((item) => <article className="lp-enquiry-card" key={item.id}><div className="lp-enquiry-meta"><strong>{item.name}</strong>{item.unread ? <span>New</span> : null}</div><small>{item.phone} · {item.time}</small><p>{item.message}</p></article>)}</div>{notice ? <p className="lp-demo-notice" role="status">{notice}</p> : null}</div></section>
          </div>
          <div className="lp-steps"><span><b>1</b> Customer visits your site</span><span><b>2</b> Fills your enquiry form</span><span><b>3</b> Details reach your workspace</span></div>
        </div>
      </section>

      <section className="lp-why" id="why-us"><div className="lp-section-heading"><p className="lp-eyebrow">WHY BRINGMYWEB?</p><h2>More than just a website.</h2><p>A clear website-building experience with tools to manage your work.</p></div>
        <div className="lp-feature-grid"><article className="lp-feature lp-feature-wide"><div><span className="lp-feature-icon">✉</span><h3>Know who is interested.</h3><p>Keep customer enquiries organized in one workspace, ready for follow-up. Connect your published website&apos;s enquiry workflow instead of relying on scattered messages.</p></div><div className="lp-lead-preview"><div><b>AM</b><span><strong>Arjun Mehta</strong><small>Course enquiry · Sample</small></span><i>New</i></div><div><b>PS</b><span><strong>Priya Sharma</strong><small>Pricing request · Sample</small></span><i>Read</i></div></div></article>
          <article className="lp-feature"><span className="lp-feature-icon">₹</span><h3>Create first. Pay later.</h3><p>Build, customize, save and preview your website before paying. Publishing plans are one-time purchases; nothing renews automatically.</p><div className="lp-price-pills"><b>Free to build</b><span>→</span><b>Choose when to publish</b></div></article>
          <article className="lp-feature" id="easy-editing"><span className="lp-feature-icon">✎</span><h3>Edit it yourself.</h3><p>Update text, images, and details in the visual editor—without needing to code.</p><div className="lp-editor-mock"><span>B　I　 Heading</span><strong>Weekend Batch — Starts ₹2,499</strong></div></article>
        </div>
      </section>

      <section className="lp-bottom-cta"><div><p className="lp-eyebrow">YOUR NEXT STEP</p><h2>Create your website at your own pace.</h2><p>Start with a template, make it yours, and build at your own pace.</p><Link className="lp-button lp-button-primary" href="/login?next=%2Ftemplates&message=google-only-signup">Create your free website →</Link></div></section>
      <footer className="lp-footer" id="footer"><Brand/><span>© {new Date().getFullYear()} BringMyWeb. Build something meaningful.</span><nav aria-label="Footer navigation"><Link href="/affiliate">Become a partner</Link><Link href="/templates">Templates</Link><Link href="/login">Sign in</Link><span>Support contact details will be published before paid checkout opens.</span></nav></footer>
    </main>
  );
}
