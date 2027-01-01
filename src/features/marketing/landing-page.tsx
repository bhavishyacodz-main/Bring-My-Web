"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const nav = [
  ["Overview", "#overview"],
  ["Templates", "#templates"],
  ["How it works", "#process"],
  ["Features", "#features"],
  ["Pricing", "/pricing"],
];

const templateTypes = [
  { number: "01", title: "Business websites", tag: "BUSINESS", detail: "Introduce your business, explain what you do and give visitors a clear next step.", tone: "blue" },
  { number: "02", title: "Portfolios & resumes", tag: "PERSONAL", detail: "Put your work, experience and point of view in one polished place.", tone: "violet" },
  { number: "03", title: "Events & invitations", tag: "EVENTS", detail: "Share the details, build excitement and make it easy to respond.", tone: "orange" },
  { number: "04", title: "Catalogues & menus", tag: "SHOWCASE", detail: "Present products, services or menus in a clear, browsable format.", tone: "green" },
  { number: "05", title: "Forms & registrations", tag: "COLLECT", detail: "Gather the information you need with a focused online experience.", tone: "pink" },
];

const steps = [
  { number: "01", title: "Choose your foundation", detail: "Explore the template collection and pick a starting point that matches your goal." },
  { number: "02", title: "Make it yours", detail: "Use the visual editor to shape the content and details around your idea." },
  { number: "03", title: "Preview and publish", detail: "Review your site, choose when to publish and share it with the world." },
];

const faqs = [
  ["Can I start creating before I publish?", "Yes. You can explore templates, work on your site and preview it before choosing to publish."],
  ["Do I need coding experience?", "No. BringMyWeb is designed to let you customise your website through a visual editing experience."],
  ["Can I edit my website after creating it?", "You can return to your saved work and continue editing within the features available to your template and account."],
  ["Where can I see the available plans?", "Visit the pricing page for the current plan details and publishing options."],
  ["What can I create with BringMyWeb?", "You can start with templates for business websites, portfolios, resumes, events, invitations, catalogues, menus and forms."],
];

function Brand() {
  return <Link href="/" className="ony-brand" aria-label="BringMyWeb home"><span className="ony-brand-mark">B</span><span>bringmyweb<span className="ony-brand-dot">.</span></span></Link>;
}

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 20);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const nodes = document.querySelectorAll<HTMLElement>(".ony-reveal");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("ony-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -30px 0px" });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <main className="ony-page" id="overview">
      <header className={`ony-header ${scrolled ? "ony-header-scrolled" : ""}`}>
        <div className="ony-nav">
          <Brand />
          <nav className={menuOpen ? "ony-nav-links ony-nav-open" : "ony-nav-links"} aria-label="Main navigation">
            {nav.map(([label, href]) => href.startsWith("#") ? <a key={label} href={href} onClick={() => setMenuOpen(false)}>{label}</a> : <Link key={label} href={href} onClick={() => setMenuOpen(false)}>{label}</Link>)}
            <Link className="ony-mobile-cta" href="/login?next=%2Ftemplates">Start building <span>↗</span></Link>
          </nav>
          <div className="ony-nav-actions">
            <Link href="/login" className="ony-login">Sign in</Link>
            <Link href="/login?next=%2Ftemplates" className="ony-nav-cta">Start for free <span>↗</span></Link>
            <button className="ony-menu-button" type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span/><span/></button>
          </div>
        </div>
      </header>

      <section className="ony-hero">
        <div className="ony-hero-copy">
          <div className="ony-eyebrow ony-reveal"><span className="ony-spark">✳</span> YOUR IDEAS, ONLINE — WITHOUT THE COMPLEXITY</div>
          <h1 className="ony-reveal">Your website.<br/><span>Built around</span><br/>your world.</h1>
          <p className="ony-hero-description ony-reveal">Create a website that feels like yours. Start with a thoughtful template, customise the details and put your idea out into the world.</p>
          <div className="ony-hero-actions ony-reveal">
            <Link href="/login?next=%2Ftemplates" className="ony-button ony-button-primary">Create your website <span>↗</span></Link>
            <Link href="/templates" className="ony-button ony-button-secondary">Explore templates <span>→</span></Link>
          </div>
          <div className="ony-hero-footnote ony-reveal"><span className="ony-footnote-icon">✓</span><span>Start with a template.<br/><b>Make it completely your own.</b></span></div>
        </div>

        <div className="ony-hero-art ony-reveal" aria-label="Illustration of a BringMyWeb website editor">
          <div className="ony-art-glow"/>
          <div className="ony-dashboard">
            <div className="ony-dashboard-top"><div className="ony-window-dots"><i/><i/><i/></div><span>BRINGMYWEB / STUDIO</span><span className="ony-live"><i/> LIVE PREVIEW</span></div>
            <div className="ony-dashboard-main">
              <aside className="ony-editor-rail"><b>B</b><span className="active">▦</span><span>◈</span><span>⌘</span><span>⚙</span></aside>
              <div className="ony-editor-canvas">
                <div className="ony-canvas-toolbar"><span>YOUR WEBSITE</span><span>Desktop　⌄</span></div>
                <div className="ony-site-preview">
                  <div className="ony-site-nav"><b>STUDIO NORTH</b><span>WORK　 ABOUT　 CONTACT</span><i>↗</i></div>
                  <div className="ony-site-hero"><small>INDEPENDENT CREATIVE STUDIO</small><strong>Ideas into<br/><em>experiences.</em></strong><p>A digital home for work that moves things forward.</p><span>EXPLORE THE STUDIO ↗</span></div>
                  <div className="ony-site-bottom"><span>SELECTED WORK / 2027</span><div><i/><i/><i/></div></div>
                </div>
              </div>
              <aside className="ony-editor-panel"><b>Design</b><small>TYPOGRAPHY</small><div className="ony-control-line"/><small>COLOURS</small><div className="ony-colour-dots"><i/><i/><i/><i/></div><small>LAYOUT</small><div className="ony-control-box"/><div className="ony-control-box short"/></aside>
            </div>
            <div className="ony-dashboard-bottom"><span>● All changes saved</span><span>Preview ↗</span></div>
          </div>
          <div className="ony-float-card ony-float-one"><span className="ony-float-icon">✳</span><div><b>Your style.</b><small>Your story.</small></div></div>
          <div className="ony-float-card ony-float-two"><span className="ony-check">✓</span><div><b>Ready to share</b><small>When you are.</small></div></div>
          <div className="ony-art-caption">A SPACE ON THE INTERNET THAT'S YOURS <span>✳</span></div>
        </div>
      </section>

      <section className="ony-trust-bar"><span>ONE PLACE FOR YOUR NEXT BIG IDEA</span><div><b>01</b> Choose <i/> <b>02</b> Customise <i/> <b>03</b> Publish</div></section>

      <section className="ony-section ony-about">
        <div className="ony-section-label ony-reveal"><span>01 / THE IDEA</span><i/></div>
        <div className="ony-about-grid">
          <h2 className="ony-reveal">The internet<br/>is your <em>canvas.</em></h2>
          <div className="ony-about-copy ony-reveal"><p>BringMyWeb makes it easier to turn what you have in mind into a website people can visit, explore and remember.</p><p>Whether you're building a brand, sharing your work or bringing people together, begin with a structure that helps you move forward.</p><Link href="/templates" className="ony-inline-link">Find your starting point <span>↗</span></Link></div>
        </div>
      </section>

      <section className="ony-template-section" id="templates">
        <div className="ony-section ony-template-inner">
          <div className="ony-section-heading ony-reveal"><div><div className="ony-eyebrow"><span className="ony-spark">✳</span> MADE FOR DIFFERENT DIRECTIONS</div><h2>One platform.<br/><em>Many possibilities.</em></h2></div><p>Start with a format that fits what you're creating, then make the experience your own.</p></div>
          <div className="ony-template-grid">{templateTypes.map((item) => <Link href="/templates" className={`ony-template-card ony-card-${item.tone} ony-reveal`} key={item.number}><div className="ony-template-card-top"><span>{item.number} / {item.tag}</span><b>↗</b></div><div className="ony-template-art"><div className="ony-art-window"><div className="ony-art-window-top"><i/><i/><i/></div><div className="ony-art-window-body"><span>{item.tag} / BRINGMYWEB</span><strong>{item.title}</strong><i/></div></div></div><h3>{item.title}</h3><p>{item.detail}</p><span className="ony-card-link">Explore templates <b>↗</b></span></Link>)}</div>
          <div className="ony-template-footer ony-reveal"><span>YOUR NEXT PROJECT STARTS HERE.</span><Link href="/templates" className="ony-button ony-button-dark">Browse all templates <span>↗</span></Link></div>
        </div>
      </section>

      <section className="ony-benefits ony-section" id="features">
        <div className="ony-section-label ony-reveal"><span>02 / WHY BRINGMYWEB</span><i/></div>
        <div className="ony-benefits-heading ony-reveal"><h2>Less setup.<br/><em>More making.</em></h2><p>Spend your energy on the idea itself. BringMyWeb gives you a clear way to shape, refine and share it.</p></div>
        <div className="ony-benefit-grid">
          <article className="ony-benefit-card ony-benefit-featured ony-reveal"><span className="ony-benefit-icon">✳</span><small>01 — START WITH STRUCTURE</small><h3>A strong first<br/>step, already made.</h3><p>Choose a template built around a specific kind of website, so you aren't staring at an empty page.</p><div className="ony-benefit-visual ony-visual-layout"><i/><i/><i/><b/></div></article>
          <article className="ony-benefit-card ony-reveal"><span className="ony-benefit-icon">⌘</span><small>02 — VISUAL EDITING</small><h3>Shape the<br/>details yourself.</h3><p>Customise your content and presentation with the visual editing experience.</p><div className="ony-benefit-visual ony-visual-type">Aa <em>Yours.</em></div></article>
          <article className="ony-benefit-card ony-reveal"><span className="ony-benefit-icon">↗</span><small>03 — YOUR PACE</small><h3>Preview before<br/>you put it out.</h3><p>Review your work and decide when you're ready to publish and share it.</p><div className="ony-benefit-visual ony-visual-share">bringmyweb.in <b>↗</b></div></article>
        </div>
      </section>

      <section className="ony-process-section" id="process"><div className="ony-section ony-process-inner">
        <div className="ony-process-heading ony-reveal"><div><div className="ony-eyebrow"><span className="ony-spark">✳</span> A CLEAR WAY FORWARD</div><h2>From first thought<br/>to <em>published.</em></h2></div><p>Three straightforward steps take you from an idea to a website you can share.</p></div>
        <div className="ony-process-grid">{steps.map((step) => <article className="ony-process-card ony-reveal" key={step.number}><div className="ony-process-number">{step.number}<span>↗</span></div><div className="ony-process-line"/><h3>{step.title}</h3><p>{step.detail}</p></article>)}</div>
      </div></section>

      <section className="ony-showcase ony-section">
        <div className="ony-showcase-visual ony-reveal"><div className="ony-showcase-paper"><div className="ony-showcase-paper-top"><span>BRINGMYWEB / YOUR WORK</span><span>2027</span></div><div className="ony-showcase-art-block"><span>MAKE A PLACE FOR</span><strong>What<br/><em>matters.</em></strong><i>✳</i></div><div className="ony-showcase-paper-bottom"><span>YOUR IDEA, YOUR EXPRESSION</span><span>01 — 03</span></div></div><div className="ony-showcase-sticker">BUILT<br/>BY YOU</div></div>
        <div className="ony-showcase-copy ony-reveal"><div className="ony-eyebrow"><span className="ony-spark">✳</span> NOT JUST A TEMPLATE</div><h2>A starting point<br/>is not the <em>finish line.</em></h2><p>Your voice, your images, your content and your choices are what make a website yours. Start with a foundation, then take it somewhere only you can.</p><Link href="/templates" className="ony-button ony-button-secondary">Make it yours <span>↗</span></Link></div>
      </section>

      <section className="ony-pricing-banner"><div className="ony-section ony-pricing-inner ony-reveal"><div><div className="ony-eyebrow"><span className="ony-spark">✳</span> SIMPLE NEXT STEP</div><h2>See what you<br/>can <em>create.</em></h2><p>Explore the templates and find the right place to begin. You can review available plans whenever you're ready.</p></div><div className="ony-pricing-actions"><Link href="/login?next=%2Ftemplates" className="ony-button ony-button-primary">Start building <span>↗</span></Link><Link href="/pricing" className="ony-inline-link">Explore pricing <span>→</span></Link></div></div></section>

      <section className="ony-section ony-faq-section"><div className="ony-section-label ony-reveal"><span>03 / QUESTIONS</span><i/></div><div className="ony-faq-layout"><div className="ony-faq-heading ony-reveal"><div className="ony-eyebrow"><span className="ony-spark">✳</span> THE DETAILS</div><h2>Good to<br/><em>know.</em></h2><p>A few answers to help you get started with confidence.</p><Link href="/templates" className="ony-inline-link">Explore templates <span>↗</span></Link></div><div className="ony-faq-list">{faqs.map(([question, answer], index) => <div className={`ony-faq-item ony-reveal ${activeFaq === index ? "ony-faq-active" : ""}`} key={question}><button type="button" aria-expanded={activeFaq === index} onClick={() => setActiveFaq(activeFaq === index ? null : index)}><span>{question}</span><i>{activeFaq === index ? "−" : "+"}</i></button>{activeFaq === index && <p>{answer}</p>}</div>)}</div></div></section>

      <section className="ony-final-cta"><div className="ony-final-inner ony-reveal"><div className="ony-final-orbit"/><div className="ony-eyebrow"><span className="ony-spark">✳</span> YOUR IDEA DESERVES A PLACE</div><h2>Make your next<br/>idea <em>happen.</em></h2><p>Start with a template. Finish with something that's yours.</p><Link href="/login?next=%2Ftemplates" className="ony-button ony-button-light">Create your website <span>↗</span></Link><span className="ony-final-index">BRINGMYWEB / 2027</span></div></section>

      <footer className="ony-footer"><Brand/><span>Make your mark on the internet. © {new Date().getFullYear()} BringMyWeb.</span><nav><Link href="/templates">Templates</Link><Link href="/pricing">Pricing</Link><Link href="/affiliate">Partners</Link><Link href="/login">Sign in</Link></nav></footer>
    </main>
  );
}
