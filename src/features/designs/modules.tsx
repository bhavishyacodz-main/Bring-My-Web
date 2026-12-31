"use client";
import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { palettes, type Profile, type Menu } from "./package";
import "./modules.css";
type Props = { p: Record<string, string>; image?: string; live: boolean };
export function ProfilePage({ p, image, a, live }: Props & { a: Profile }) {
  return (
    <article
      className={"bm-cv " + a.layout + (a.compact ? " tight" : "")}
      style={{ "--tone": a.accent } as React.CSSProperties}
    >
      <header>
        {image && (
          <div
            className="cv-photo"
            role="img"
            aria-label="Profile"
            style={{ backgroundImage: 'url("' + image + '")' }}
          />
        )}
        <h1>{p.heading}</h1>
        <strong>{p.subtitle}</strong>
        <p>{p.details}</p>
        {p.contact && <span>{p.contact}</span>}
      </header>
      <div className="cv-content">
        <p>{p.body}</p>
        {a.sections
          .filter((s) => s.entries.length)
          .map((s, i) => (
            <section key={i}>
              <h2>{s.title}</h2>
              {s.entries.map((e, j) => (
                <div key={j}>
                  <h3>{e.title}</h3>
                  <small>{e.meta}</small>
                  <p>{e.body}</p>
                </div>
              ))}
            </section>
          ))}
        {p.extra && (
          <section>
            <h2>
              {a.layout === "tech-bold" ? "Toolkit" : "Skills & interests"}
            </h2>
            {p.extra.split(",").map((v, i) => (
              <span key={i}>{v.trim()}</span>
            ))}
          </section>
        )}
        {live && (
          <button onClick={() => window.print()}>Print / Save PDF</button>
        )}
      </div>
    </article>
  );
}
export function MenuPage({
  embedded = false,
  p,
  image,
  live,
  m,
  theme,
}: Props & { m: Menu; theme: string; embedded?: boolean }) {
  const [open, toggle] = useState(false),
    [cart, set] = useState<Record<number, number>>({}),
    [delivery, change] = useState(!m.table),
    [review, show] = useState(""),
    [url, qr] = useState("");
  const code = useRef<HTMLCanvasElement>(null);
  const colors = palettes[theme as keyof typeof palettes];
  const selected = m.items.flatMap((d, i) =>
    cart[i] && d.available && d.name.trim() && d.price > 0
      ? [{ ...d, count: cart[i] }]
      : [],
  );
  const total = selected.reduce((sum, d) => sum + d.count * d.price, 0);
  const phone = /^[1-9]\d{7,14}$/.test(p.contact) ? p.contact : "";
  const adjust = (i: number, n: number) => {
    set((old) => ({
      ...old,
      [i]: Math.max(0, Math.min(99, (old[i] || 0) + n)),
    }));
    show("");
  };
  return (
    <article
      className="bm-menu"
      style={
        { "--tone": colors[0], "--wash": colors[1] } as React.CSSProperties
      }
    >
      <header
        style={
          image
            ? {
                backgroundImage:
                  'linear-gradient(#0005,#000b),url("' + image + '")',
              }
            : {}
        }
      >
        {!embedded && (
          <>
            <small>{p.subtitle}</small>
            <h1>{p.heading}</h1>
            <p>{p.body}</p>
          </>
        )}
        <button
          aria-expanded={open}
          onClick={() => {
            show("");
            toggle(!open);
          }}
        >
          {open ? "Close menu" : "Open menu ↓"}
        </button>
        {live && (
          <button
            onClick={() => qr(url ? "" : location.origin + location.pathname)}
          >
            Menu QR
          </button>
        )}
        {url && (
          <div>
            <QRCodeCanvas ref={code} value={url} size={200} marginSize={4} />
            <button
              onClick={() => {
                const link = document.createElement("a");
                link.href = code.current!.toDataURL();
                link.download = "menu.png";
                link.click();
              }}
            >
              Download QR
            </button>
          </div>
        )}
      </header>
      {open && (
        <div className="menu-sheet">
          <h2>{p.details}</h2>
          {Array.from(new Set(m.items.map((d) => d.category))).map(
            (category) => (
              <section key={category}>
                <h3>{category}</h3>
                {m.items.map((d, i) =>
                  d.category === category && d.name.trim() && d.price > 0 ? (
                    <div className="dish" key={i}>
                      <div>
                        <strong>{d.name}</strong>
                        <p>{d.description}</p>₹{d.price}
                      </div>
                      {d.available ? (
                        <div className="dish-count">
                          {!!cart[i] && (
                            <>
                              <button
                                aria-label={"Remove " + d.name}
                                onClick={() => adjust(i, -1)}
                              >
                                −
                              </button>
                              {cart[i]}
                            </>
                          )}
                          <button
                            disabled={cart[i] === 99}
                            aria-label={"Add " + d.name}
                            onClick={() => adjust(i, 1)}
                          >
                            {cart[i] ? "+" : "Add"}
                          </button>
                        </div>
                      ) : (
                        <small>Sold out</small>
                      )}
                    </div>
                  ) : null,
                )}
              </section>
            ),
          )}
          {!!total && (
            <form
              onChange={() => show("")}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const val = (k: string) =>
                  String(f.get(k) ?? "")
                    .trim()
                    .replace(/\s+/g, " ");
                show(
                  [
                    p.heading,
                    delivery
                      ? "Delivery to " +
                        val("name") +
                        " · " +
                        val("phone") +
                        " · " +
                        val("address")
                      : "Table " + val("table"),
                    ...selected.map(
                      (d) =>
                        d.count + " × " + d.name + " — ₹" + d.count * d.price,
                    ),
                    "Subtotal ₹" + total,
                    val("note"),
                    "Please confirm availability and final total.",
                  ]
                    .filter(Boolean)
                    .join("\n"),
                );
              }}
            >
              <h2>Your order · ₹{total}</h2>
              <p>{p.extra}</p>
              {m.table && m.delivery && (
                <label>
                  Order type
                  <select
                    value={delivery ? "delivery" : "table"}
                    onChange={(e) => change(e.target.value === "delivery")}
                  >
                    <option value="table">At my table</option>
                    <option value="delivery">Home delivery</option>
                  </select>
                </label>
              )}
              {delivery ? (
                <>
                  <label>
                    Name
                    <input
                      name="name"
                      required
                      pattern=".*\S.*"
                      maxLength={60}
                    />
                  </label>
                  <label>
                    Mobile number
                    <input
                      type="tel"
                      name="phone"
                      required
                      pattern="[0-9]{8,15}"
                      placeholder="8–15 digits"
                    />
                  </label>
                  <label>
                    Delivery address
                    <input
                      name="address"
                      required
                      pattern=".*\S.*"
                      maxLength={220}
                    />
                  </label>
                </>
              ) : (
                <label>
                  Table number
                  <input
                    name="table"
                    required
                    pattern="[A-Za-z0-9]{1,12}"
                    maxLength={12}
                  />
                </label>
              )}
              <label>
                Instructions (optional)
                <input name="note" maxLength={120} />
              </label>
              <button>Review order</button>
              {review && (
                <div role="status">
                  <pre>{review}</pre>
                  {live && phone ? (
                    <>
                      <p>
                        WhatsApp will receive these details. Tap Send there and
                        wait for the restaurant to confirm.
                      </p>
                      <a
                        href={
                          "https://wa.me/" +
                          phone +
                          "?text=" +
                          encodeURIComponent(review)
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        Continue to WhatsApp
                      </a>
                    </>
                  ) : (
                    <p>
                      {live
                        ? "Ordering unavailable. Contact the restaurant."
                        : "Preview only · Nothing sent."}
                    </p>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </article>
  );
}
