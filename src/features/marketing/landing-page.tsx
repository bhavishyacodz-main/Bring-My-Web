"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const nav = [
  ["Templates", "/templates"],
  ["How it works", "#process"],
  ["Features", "#features"],
  ["Pricing", "/pricing"],
];

const categories = [
  { number: "01", title: "Business websites", detail: "A confident home for your business and services.", tag: "BUSINESS" },
  { number: "02", title: "Portfolios & resumes", detail: "Put your work, experience and story in focus.", tag: "PERSONAL" },
  { number: "03", title: "Events & invitations", detail: "Bring people together around something special.", tag: "EVENTS" },
  { number: "04", title: "Catalogues & menus", detail: "Present products and offerings beautifully.", tag: "COMMERCE" },
  { number: "05", title: "Forms & registrations", detail: "Make it simple for people to take the next step.", tag: "FORMS" },
];

const steps = [
  { number: "01", title: "Choose a starting point", detail: "Explore templates and pick the one that feels right for your idea." },
  { number: "02", title: "Make it your own", detail: "Edit the content, images and details in the visual editor." },
  { number: "03", title: "Publish when ready", detail: "Preview your work, choose when to publish and share your link." },
];

const faqs = [
  ["Can I build my website before paying?", "Yes. You can create, edit, save and preview eligible templates before choosing to publish."],
  ["Do I need coding experience?", "No. BringMyWeb is designed around visual editing, so you can shape your site without writing code."],
  ["Can I change my website later?", "You can return to your saved work and continue editing within the available product rules."],
  ["Do publishing plans renew automatically?", "No. Publishing uses a one-time payment. There is no automatic renewal."],
];

function Brand() {
  return <Link href="/" className="sin-brand" aria-label="BringMyWeb home"><span className="sin-brand-mark">B</span>bringmyweb<span className="sin-brand-period">.</span></Link>;
}

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const nodes = document.querySelectorAll<HTMLElement>(".sin-reveal");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("sin-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <main className="sin-page">
      <header className={`sin-header ${scrolled ? "sin-header-scrolled" : ""}`}>
        <div className="sin-nav">
          <Brand />
          <nav className={menuOpen ? "sin-nav-links sin-nav-open" : "sin-nav-links"} aria-label="Main navigation">
            {nav.map(([label, href]) => href.startsWith("#") ? <a key={label} href={href} onClick={() => setMenuOpen(false)}>{label}</a> : <Link key={label} href={href} onClick={() => setMenuOpen(false)}>{label}</Link>)}
            <Link className="sin-mobile-cta" href="/login?next=%2Ftemplates">Start building ↗</Link>
          </nav>
          <div className="sin-nav-right"><Link href="/login" className="sin-login">Sign in</Link><Link href="/login?next=%2Ftemplates" className="sin-nav-cta">Start building <span>↗</span></Link><button className="sin-menu-button" type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span/><span/></button></div>
        </div>
      </header>

      <section className="sin-hero">
        <div className="sin-hero-copy">
          <p className="sin-kicker sin-reveal"><span/> A BETTER WAY TO BRING IDEAS ONLINE</p>
          <h1 className="sin-reveal">Your idea.<br/><em>Your website.</em><br/>Your way.</h1>
          <p className="sin-hero-text sin-reveal">A thoughtful place to create, customise and publish a website that feels like yours. Start with a template. Make it mean something.</p>
          <div className="sin-hero-actions sin-reveal"><Link href="/login?next=%2Ftemplates" className="sin-button sin-button-dark">Create your website <span>↗</span></Link><Link href="/templates" className="sin-text-link">Explore templates <span>→</span></Link></div>
          <div className="sin-hero-note sin-reveal"><span className="sin-note-mark">✳</span><span>Start creating for free.<br/><b>Publish when you’re ready.</b></span></div>
        </div>
        <div className="sin-hero-visual sin-reveal">
          <div className="sin-orbit sin-orbit-one"/><div className="sin-orbit sin-orbit-two"/>
          <div className="sin-preview-card">
            <div className="sin-preview-top"><span className="sin-window-dots"><i/><i/><i/></span><span>YOUR NEXT CHAPTER</span><span>↗</span></div>
            <div className="sin-preview-body"><div className="sin-preview-nav"><b>STUDIO / 01</b><span>ABOUT　 WORK　 CONTACT</span></div><div className="sin-preview-content"><span>INDEPENDENT CREATIVE</span><strong>Make room<br/>for <i>good</i><br/>things.</strong><p>A little space on the internet to call your own.</p><span className="sin-preview-underline">DISCOVER MORE ↗</span></div><div className="sin-preview-foot"><span>DESIGNED WITH INTENTION</span><span>© 2027</span></div></div>
          </div>
          <div className="sin-floating-label"><span>✳</span><div><b>Made by you.</b><small>Ready for the world.</small></div></div>
          <div className="sin-visual-index">01 <i/> 04</div>
        </div>
      </section>

      <section className="sin-proof-strip"><span>ONE SPACE TO MAKE IT HAPPEN</span><div><b>01</b> Choose <i/> <b>02</b> Customise <i/> <b>03</b> Publish</div></section>

      <section className="sin-categories sin-section" id="templates">
        <div className="sin-section-intro sin-reveal"><p className="sin-kicker"><span/> FIND YOUR STARTING POINT</p><h2>Different ideas.<br/><em>One place to begin.</em></h2><p>Whatever you have in mind, there’s a way to bring it online.</p><Link href="/templates" className="sin-text-link">View all templates <span>↗</span></Link></div>
        <div className="sin-category-list">{categories.map((item) => <Link href="/templates" className="sin-category-row sin-reveal" key={item.number}><span className="sin-category-number">{item.number}</span><div><small>{item.tag}</small><h3>{item.title}</h3><p>{item.detail}</p></div><span className="sin-category-arrow">↗</span></Link>)}</div>
      </section>

      <section className="sin-feature-story">
        <div className="sin-story-art sin-reveal"><div className="sin-story-sheet"><span>THE DETAILS MATTER</span><div className="sin-story-shapes"><i/><i/><i/></div><strong>Make it<br/><em>yours.</em></strong><small>YOUR SPACE ON THE WEB — 2027</small></div><div className="sin-story-stamp">BUILT AROUND<br/>YOUR IDEA</div></div>
        <div className="sin-story-copy sin-reveal"><p className="sin-kicker"><span/> NOT JUST ANOTHER TEMPLATE</p><h2>A starting point<br/>is just that.<br/><em>A beginning.</em></h2><p>Bring your own voice, your own images and the details that make your work different. Shape the experience around what you want people to see, feel and do.</p><Link href="/templates" className="sin-button sin-button-outline">Find your template <span>↗</span></Link></div>
      </section>

      <section className="sin-process sin-section" id="process"><div className="sin-process-heading sin-reveal"><div><p className="sin-kicker"><span/> SIMPLE BY DESIGN</p><h2>From idea<br/>to <em>out there.</em></h2></div><p>No complicated starting line. Just a clear path from the first edit to a website you’re proud to share.</p></div><div className="sin-process-grid">{steps.map((step) => <article className="sin-process-step sin-reveal" key={step.number}><span className="sin-step-number">{step.number}</span><div className="sin-step-line"/><h3>{step.title}</h3><p>{step.detail}</p></article>)}</div></section>

      <section className="sin-feature-band" id="features"><div className="sin-band-heading sin-reveal"><p className="sin-kicker"><span/> THE GOOD PART</p><h2>Everything you need<br/>to make it <em>real.</em></h2></div><div className="sin-feature-grid"><article className="sin-feature-card sin-feature-large sin-reveal"><span className="sin-feature-symbol">✳</span><small>01 — CREATE</small><h3>A canvas for<br/>your ideas.</h3><p>Start with a template made for your kind of project, then shape the content around your vision.</p><div className="sin-mini-browser"><span>● ● ●</span><b>your-website.bringmyweb.in</b><i>↗</i></div></article><article className="sin-feature-card sin-reveal"><span className="sin-feature-symbol">↗</span><small>02 — CUSTOMISE</small><h3>Details that<br/>feel like you.</h3><p>Change the words, imagery and details with a visual editing experience.</p><div className="sin-type-sample">Aa <i>Make it yours.</i></div></article><article className="sin-feature-card sin-reveal"><span className="sin-feature-symbol">◎</span><small>03 — SHARE</small><h3>Ready when<br/>you are.</h3><p>Preview your work, choose when to publish and give people one simple link.</p><div className="sin-link-sample">bringmyweb.in <span>↗</span></div></article></div></section>

      <section className="sin-faq sin-section"><div className="sin-faq-intro sin-reveal"><p className="sin-kicker"><span/> THE PRACTICAL DETAILS</p><h2>Good to<br/><em>know.</em></h2><p>A few answers before you get started.</p></div><div className="sin-faq-list">{faqs.map(([question, answer], index) => <div className={`sin-faq-item sin-reveal ${activeFaq === index ? "sin-faq-active" : ""}`} key={question}><button type="button" aria-expanded={activeFaq === index} onClick={() => setActiveFaq(activeFaq === index ? null : index)}><span>{question}</span><i>{activeFaq === index ? "−" : "+"}</i></button>{activeFaq === index && <p>{answer}</p>}</div>)}</div></section>

      <section className="sin-final-cta"><div className="sin-cta-inner sin-reveal"><p className="sin-kicker"><span/> YOUR IDEA DESERVES A PLACE</p><h2>Make something<br/><em>worth sharing.</em></h2><p>Start with what you have. See where you can take it.</p><Link href="/login?next=%2Ftemplates" className="sin-button sin-button-light">Start building <span>↗</span></Link><span className="sin-cta-orbit"/></div></section>
      <footer className="sin-footer"><Brand/><span>Make your mark on the internet. © {new Date().getFullYear()} BringMyWeb.</span><nav><Link href="/templates">Templates</Link><Link href="/pricing">Pricing</Link><Link href="/affiliate">Partners</Link><Link href="/login">Sign in</Link></nav></footer>
    </main>
  );
}
