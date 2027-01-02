"use client";

import Link from "next/link";
import { designFor, documentFor } from "@/features/templates/instant/model";
import TemplatePreviewFrame from "@/features/templates/template-preview-frame";
import { ArrowUpRight, CalendarDays, ClipboardList, Gift, GraduationCap, Store, MessageSquare, Moon, Sun, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

type Enquiry = { id: number; name: string; phone: string; message: string; unread: boolean; time: string };

const initialEnquiries: Enquiry[] = [
  { id: 1, name: "Example visitor", phone: "Demo number", message: "Could you share the course details and batch timings?", unread: true, time: "Sample entry" },
];

const previews = [
  { id: "birthday", tab: "Birthday", label: "A little celebration", title: <>A day made<br /><em>for you.</em></>, copy: "A personal page for a moment worth remembering.", action: "Explore birthday designs", category: "celebrations", className: "birthday" },
  { id: "invitation", tab: "Invitation", label: "You are invited", title: <>Save the<br /><em>date.</em></>, copy: "Share the details and let guests respond in one place.", action: "Explore invitations", category: "invitations", className: "invitation" },
  { id: "registration", tab: "Registration", label: "Make it happen", title: <>Your next<br /><em>starts here.</em></>, copy: "Collect registrations with a simple, clear form.", action: "Browse registration pages", category: "registration", className: "registration" },
] as const;

function Brand() {
  return <Link className="lp2-brand" href="/" aria-label="BringMyWeb home"><span className="lp2-brand-mark" aria-hidden="true">b.</span><span>BringMyWeb</span></Link>;
}

export function LandingPage() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent | FocusEvent) => {
      if (!header.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    const desktop = window.matchMedia("(min-width: 701px)");
    const close = () => setMenuOpen(false);
    desktop.addEventListener("change", close);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      desktop.removeEventListener("change", close);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [menuOpen]);

  const [activePreview, setActivePreview] = useState(0);
  const [name, setName] = useState("Example visitor");
  const [phone, setPhone] = useState("00000 00000");
  const [message, setMessage] = useState("Could you share the course details and batch timings?");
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
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#000000" : "#ffffff");
    try {
      window.localStorage.setItem("bmw-theme", next);
      try { window.sessionStorage.removeItem("bmw-theme-fallback"); } catch { /* Optional fallback only. */ }
    } catch {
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
    setNotice("Sample enquiry added to this private preview.");
  }

  function markRead() {
    setEnquiries((current) => current.map((item) => ({ ...item, unread: false })));
    setNotice("Sample inbox marked as read.");
  }

  function movePreview(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % previews.length;
    if (event.key === "ArrowLeft") next = (index - 1 + previews.length) % previews.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = previews.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActivePreview(next);
    document.getElementById("lp2-preview-tab-" + previews[next].id)?.focus();
  }

  const selectedPreview = previews[activePreview];
  const featuredDesign = designFor(["birthday-surprise", "digital-invitation", "smart-registration"][activePreview]);
  const showcase = useMemo(() => featuredDesign
    ? <TemplatePreviewFrame templateId={featuredDesign.id} document={documentFor(featuredDesign, true)} compact />
    : null, [featuredDesign]);
  const [purpose, setPurpose] = useState("");

  return (
    <main className="lp-shell lp2">
      <header ref={header} className="lp2-header">
        <div className="lp2-nav-wrap">
          <Brand />
          <nav className={"lp2-nav-links " + (menuOpen ? "is-open" : "")} id="lp2-navigation" aria-label="Main navigation">
            <Link href="/templates" onClick={() => setMenuOpen(false)}>Templates</Link>
            <Link href="/pricing" onClick={() => setMenuOpen(false)}>Pricing</Link>
            <Link href="/affiliate" onClick={() => setMenuOpen(false)}>Affiliate</Link>
          </nav>
          <div className="lp2-nav-actions">
            <button className="lp2-theme-toggle" type="button" onClick={changeTheme}
              aria-label={"Switch to " + (theme === "light" ? "dark" : "light") + " mode"} aria-pressed={theme === "dark"}>
              <span aria-hidden="true">{theme === "light" ? <Moon size={18}/> : <Sun size={18}/>}</span><span>{theme === "light" ? "Dark" : "Light"}</span>
            </button>
            <Link className="lp2-signin" href="/login">Sign in <ArrowUpRight size={16} aria-hidden="true" /></Link>
            <button ref={menuButton} className="lp2-menu-toggle" type="button" aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-controls="lp2-navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
              <span /><span /><span />
            </button>
          </div>
        </div>
      </header>

      <section className="lp2-hero" aria-labelledby="lp2-hero-title">
        <div className="lp2-hero-copy">
          <h1 id="lp2-hero-title">Make a website for the <em>moment.</em></h1>
        </div>
        <div className="bm-hero-start">
          <p className="lp2-hero-description">Send a birthday surprise, collect event sign-ups or share your shop’s catalogue. Pick a design, change the details and publish one link.</p>
          <div className="lp2-hero-actions">
            <Link className="lp2-button lp2-button-primary" href="/templates">Choose a template <ArrowUpRight size={17} aria-hidden="true" /></Link>
            <a className="lp2-button lp2-button-secondary" href="#demo">Try live demo <span aria-hidden="true">↓</span></a>
          </div>
          <p className="lp2-hero-note">Edit and preview for free. See the price before you publish.</p>
        </div>

        <div className="lp2-showcase" aria-label="Website design previews">
          <div className="lp2-preview-stage lp3-stage">
            <div key={selectedPreview.id} className="bm-showcase-copy">
              <h2>{selectedPreview.label}</h2>
              <p>{selectedPreview.copy}</p>
              <Link className="lp3-design-link" href={"/templates?category=" + selectedPreview.category}>{selectedPreview.action} <ArrowUpRight size={17} aria-hidden="true"/></Link>
            </div>

            <div className="lp3-browser" id="lp2-preview-panel" role="tabpanel" aria-labelledby={"lp2-preview-tab-" + selectedPreview.id}>
              <div className="lp3-browser-bar"><span aria-hidden="true">● ● ●</span><strong>{featuredDesign?.name ?? selectedPreview.tab}</strong><span>Preview</span></div>
              <div className="lp3-render" key={selectedPreview.id}>
                {showcase ?? <div className="lp3-fallback">{selectedPreview.title}</div>}

              </div>
            </div>
          </div>
          <div className="lp2-preview-controls">
            <div className="lp2-preview-tabs" role="tablist" aria-label="Choose a website preview">
              {previews.map((preview, index) => (
                <button key={preview.id} type="button" role="tab" id={"lp2-preview-tab-" + preview.id}
                  aria-selected={activePreview === index} aria-controls="lp2-preview-panel"
                  tabIndex={activePreview === index ? 0 : -1} onClick={() => setActivePreview(index)} onKeyDown={(event) => movePreview(event, index)}>
                  {preview.tab}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="lp2-use-cases" id="use-cases" aria-labelledby="lp2-use-cases-title">
        <div className="lp2-section-heading">
          
          <h2 id="lp2-use-cases-title">What are you <em>making?</em></h2>
          <p>Find a design for your occasion or business.</p>
        </div>
        <form className="lp3-purpose" action="/templates" method="get" role="search">
          <Search size={20} aria-hidden="true"/><input aria-label="Find a website by purpose" name="q" value={purpose} onChange={event => setPurpose(event.target.value)} placeholder="Try birthday, invitation or registration" maxLength={80}/>
          <button type="submit">Find templates <ArrowUpRight size={16} aria-hidden="true"/></button>
        </form>
        <div className="lp2-use-grid">
          <Link className="lp2-use-card lp2-use-card--warm" href="/templates?category=celebrations"><span className="lp3-purpose-icon"><Gift size={24} strokeWidth={1.7} aria-hidden="true"/></span><strong>Birthday surprises</strong><small>A page made around someone special.</small><b aria-hidden="true"><ArrowUpRight size={18}/></b></Link>
          <Link className="lp2-use-card lp2-use-card--paper" href="/templates?category=invitations"><span className="lp3-purpose-icon"><CalendarDays size={24} strokeWidth={1.7} aria-hidden="true"/></span><strong>Invitations &amp; RSVP</strong><small>Share the plan and hear who’s coming.</small><b aria-hidden="true"><ArrowUpRight size={18}/></b></Link>
          <Link className="lp2-use-card lp2-use-card--lilac" href="/templates?category=registration"><span className="lp3-purpose-icon"><ClipboardList size={24} strokeWidth={1.7} aria-hidden="true"/></span><strong>Registration pages</strong><small>Collect sign-ups in one place.</small><b aria-hidden="true"><ArrowUpRight size={18}/></b></Link>
          <Link className="lp2-use-card lp2-use-card--sage" href="/templates?category=education"><span className="lp3-purpose-icon"><GraduationCap size={24} strokeWidth={1.7} aria-hidden="true"/></span><strong>Tuition &amp; coaching</strong><small>Show courses, batches and details.</small><b aria-hidden="true"><ArrowUpRight size={18}/></b></Link>
          <Link className="lp2-use-card lp2-use-card--blue" href="/templates?category=shops"><span className="lp3-purpose-icon"><Store size={24} strokeWidth={1.7} aria-hidden="true"/></span><strong>Product catalogues</strong><small>Put your products in a shareable place.</small><b aria-hidden="true"><ArrowUpRight size={18}/></b></Link>
          <Link className="lp2-use-card lp2-use-card--rose" href="/templates?category=services"><span className="lp3-purpose-icon"><MessageSquare size={24} strokeWidth={1.7} aria-hidden="true"/></span><strong>Services &amp; enquiries</strong><small>Help people understand what you offer.</small><b aria-hidden="true"><ArrowUpRight size={18}/></b></Link>
        </div>
      </section>

      <section className="lp2-demo" id="demo" aria-labelledby="lp2-demo-title">
        <div className="lp2-section-heading">
          <p className="lp2-eyebrow">TRY A PRIVATE SAMPLE</p>
          <h2 id="lp2-demo-title">See where your responses go.</h2>
          <p>Send a sample form and watch this preview inbox update. Nothing is sent or saved outside this page.</p>
        </div>
        <div className="lp2-demo-card">
          <div className="lp2-demo-heading"><span className="lp2-live-dot" /> Interactive example <span className="lp2-sample-label">Sample data only</span></div>
          <div className="lp2-demo-grid">
            <section className="lp2-demo-panel" aria-labelledby="lp2-form-title">
              <div className="lp2-panel-kicker">01 / VISITOR VIEW</div>
              <div className="lp2-sample-browser">
                <div className="lp2-browser-bar"><span>● ● ●</span><small>Example website</small></div>
                <form className="lp2-enquiry-form" onSubmit={sendEnquiry}>
                  <span className="lp2-form-tag">CLASSLINK · SAMPLE SITE</span>
                  <h3 id="lp2-form-title">Ask about a course</h3>
                  <p>This example stays in your browser preview.</p>
                  <label htmlFor="lp2-name">Your name</label>
                  <input id="lp2-name" autoComplete="off" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
                  <label htmlFor="lp2-phone">Phone number (sample)</label>
                  <input id="lp2-phone" type="tel" autoComplete="off" required maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} />
                  <label htmlFor="lp2-message">What would you like to know?</label>
                  <textarea id="lp2-message" required maxLength={1000} rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
                  <button className="lp2-button lp2-button-primary" type="submit">Add sample enquiry <span aria-hidden="true">→</span></button>
                </form>
              </div>
            </section>
            <div className="lp2-demo-arrow" aria-hidden="true"><span>→</span><small>LOCAL DEMO</small></div>
            <section className="lp2-demo-panel" aria-labelledby="lp2-inbox-title">
              <div className="lp2-panel-kicker">02 / OWNER VIEW</div>
              <div className="lp2-inbox">
                <div className="lp2-inbox-head"><div><span className="lp2-inbox-overline">YOUR EXAMPLE WORKSPACE</span><h3 id="lp2-inbox-title">Sample inbox</h3></div><span className="lp2-inbox-count">{unreadCount} new</span></div>
                <div className="lp2-inbox-stats"><div><small>Websites</small><strong>01</strong></div><div><small>New</small><strong>{String(unreadCount).padStart(2, "0")}</strong></div><div><small>All</small><strong>{String(enquiries.length).padStart(2, "0")}</strong></div></div>
                <div className="lp2-inbox-list-head"><strong>Recent sample enquiries</strong><button type="button" onClick={markRead}>Mark all read</button></div>
                <div className="lp2-inbox-list" aria-live="polite">
                  {enquiries.map((item) => (
                    <article className="lp2-inbox-item" key={item.id}>
                      <div><strong>{item.name}</strong>{item.unread ? <span>New</span> : null}</div>
                      <small>{item.phone} · {item.time}</small>
                      <p>{item.message}</p>
                    </article>
                  ))}
                </div>
                {notice ? <p className="lp2-demo-notice" role="status">{notice}</p> : null}
              </div>
            </section>
          </div>
          <p className="lp2-privacy-note">Sample only — no message, phone number or form entry leaves this preview.</p>
        </div>
      </section>

      <section className="lp2-steps" aria-labelledby="lp2-steps-title">
        <div className="lp2-section-heading">
          
          <h2 id="lp2-steps-title">Choose. <em>Personalize. Publish.</em></h2>
        </div>
        <div className="lp2-step-grid">
          <article><span>01</span><h3>Choose</h3><p>Start with a ready-made design that fits the moment or work you have in mind.</p></article>
          <article><span>02</span><h3>Personalize</h3><p>Change the words, pictures and details in the visual editor. Preview as you go.</p></article>
          <article><span>03</span><h3>Publish</h3><p>Review the available publishing options and share your link when you’re ready.</p></article>
        </div>
      </section>

      <section className="lp2-commercial" id="publishing" aria-labelledby="lp2-commercial-title">
        <div className="lp2-commercial-copy">
          
          <h2 id="lp2-commercial-title">Make it first. <em>Publish when ready.</em></h2>
          <p>Creating, editing and previewing are free. Publishing access is a separate, one-time purchase for the period shown at checkout.</p>
          <Link className="lp2-button lp2-button-primary" href="/pricing">See publishing plans <ArrowUpRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className="lp2-terms-list">
          <div><span>01</span><p><strong>Free editing</strong><small>Keep working on your saved website without a publishing payment.</small></p></div>
          <div><span>02</span><p><strong>Fixed publishing period</strong><small>Your selected duration and amount are shown before you confirm.</small></p></div>
          <div><span>03</span><p><strong>No automatic renewal</strong><small>Plans are one-time purchases. Nothing renews or charges automatically.</small></p></div>
          <div><span>04</span><p><strong>When access expires</strong><small>Your saved website remains in your account. Public access pauses until publishing access is restored.</small></p></div>
          <p className="lp2-terms-footnote">Eligible accounts may have a 24-hour trial on supported templates. Trial eligibility and timing vary; see the full terms before publishing.</p>
        </div>
      </section>

      <section className="lp2-faq" id="faq" aria-labelledby="lp2-faq-title">
        <div className="lp2-section-heading"><h2 id="lp2-faq-title">A few clear answers.</h2></div>
        <div className="lp2-faq-list">
          <details><summary>Do I have to pay to create or edit a website?</summary><p>No. Creating, editing and previewing are free. Publishing access is purchased separately, unless your website has eligible trial or complimentary access.</p></details>
          <details><summary>Will my website renew or charge me automatically?</summary><p>No. Publishing plans are one-time purchases for the fixed period shown. They do not renew automatically.</p></details>
          <details><summary>What happens when publishing access expires?</summary><p>Your saved website remains in your account for editing. Public access pauses until eligible publishing access is restored.</p></details>
          <details><summary>Can I see the price before I publish?</summary><p>Yes. Available template-specific publishing plans, durations and amounts are shown for review before payment.</p></details>
        </div>
        <Link className="lp2-text-link" href="/pricing">Read full publishing terms and plans <span aria-hidden="true">→</span></Link>
      </section>

      <section className="lp2-final-cta">
        
        <h2>Which design <em>fits your idea?</em></h2>
        <p>Find a design and make a first version. You can decide when to share it.</p>
        <Link className="lp2-button lp2-button-primary" href="/templates">Choose a template <ArrowUpRight size={17} aria-hidden="true" /></Link>
      </section>

      <footer className="lp2-footer" id="footer">
        <Brand />
        <p>Make something worth sharing.</p>
        <nav aria-label="Footer navigation">
          <Link href="/templates">Templates</Link><Link href="/pricing">Pricing</Link><Link href="/affiliate">Affiliate</Link><Link href="/support">Help &amp; support</Link><Link href="/login">Sign in</Link>
        </nav>
        <small>© {new Date().getFullYear()} BringMyWeb</small>
      </footer>
    </main>
  );
}
