"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type Enquiry = { id: number; name: string; phone: string; message: string; unread: boolean; time: string };

const currentScenario = { url: "apexcoaching.bringmyweb.in", title: "Enquire about courses", name: "Arjun Mehta", phone: "+91 97••• ••304", message: "Can you share the course details and batch timings?" };

const initialEnquiries: Enquiry[] = [
  { id: 1, name: "Priya Sharma", phone: "+91 98••• ••210", message: "I'd like to know more about pricing.", unread: true, time: "12 mins ago" },
];

function Brand() {
  return <Link className="lp-brand" href="/" aria-label="BringMyWeb home"><span className="lp-brand-mark" aria-hidden="true">B</span><span>BringMyWeb<span className="lp-brand-dot">.</span></span></Link>;
}

export function LandingPage() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [menuOpen, setMenuOpen] = useState(false);
  const [name, setName] = useState(currentScenario.name);
  const [phone, setPhone] = useState(currentScenario.phone);
  const [message, setMessage] = useState(currentScenario.message);
  const [enquiries, setEnquiries] = useState(initialEnquiries);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    sync();
    window.addEventListener("bmw-theme-change", sync);
    return () => window.removeEventListener("bmw-theme-change", sync);
  }, []);



  useEffect(() => {
    const root = document.querySelector(".lp-shell");
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    root.classList.add("lp-motion-ready");
    const targets = root.querySelectorAll<HTMLElement>(
      ".lp-hero-copy > *, .lp-hero-art, .lp-collection-intro, .lp-collection-list a, .lp-custom-fit-copy > *, .lp-custom-fit-board, .lp-section-heading > *, .lp-demo-panel, .lp-transfer, .lp-steps > *, .lp-process-heading > *, .lp-process-steps article, .lp-feature, .lp-faq > div > *, .lp-faq-list details, .lp-bottom-cta > div > *, .lp-footer > *"
    );
    targets.forEach((element, index) => {
      element.classList.add("lp-reveal");
      element.style.setProperty("--lp-reveal-delay", `${Math.min(index % 5, 4) * 75}ms`);
    });

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -45px 0px" });
    targets.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      root.classList.remove("lp-motion-ready");
      targets.forEach((element) => {
        element.classList.remove("lp-reveal", "is-visible");
        element.style.removeProperty("--lp-reveal-delay");
      });
    };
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


  const unreadCount = enquiries.filter((item) => item.unread).length;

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
          <p className="lp-eyebrow"><span aria-hidden="true">✦</span> THE WEBSITE WORKSPACE FOR WHAT’S NEXT</p>
          <h1>Make your idea<br/><span>impossible to miss.</span></h1>
          <p className="lp-hero-description">From a first portfolio to a growing business, build a website that feels like yours. Start with a template, shape every detail, and publish when you’re ready.</p>
          <div className="lp-hero-actions"><Link className="lp-button lp-button-primary" href="/login?next=%2Ftemplates&message=google-only-signup">Create your free website <span aria-hidden="true">→</span></Link><a className="lp-button lp-button-secondary" href="#demo">Try live demo <span aria-hidden="true">↓</span></a></div>
          <div className="lp-trust-row"><span>✓ Free to build and edit</span><span>✓ One free 24-hour trial per eligible template; no payment method required</span><span>✓ One-time publishing payment</span><span>✓ No automatic renewal</span><span>✓ Saved drafts retained after expiry</span></div>
        </div>
        <div className="lp-hero-art" aria-label="Website and customer dashboard illustration">
          <div className="lp-art-window"><div className="lp-art-bar"><i/><i/><i/><span>YOUR WEBSITE · LIVE PREVIEW</span></div><div className="lp-art-site"><span className="lp-art-kicker">YOUR NEXT CHAPTER STARTS HERE</span><strong>Good ideas<br/>deserve a <em>great site.</em></strong><p>A home for your work, your story and what comes next.</p><span className="lp-art-link">EXPLORE YOUR POSSIBILITIES ↗</span></div></div>
          <div className="lp-art-float"><b>✓</b><span><strong>Made to be yours</strong><small>Customize as you go</small></span></div>
        </div>
      </section>


      <section className="lp-collection" aria-labelledby="lp-collection-title">
        <div className="lp-collection-intro"><p className="lp-eyebrow">ONE PLATFORM. MANY POSSIBILITIES.</p><h2 id="lp-collection-title">Whatever you’re building,<br/><em>start with a page.</em></h2><p>Choose a starting point that fits your idea. Make it yours from there.</p></div>
        <div className="lp-collection-list"><Link href="/templates"><span>01</span><strong>Business & services</strong><b>↗</b></Link><Link href="/templates"><span>02</span><strong>Portfolios & resumes</strong><b>↗</b></Link><Link href="/templates"><span>03</span><strong>Events & invitations</strong><b>↗</b></Link><Link href="/templates"><span>04</span><strong>Stores & catalogues</strong><b>↗</b></Link><Link href="/templates"><span>05</span><strong>Forms & registrations</strong><b>↗</b></Link></div>
      </section>

      <section className="lp-custom-fit" aria-labelledby="lp-custom-fit-title">
        <div className="lp-custom-fit-copy">
          <p className="lp-eyebrow">YOUR IDEA DOESN’T HAVE TO FIT A BOX</p>
          <h2 id="lp-custom-fit-title">Start with a template.<br/><em>Make it unmistakably yours.</em></h2>
          <p>Bring the details that make your website yours. Shape the content, choose the images, and make the experience fit the people you want to reach.</p>
          <Link className="lp-button lp-button-primary" href="/templates">Explore all templates <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="lp-custom-fit-board" aria-label="Examples of website content you can personalise">
          <div className="lp-custom-fit-board-top"><span>YOUR WEBSITE, YOUR WAY</span><span>01 — 03</span></div>
          <article><span>01</span><div><strong>Your story</strong><p>Introduce your work, business, or idea in your own words.</p></div><b aria-hidden="true">↗</b></article>
          <article><span>02</span><div><strong>Your visual identity</strong><p>Bring in the images, colours, and details that feel like you.</p></div><b aria-hidden="true">↗</b></article>
          <article><span>03</span><div><strong>Your next step</strong><p>Give visitors a clear way to explore, connect, or enquire.</p></div><b aria-hidden="true">↗</b></article>
          <div className="lp-custom-fit-foot"><span>BUILT AROUND WHAT MATTERS TO YOU</span><span>BRINGMYWEB®</span></div>
        </div>
      </section>

      <section className="lp-demo-section" id="demo">
        <div className="lp-section-heading"><p className="lp-eyebrow">SEE HOW IT WORKS</p><h2>From first visit to a new enquiry.</h2><p>Try the sample form. Your entries stay in this interactive preview only.</p></div>
        <div className="lp-demo-card">
          <div className="lp-demo-top"><span><i/> Interactive preview · ClassLink admissions</span></div>
          <div className="lp-demo-grid">
            <section className="lp-demo-panel"><div className="lp-panel-label">1. YOUR SAMPLE WEBSITE</div><div className="lp-browser"><div className="lp-browser-bar"><span>● ● ●</span><b>⌑ {currentScenario.url}</b></div><form className="lp-enquiry-form" onSubmit={sendEnquiry}><h3>{currentScenario.title}</h3><p>A visitor fills out your sample website form.</p><label htmlFor="lp-name">Full name</label><input id="lp-name" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)}/><label htmlFor="lp-phone">Phone number</label><input id="lp-phone" required maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)}/><label htmlFor="lp-message">Message</label><textarea id="lp-message" required maxLength={1000} rows={3} value={message} onChange={(event) => setMessage(event.target.value)}/><button className="lp-button lp-button-primary" type="submit">Send sample enquiry →</button></form></div></section>
            <div className="lp-transfer" aria-hidden="true"><span>✉</span><small>DEMO SYNC</small></div>
            <section className="lp-demo-panel"><div className="lp-panel-label">2. SAMPLE DASHBOARD <span>● Preview only</span></div><div className="lp-dashboard"><div className="lp-dashboard-head"><div><strong>BringMyWeb workspace</strong><small>Example enquiry dashboard</small></div><button type="button" onClick={markRead} aria-label="Mark all sample enquiries as read">♧ <span>{unreadCount || ""}</span></button></div><div className="lp-kpis"><div><small>Websites</small><b>01</b></div><div><small>New enquiries</small><b>{String(unreadCount).padStart(2, "0")}</b></div><div><small>Total enquiries</small><b>{String(enquiries.length).padStart(2, "0")}</b></div></div><div className="lp-feed-heading"><strong>Latest sample enquiries</strong><button type="button" onClick={markRead}>Mark all as read</button></div><div className="lp-feed" aria-live="polite">{enquiries.map((item) => <article className="lp-enquiry-card" key={item.id}><div className="lp-enquiry-meta"><strong>{item.name}</strong>{item.unread ? <span>New</span> : null}</div><small>{item.phone} · {item.time}</small><p>{item.message}</p></article>)}</div>{notice ? <p className="lp-demo-notice" role="status">{notice}</p> : null}</div></section>
          </div>
          <div className="lp-steps"><span><b>1</b> Customer visits your site</span><span><b>2</b> Fills your enquiry form</span><span><b>3</b> Details reach your site dashboard</span></div>
        </div>
      </section>


      <section className="lp-process" aria-labelledby="lp-process-title"><div className="lp-process-heading"><p className="lp-eyebrow">A SIMPLE WAY FORWARD</p><h2 id="lp-process-title">Three steps.<br/><em>Your own corner of the web.</em></h2></div><div className="lp-process-steps"><article><span>01 / CHOOSE</span><h3>Find your starting point.</h3><p>Explore templates made for different goals and pick the one that feels right.</p></article><article><span>02 / MAKE IT YOURS</span><h3>Bring your ideas in.</h3><p>Change the words, images and details with an approachable visual editor.</p></article><article><span>03 / GO LIVE</span><h3>Share it with the world.</h3><p>Preview your work, choose when to publish and share one simple link.</p></article></div></section>

      <section className="lp-why" id="why-us"><div className="lp-section-heading"><p className="lp-eyebrow">WHY BRINGMYWEB?</p><h2>More than just a website.</h2><p>A clear website-building experience with tools to manage your work.</p></div>
        <div className="lp-feature-grid"><article className="lp-feature lp-feature-wide"><div><span className="lp-feature-icon">✉</span><h3>Know who is interested.</h3><p>Keep customer enquiries organized in one workspace, ready for follow-up. Connect your published website&apos;s enquiry workflow instead of relying on scattered messages.</p></div><div className="lp-lead-preview"><div><b>AM</b><span><strong>Arjun Mehta</strong><small>Course enquiry · Sample</small></span><i>New</i></div><div><b>PS</b><span><strong>Priya Sharma</strong><small>Pricing request · Sample</small></span><i>Read</i></div></div></article>
          <article className="lp-feature"><span className="lp-feature-icon">₹</span><h3>Create first. Pay later.</h3><p>Build, customize, save and preview your website before paying. Publishing plans are one-time purchases; nothing renews automatically.</p><div className="lp-price-pills"><b>Free to build</b><span>→</span><b>Choose when to publish</b></div></article>
          <article className="lp-feature" id="easy-editing"><span className="lp-feature-icon">✎</span><h3>Edit it yourself.</h3><p>Update text, images, and details in the visual editor—without needing to code.</p><div className="lp-editor-mock"><span>B　I　 Heading</span><strong>Weekend Batch — Starts ₹2,499</strong></div></article>
        </div>
      </section>


      <section className="lp-faq" aria-labelledby="lp-faq-title"><div><p className="lp-eyebrow">GOOD TO KNOW</p><h2 id="lp-faq-title">A few things,<br/><em>made clear.</em></h2><p>Everything you need to get started, without the guesswork.</p></div><div className="lp-faq-list"><details><summary>Can I build before paying?</summary><p>Yes. You can create, edit, save and preview eligible templates before choosing to publish.</p></details><details><summary>Do plans renew automatically?</summary><p>No. Publishing uses a one-time payment. There is no automatic renewal.</p></details><details><summary>Do I need to know how to code?</summary><p>No. BringMyWeb is designed to help you customise your website visually.</p></details><details><summary>Can I change my website later?</summary><p>You can return to your saved work and continue editing within the available product rules.</p></details></div></section>

      <section className="lp-bottom-cta"><div><p className="lp-eyebrow">YOUR NEXT STEP</p><h2>Create your website at your own pace.</h2><p>Start with a template, make it yours, and build at your own pace.</p><Link className="lp-button lp-button-primary" href="/login?next=%2Ftemplates&message=google-only-signup">Create your free website →</Link></div></section>
      <footer className="lp-footer" id="footer"><Brand/><span>© {new Date().getFullYear()} BringMyWeb. Build something meaningful.</span><nav aria-label="Footer navigation"><Link href="/affiliate">Become a partner</Link><Link href="/templates">Templates</Link><Link href="/login">Sign in</Link><span>Support contact details will be published before paid checkout opens.</span></nav></footer>
    </main>
  );
}
