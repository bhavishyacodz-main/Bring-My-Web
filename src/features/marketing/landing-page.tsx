"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Bell } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Brand, PublicHeader } from "./public-header";
import "@fontsource/oooh-baby/latin.css";

type ScenarioKey = "coaching" | "studio" | "clinic" | "gym" | "rental";
type Enquiry = { id: number; name: string; phone: string; message: string; unread: boolean; time: string };

const scenarios: Record<ScenarioKey, { url: string; title: string; name: string; phone: string; message: string }> = {
  coaching: {
    url: "apexcoaching.bringmyweb.in",
    title: "Enquire about courses",
    name: "Arjun Mehta",
    phone: "+91 97••• ••304",
    message: "Can you share the course details and batch timings?",
  },
  studio: {
    url: "pixelcraft.bringmyweb.in",
    title: "Request a design quote",
    name: "Rohan Kapoor",
    phone: "+91 98••• ••812",
    message: "Looking for a brand identity and website redesign for our cafe.",
  },
  clinic: {
    url: "smilecare.bringmyweb.in",
    title: "Book an appointment",
    name: "Neha Verma",
    phone: "+91 96••• ••519",
    message: "Is there an evening slot available for a dental consultation?",
  },
  gym: {
    url: "fitclub.bringmyweb.in",
    title: "Ask about memberships",
    name: "Aarav Singh",
    phone: "+91 98••• ••640",
    message: "Please share your membership plans and joining details.",
  },
  rental: {
    url: "driveeasy.bringmyweb.in",
    title: "Request a rental",
    name: "Ananya Patel",
    phone: "+91 97••• ••285",
    message: "I would like to enquire about vehicle availability and rental terms.",
  },
};

const initialEnquiries: Enquiry[] = [
  {
    id: 1,
    name: "Priya Sharma",
    phone: "+91 98••• ••210",
    message: "I'd like to know more about pricing.",
    unread: true,
    time: "12 mins ago",
  },
];

export function LandingPage() {
  const [scenario, setScenario] = useState<ScenarioKey>("gym");
  const [name, setName] = useState(scenarios.gym.name);
  const [phone, setPhone] = useState(scenarios.gym.phone);
  const [message, setMessage] = useState(scenarios.gym.message);
  const [enquiries, setEnquiries] = useState(initialEnquiries);
  const [notice, setNotice] = useState("");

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
    setEnquiries((current) => [
      { id: Date.now(), name: cleanName, phone: cleanPhone, message: cleanMessage, unread: true, time: "Just now" },
      ...current,
    ]);
    setNotice(`Demo enquiry received from ${cleanName}`);
  }

  function markRead() {
    setEnquiries((current) => current.map((item) => ({ ...item, unread: false })));
    setNotice("All sample enquiries marked as read");
  }

  return (
    <main className="lp-shell" id="home">
      <div className="lp-stage">
        <PublicHeader />
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-hero-copy">
            <h1 id="hero-title">
              Your gym.
              <br />
              Your <em>website.</em>
            </h1>
            <p>Build your gym website and manage memberships in one place.</p>
            <div className="lp-hero-actions">
              <Link className="lp-button lp-button-primary" href="/login?next=%2Ftemplates">
                Start free trial <ArrowUpRight aria-hidden="true" />
              </Link>
              <a className="lp-button" href="#demo">
                See demo <ArrowRight aria-hidden="true" />
              </a>
            </div>
            <small>24 hours free · No card required</small>
          </div>
          <div className="lp-hero-art">
            <Image
              src="/marketing/forge.webp"
              width={1672}
              height={941}
              alt="A laptop displaying a sample Forge gym website"
              loading="eager"
              fetchPriority="high"
              unoptimized
            />
          </div>
        </section>
      </div>

      <section className="lp-demo-section" id="demo">
        <div className="lp-section-heading">
          <p className="lp-eyebrow">SEE HOW IT WORKS</p>
          <h2>From first visit to a new enquiry.</h2>
          <p>Try the sample form. Your entries stay in this interactive preview only.</p>
        </div>
        <div className="lp-demo-card">
          <div className="lp-demo-top">
            <span>
              <i /> Interactive preview <small>· Sample business scenarios</small>
            </span>
            <div className="lp-scenarios" role="group" aria-label="Sample business scenarios">
              {(["coaching", "studio", "clinic", "gym", "rental"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={scenario === key ? "active" : ""}
                  aria-pressed={scenario === key}
                  onClick={() => selectScenario(key)}
                >
                  {
                    {
                      coaching: "Coaching class",
                      studio: "Design studio",
                      clinic: "Local clinic",
                      gym: "Gym",
                      rental: "Vehicle rental",
                    }[key]
                  }
                </button>
              ))}
            </div>
          </div>
          <div className="lp-demo-grid">
            <section className="lp-demo-panel">
              <div className="lp-panel-label">1. YOUR SAMPLE WEBSITE</div>
              <div className="lp-browser">
                <div className="lp-browser-bar">
                  <span>● ● ●</span>
                  <b>⌑ {currentScenario.url}</b>
                </div>
                <form className="lp-enquiry-form" onSubmit={sendEnquiry}>
                  <h3>{currentScenario.title}</h3>
                  <p>A visitor fills out your sample website form.</p>
                  <label htmlFor="lp-name">Full name</label>
                  <input
                    id="lp-name"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <label htmlFor="lp-phone">Phone number</label>
                  <input
                    id="lp-phone"
                    required
                    maxLength={40}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                  <label htmlFor="lp-message">Message</label>
                  <textarea
                    id="lp-message"
                    required
                    maxLength={1000}
                    rows={3}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                  <button className="lp-button lp-button-primary" type="submit">
                    Send sample enquiry →
                  </button>
                </form>
              </div>
            </section>
            <div className="lp-transfer" aria-hidden="true">
              <span>✉</span>
              <small>DEMO SYNC</small>
            </div>
            <section className="lp-demo-panel">
              <div className="lp-panel-label">
                2. SAMPLE DASHBOARD <span>● Preview only</span>
              </div>
              <div className="lp-dashboard">
                <div className="lp-dashboard-head">
                  <div>
                    <strong>BringMyWeb workspace</strong>
                    <small>Example enquiry dashboard</small>
                  </div>
                  <button type="button" onClick={markRead} aria-label="Mark all sample enquiries as read">
                    <Bell size={16} aria-hidden="true" /> <span>{unreadCount || ""}</span>
                  </button>
                </div>
                <div className="lp-kpis">
                  <div>
                    <small>Websites</small>
                    <b>01</b>
                  </div>
                  <div>
                    <small>New enquiries</small>
                    <b>{String(unreadCount).padStart(2, "0")}</b>
                  </div>
                  <div>
                    <small>Total enquiries</small>
                    <b>{String(enquiries.length).padStart(2, "0")}</b>
                  </div>
                </div>
                <div className="lp-feed-heading">
                  <strong>Latest sample enquiries</strong>
                  <button type="button" onClick={markRead}>
                    Mark all as read
                  </button>
                </div>
                <div className="lp-feed" aria-live="polite">
                  {enquiries.map((item) => (
                    <article className="lp-enquiry-card" key={item.id}>
                      <div className="lp-enquiry-meta">
                        <strong>{item.name}</strong>
                        {item.unread ? <span>New</span> : null}
                      </div>
                      <small>
                        {item.phone} · {item.time}
                      </small>
                      <p>{item.message}</p>
                    </article>
                  ))}
                </div>
                {notice ? (
                  <p className="lp-demo-notice" role="status">
                    {notice}
                  </p>
                ) : null}
              </div>
            </section>
          </div>
          <div className="lp-steps">
            <span>
              <b>1</b> Customer visits your site
            </span>
            <span>
              <b>2</b> Fills your enquiry form
            </span>
            <span>
              <b>3</b> Details reach your workspace
            </span>
          </div>
        </div>
      </section>

      <section className="lp-why" id="why-us">
        <div className="lp-section-heading">
          <p className="lp-eyebrow">WHY BRINGMYWEB?</p>
          <h2>More than just a website.</h2>
          <p>Show your plans, track payments and see whose membership is up for renewal.</p>
        </div>
        <div className="lp-feature-grid">
          <article className="lp-feature lp-feature-wide">
            <div>
              <span className="lp-feature-icon">✉</span>
              <h3>Know who is interested.</h3>
              <p>
                See who asked about your gym, what they need and how to reach them. Mark enquiries as read after you
                follow up.
              </p>
            </div>
            <div className="lp-lead-preview">
              <div>
                <b>AM</b>
                <span>
                  <strong>Arjun Mehta</strong>
                  <small>Membership enquiry · Sample</small>
                </span>
                <i>New</i>
              </div>
              <div>
                <b>PS</b>
                <span>
                  <strong>Priya Sharma</strong>
                  <small>Pricing request · Sample</small>
                </span>
                <i>Read</i>
              </div>
            </div>
          </article>
          <article className="lp-feature">
            <span className="lp-feature-icon">₹</span>
            <h3>Create first. Pay later.</h3>
            <p>
              Edit for free. Try publishing for 24 hours once per eligible template, then make a one-time payment when
              you are ready. No automatic renewal. Your drafts stay saved after expiry.
            </p>
            <div className="lp-price-pills">
              <b>Free to build</b>
              <span>→</span>
              <b>Choose when to publish</b>
            </div>
          </article>
          <article className="lp-feature" id="easy-editing">
            <span className="lp-feature-icon">✎</span>
            <h3>Edit it yourself.</h3>
            <p>Update text, images, and details in the visual editor—without needing to code.</p>
            <div className="lp-editor-mock">
              <span>B　I　 Heading</span>
              <strong>Monthly membership · ₹1,500</strong>
            </div>
          </article>
        </div>
      </section>

      <section className="lp-bottom-cta">
        <div>
          <p className="lp-eyebrow">YOUR NEXT STEP</p>
          <h2>Build your business website for free.</h2>
          <p>Choose a template, add your details and preview it before publishing.</p>
          <Link className="lp-button lp-button-primary" href="/login?next=%2Ftemplates&message=google-only-signup">
            Create your free website →
          </Link>
        </div>
      </section>
      <footer className="lp-footer" id="footer">
        <Brand />
        <span>© {new Date().getFullYear()} BringMyWeb. Build something meaningful.</span>
        <nav aria-label="Footer navigation">
          <Link href="/templates">Templates</Link>
          <Link href="/login">Sign in</Link>
          <Link href="/pricing">Pricing</Link>
        </nav>
      </footer>
    </main>
  );
}
