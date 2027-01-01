"use client";

import Link from "next/link";
import { useState } from "react";

const products = [
  { name: "Insulators", copy: "High-voltage and standoff insulators up to 600 mm tall.", image: "6b230c2fb528e86f72186572_sinter-insulator.webp", alt: "Tall ribbed white ceramic insulator" },
  { name: "Tubes", copy: "Straight, stepped and closed-end tubes from 3 to 180 mm across.", image: "6b230c2e2ab19fd0ccba44ef_sinter-ceramic-tubes.webp", alt: "Three white ceramic tubes of different heights" },
  { name: "Bushings", copy: "Plain and flanged bushings, ground to fit.", image: "6b230c2f44b957119bb0ecb7_sinter-flanged-bushing.webp", alt: "White ceramic flanged bushing" },
  { name: "Substrates and plates", copy: "Flat parts with laser-cut holes, from 0.25 mm thick.", image: "6b230c36eb3bca1b273572fc_sinter-substrate-plate.webp", alt: "Square ceramic plate with a grid of holes and an oval opening" },
  { name: "Rings and seals", copy: "Lapped faces for pumps, valves and bearings.", image: "6b230c30a20d9783b2c2e2ad_sinter-lapped-rings.webp", alt: "White ceramic rings, one standing and two stacked" },
  { name: "Standoffs", copy: "Threaded supports that keep boards and bars apart.", image: "6b230c37a45b8f17d4a012e7_sinter-threaded-standoffs.webp", alt: "Three white ceramic standoffs with threaded ends" },
];
const faqs = [
  ["Do you make single parts?", "Yes. We make prototypes from one piece and series up to 200,000 parts a year."],
  ["How tight can a ceramic part be?", "We hold 0.01 mm where a dimension is ground. Mark only the sizes that need it, and the rest of the part stays simple to make."],
  ["Which ceramic should I choose?", "Alumina fits most insulating parts. Aluminum nitride carries heat away, and silicon nitride takes wear. Tell us what the part touches, and we suggest one."],
  ["Can you copy a part we already have?", "Yes. Send the old part, even in pieces. We measure it and make a drawing for you to approve first."],
  ["Do you sign a confidentiality agreement?", "Yes, yours or ours. Most of our customers have one."],
];
const logoUrl = "https://cdn.prod.website-files.com/6b2309ff737bc481ab39573c/6b230c3eed35b24a9c2abb1f_sinter-logo-ink.svg";
const navLinks = [{ label: "Products", href: "#products" }, { label: "Capabilities", href: "#capabilities" }, { label: "Industries", href: "/about" }, { label: "Materials", href: "#materials" }];
const pageGroups = [
  { title: "Homes", links: [["Home 1", "#top"], ["Home 2", "#products"], ["Home 3", "#capabilities"]] },
  { title: "Products", links: [["Products 1", "#products"], ["Products 2", "#products"], ["Products 3", "#products"], ["Product page", "#products"], ["Materials", "#materials"]] },
  { title: "What we do", links: [["Capabilities", "#capabilities"], ["Capability page", "#capabilities"], ["Industries", "#process"], ["Industry page", "#process"], ["Custom manufacturing", "#capabilities"]] },
  { title: "Company", links: [["About", "/about"], ["Plants and equipment", "#process"], ["Quality and certifications", "#materials"], ["Careers", "/about"], ["Insights", "/about"], ["Insight page", "/about"]] },
  { title: "Contact", links: [["Contact 1", "/contact"], ["Contact 2", "/contact"], ["Contact 3", "/contact"]] },
  { title: "Utility", links: [["Style guide", "#top"], ["Instructions", "#process"], ["Licenses", "#top"], ["Changelog", "#top"], ["Privacy policy", "/privacy"], ["Page not found", "#top"], ["Password", "#top"]] },
];
const navMore = [
  ["Custom parts", "#capabilities"], ["Quality", "#materials"], ["Plants", "#process"],
  ["About", "/about"], ["Careers", "/about"], ["Insights", "/about"], ["Contact", "/contact"],
];

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  return (
    <main className="sinter-site" id="top">
      <header className="sinter-header">
        <div className="sinter-nav">
          <Link href="/" className="sinter-logo" aria-label="Sinter home"><img src={logoUrl} alt="Sinter" /></Link>
          <button className="sinter-menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} aria-label="Toggle navigation"><span/><span/></button>
          <nav className={`sinter-nav-menu ${menuOpen ? "is-open" : ""}`}>
            <div className="sinter-nav-links">
              {navLinks.map((item) => <a key={item.label} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}<span>↗</span></a>)}
              <div className="sinter-pages-wrap">
                <button className="sinter-pages-trigger" onClick={() => setPagesOpen(!pagesOpen)} aria-expanded={pagesOpen} aria-haspopup="true" aria-controls="sinter-pages-menu">Pages <span aria-hidden="true">⌄</span></button>
                {pagesOpen && <div className="sinter-pages-menu" id="sinter-pages-menu"><a className="sinter-pages-overview" href="#top" onClick={() => { setPagesOpen(false); setMenuOpen(false); }}><strong>Overview</strong><span>See every page at a glance ↗</span></a>{pageGroups.map((group) => <div className="sinter-pages-group" key={group.title}><b>{group.title}</b>{group.links.map(([label, href]) => <a href={href} key={label} onClick={() => { setPagesOpen(false); setMenuOpen(false); }}>{label}</a>)}</div>)}</div>}
              </div>
            </div>
            <div className="sinter-nav-extra"><div className="sinter-nav-more" aria-label="More pages">{navMore.map(([label, href]) => <a href={href} key={label} onClick={() => setMenuOpen(false)}>{label}</a>)}</div><Link className="sinter-button" href="/contact">Request a quote <span>↗</span></Link></div>
          </nav>
          <Link className="sinter-button sinter-nav-cta" href="/contact">Request a quote <span>↗</span></Link>
        </div>
      </header>

      <section className="sinter-hero">
        <div className="sinter-hero-copy">
          <p className="sinter-eyebrow"><span/> TECHNICAL CERAMICS · MADE TO PERFORM</p>
          <h1>Forty kilovolts <i>through a</i> steel wall</h1>
          <p className="sinter-hero-description">The FB 205 bushing takes high voltage through a metal housing without a spark or a leak. Alumina, ground flat, six sizes in stock.</p>
          <div className="sinter-hero-actions"><Link className="sinter-button" href="/contact">Request a quote <span>↗</span></Link><Link className="sinter-text-link" href="/contact">Data sheet, PDF <span>↗</span></Link></div>
        </div>
        <div className="sinter-hero-visual">
          <img src="https://cdn.prod.website-files.com/6b2309ff737bc481ab39573c/6b230c2ea2bdeefdbb6ec6ad_sinter-bushing-wide.webp" alt="White ceramic flanged bushing with four bolt holes" fetchPriority="high" decoding="async"/>
          <div className="sinter-image-shade"/>
          <div className="sinter-dimension sinter-dimension-height"><span/>190 mm</div>
          <div className="sinter-dimension sinter-dimension-width"><span/>205 mm</div>
          <div className="sinter-image-caption">FB 205 / ALUMINA BUSHING</div>
        </div>
        <div className="sinter-stats">
          {[["99.5%","alumina, dense and white"],["40 kV","rated voltage"],["1,500 °C","highest working temperature"],["6 sizes","from 60 to 205 mm"],["5 days","from stock to your dock"]].map(([n,t]) => <div className="sinter-stat" key={n}><strong>{n}</strong><span>{t}</span></div>)}
        </div>
      </section>

      <section className="sinter-range" id="products">
        <div className="sinter-section-heading"><div><p className="sinter-eyebrow">01 / PRODUCT RANGE</p><h2>The rest <i>of the shelf</i></h2></div><p>Standard parts ship from stock. Every one of them can be changed to fit your assembly.</p></div>
        <div className="sinter-product-grid">{products.map((p,i) => <Link href="#quote" className="sinter-product-card" key={p.name} aria-label={`Request a quote for ${p.name}`}><div className="sinter-product-image"><img src={`https://cdn.prod.website-files.com/6b2309ff737bc481ab39573c/${p.image}`} alt={p.alt} loading="lazy" decoding="async"/><span>0{i+1}</span><b>↗</b></div><div className="sinter-product-copy"><h3>{p.name}</h3><p>{p.copy}</p></div></Link>)}</div>
      </section>

      <section className="sinter-custom" id="capabilities">
        <div className="sinter-custom-image"><img src="https://cdn.prod.website-files.com/6b2309ff737bc481ab39573c/6b230c2f2ab19fd0ccba4537_sinter-drawing-and-part.webp" alt="Ceramic part standing on a technical drawing by a window" loading="lazy" decoding="async"/></div>
        <div className="sinter-custom-copy"><p className="sinter-eyebrow">02 / MADE TO YOUR DRAWING</p><h2>Not on the shelf? <i>Send a drawing.</i></h2><p className="sinter-custom-lead">More than half of what we make exists only in one customer's machine.</p><ul><li>A PDF, a 3D file or a sketch with the main sizes</li><li>What the part touches: heat, voltage, wear or fluid</li><li>How many you need now and in a year</li></ul><Link className="sinter-button" href="/contact">Send a drawing <span>↗</span></Link></div>
      </section>

      <section className="sinter-process" id="process">
        <p className="sinter-eyebrow">03 / HOW AN ORDER RUNS</p><h2>From your drawing <i>to your dock</i> in five weeks</h2>
        <div className="sinter-timeline">{[["Day 1","You send a drawing","A PDF, a 3D file or a sketch with the main sizes.","↗"],["Day 2 to 3","We quote and suggest","You get a price, and changes that make the part easier to fire.","⌁"],["Week 2","First samples","Measured parts with a report, for you to test.","◫"],["Week 3 to 4","The series","Formed, fired and ground in one plant.","◇"],["Week 5","Inspected and shipped","Packed in foam, with certificates in the box.","→"]].map(([time,title,desc,icon],i) => <article className="sinter-step" key={time}><div className="sinter-step-icon">{icon}</div><p>{time}</p><h3>{title}</h3><span>{desc}</span></article>)}</div>
      </section>

      <section className="sinter-faq" id="materials">
        <div className="sinter-faq-heading"><p className="sinter-eyebrow">04 / GOOD TO KNOW</p><h2>Questions <i>buyers ask</i></h2></div>
        <div className="sinter-faq-list">{faqs.map(([q,a],i) => <div className={`sinter-faq-item ${openFaq===i ? "is-open" : ""}`} key={q}><button onClick={() => setOpenFaq(openFaq===i ? -1 : i)} aria-expanded={openFaq===i}><span>{q}</span><b>{openFaq===i ? "−" : "+"}</b></button>{openFaq===i && <p>{a}</p>}</div>)}</div>
      </section>

      <section className="sinter-quote" id="quote">
        <div className="sinter-quote-copy"><p className="sinter-eyebrow">05 / START A CONVERSATION</p><h2>A price in <i>two days</i></h2><p>An engineer reads every request. If the part can be simpler, the reply says how.</p></div>
        <form className="sinter-quote-form" action="mailto:sales@example.com" method="post" encType="text/plain"><div className="sinter-form-row"><label>Name<input name="name" placeholder="Your name" required/></label><label>Work email<input type="email" name="email" placeholder="name@company.com" required/></label></div><label>What do you need?<textarea name="need" placeholder="For example, 500 alumina tubes, 40 mm across" required/></label><label>Link to a drawing<input name="drawing" placeholder="Paste a link to your file"/></label><button className="sinter-button" type="submit">Send the request <span>↗</span></button><small>This demo form opens your email app. No information is stored on this site.</small></form>
      </section>

      <footer className="sinter-footer"><div className="sinter-footer-top"><div className="sinter-footer-brand"><Link href="/" className="sinter-logo" aria-label="Sinter home"><img src={logoUrl} alt="Sinter" /></Link><p>Technical ceramic parts, made to your drawing or ready from stock.</p></div><div className="sinter-footer-col"><b>Products</b><Link href="/templates">Insulators</Link><Link href="/templates">Tubes</Link><Link href="/templates">Bushings</Link><Link href="/templates">Custom parts</Link></div><div className="sinter-footer-col"><b>Company</b><Link href="/about">Capabilities</Link><Link href="/about">Industries</Link><Link href="/about">Materials</Link><Link href="/about">About</Link></div><div className="sinter-footer-col"><b>Contact</b><Link href="/contact">Request a quote</Link><a href="mailto:sales@example.com">sales@example.com</a><a href="tel:+15550100142">(555) 010-0142</a></div></div><div className="sinter-footer-bottom"><span>© {new Date().getFullYear()} Sinter. Technical ceramics.</span><div><Link href="/privacy">Privacy policy</Link><Link href="/terms">Terms</Link></div></div></footer>
    </main>
  );
}
