"use client";
import { fieldIndex } from "./field-map";
import {
  useRef,
  useState,
  useEffect,
  type PointerEvent,
  type CSSProperties,
} from "react";
import type { Block } from "./layout";
import "./story.css";
import { CinematicDeck } from "./cinematic-deck";

function point(e: PointerEvent<HTMLCanvasElement>) {
  const c = e.currentTarget,
    r = c.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * c.width) / r.width,
    ((e.clientY - r.top) * c.height) / r.height,
  ] as const;
}
function Scratch({ done, reveal }: { done: boolean; reveal: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current,
      ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const g = ctx.createLinearGradient(0, 0, 600, 300);
    ["#d49782", "#ffe6d8", "#d4a373", "#f8cfbc"].forEach((v, i) =>
      g.addColorStop(i / 3, v),
    );
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 600, 300);
    ctx.fillStyle = "#59212b";
    ctx.font = "bold 30px Georgia";
    ctx.textAlign = "center";
    ctx.fillText("✦   Rub to reveal   ✦", 300, 160);
  }, []);
  function rub(e: PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget;
    if (!c.hasPointerCapture(e.pointerId)) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "destination-out";
    const [x, y] = point(e);
    ctx.beginPath();
    ctx.arc(x, y, 46, 0, Math.PI * 2);
    ctx.fill();
  }
  function check(e: PointerEvent<HTMLCanvasElement>) {
    const data = e.currentTarget
      .getContext("2d")
      ?.getImageData(0, 0, 600, 300).data;
    if (!data) return;
    let n = 0;
    for (let i = 3; i < data.length; i += 16) if (data[i] < 128) n++;
    if (n >= (data.length / 16) * 0.45) reveal();
  }
  return (
    <canvas
      ref={ref}
      width={600}
      height={300}
      hidden={done}
      aria-label="Scratch the foil"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        rub(e);
      }}
      onPointerMove={rub}
      onPointerUp={check}
    />
  );
}
function Signature({
  title,
  to,
  from,
  offers,
  celebrate,
}: {
  title: string;
  to: string;
  from: string;
  offers: string[];
  celebrate: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ink, setInk] = useState(false);
  function save() {
    if (!ink || !ref.current) return;
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 840;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff8ef";
    ctx.fillRect(0, 0, 1200, 840);
    ctx.strokeStyle = "#bd915a";
    ctx.lineWidth = 6;
    ctx.strokeRect(32, 32, 1136, 776);
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, 1104, 744);
    ctx.textAlign = "center";
    ctx.fillStyle = "#822d45";
    function line(s: string, y: number, size: number) {
      if (ctx) {
        ctx.font = "bold " + size + "px Georgia";
        ctx.fillText(s, 600, y, 1020);
      }
    }
    line("✦    PEACE TREATY    ✦", 128, 26);
    line(title, 224, 60);
    line(to, 316, 46);
    line(from ? "With love from " + from : "Signed with love", 382, 32);
    line("Peace offerings claimed: " + offers.length, 446, 26);
    ctx.drawImage(ref.current, 350, 465, 500, 180);
    ctx.fillRect(350, 650, 500, 2);
    line(new Date().toLocaleDateString(), 724, 24);
    const a = document.createElement("a");
    a.download = "Peace-Treaty.png";
    a.href = c.toDataURL("image/png");
    a.click();
    celebrate();
  }
  return (
    <>
      <strong>{title}</strong>
      <span>Draw a signature below</span>
      <canvas
        aria-label="Signature pad"
        ref={ref}
        width={900}
        height={324}
        onPointerDown={(e) => {
          const c = e.currentTarget;
          c.setPointerCapture(e.pointerId);
          const ctx = c.getContext("2d");
          if (ctx) {
            ctx.strokeStyle = "#3d0c11";
            ctx.lineWidth = 6;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(...point(e));
          }
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const ctx = e.currentTarget.getContext("2d");
          if (ctx) {
            ctx.lineTo(...point(e));
            ctx.stroke();
            setInk(true);
          }
        }}
      />
      <div>
        <button
          type="button"
          onClick={() => {
            ref.current?.getContext("2d")?.clearRect(0, 0, 900, 324);
            setInk(false);
          }}
        >
          Clear
        </button>{" "}
        <button type="button" className="hot" disabled={!ink} onClick={save}>
          Download PNG
        </button>
      </div>
    </>
  );
}
export function Story({
  stages,
  fields,
}: {
  stages: Block[];
  fields: Block[];
}) {
  const [open, setOpen] = useState(false),
    [revealed, setRevealed] = useState(false),
    [sound, setSound] = useState(true),
    [accepted, accept] = useState(false),
    [burst, setBurst] = useState(0),
    [later, setLater] = useState(false);
  const [popped, pop] = useState<number[]>([]),
    [claims, claim] = useState<number[]>([]);
  const audio = useRef<AudioContext | null>(null);
  useEffect(
    () => () => {
      void audio.current?.close().catch(() => {});
    },
    [],
  );
  function tone(freq = 440) {
    if (!sound || typeof AudioContext === "undefined") return;
    try {
      const ctx = (audio.current ??= new AudioContext());
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      const osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        t = ctx.currentTime;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.12);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(t + 0.17);
    } catch {
      /* Audio is optional. */
    }
  }
  const get = (label: string) =>
    stages.find((s) => s.label === label)?.children ?? [];
  const to = get("cover")[1]?.text || "My Favorite Person",
    from = get("letter")[2]?.text || "";
  const frost = accepted
    ? 0
    : 100 -
      (open ? 20 : 0) -
      (revealed ? 20 : 0) -
      Math.round(
        (25 * popped.length) / Math.max(1, get("bubbles").length - 1),
      ) -
      Math.min(20, claims.length * 10);
  function celebrate() {
    setBurst((v) => v + 1);
    tone(780);
  }
  function reveal() {
    if (!revealed) {
      setRevealed(true);
      celebrate();
    }
  }
  function bubble(i: number, count: number) {
    if (popped.includes(i)) return;
    pop((old) => (old.includes(i) ? old : [...old, i]));
    tone(380 + i * 65);
    if (popped.length === count - 1) celebrate();
  }
  const bear = (
    <span
      className="bear"
      key={frost}
      role="img"
      aria-label={
        accepted ? "Happy bear" : frost > 55 ? "Pouting bear" : "Smiling bear"
      }
    >
      {accepted
        ? "ʕ♥ᴥ♥ʔ"
        : frost > 80
          ? "ʕ•︵•ʔ"
          : frost > 55
            ? "ʕ•ᴥ•ʔ"
            : "ʕᵔᴥᵔʔ"}
    </span>
  );
  return (
    <div className="bm-story">
      <header>
        {bear}
        <div aria-live="polite">
          Frost-o-Meter · {frost}%
          <div className="ice">
            <div style={{ width: frost + "%" }} />
          </div>
        </div>
        <button
          type="button"
          aria-pressed={sound}
          onClick={() => setSound(!sound)}
        >
          Sound {sound ? "on" : "off"}
        </button>
      </header>
      <CinematicDeck
        count={stages.length}
        onPageChange={() => tone(300)}
        slides={(go) =>
          stages.map((stage, index) => {
            const kind = stage.label,
              items = stage.children!;
            function text(i: number) {
              const f = items[i];
              return (
                <span data-text-index={fieldIndex(fields, f)} style={f.style}>
                  {f.text}
                </span>
              );
            }
            return (
              <section key={index}>
                {kind === "cover" && (
                  <>
                    <div className="hero-bear">{bear}</div>
                    <em>For {text(1)}</em>
                  </>
                )}
                <h1>{text(0)}</h1>
                {kind === "cover" && (
                  <>
                    <p>{text(2)}</p>
                    {stages.length > 1 && (
                      <button
                        type="button"
                        className="hot"
                        onClick={() => go(1)}
                      >
                        Begin →
                      </button>
                    )}
                  </>
                )}
                {kind === "letter" && (
                  <>
                    <button
                      type="button"
                      className={"envelope " + (open ? "opened" : "")}
                      aria-expanded={open}
                      onClick={() => {
                        setOpen(!open);
                        tone(200);
                      }}
                    >
                      <b>♥</b>
                      {open ? "Close letter" : "Break the wax seal"}
                    </button>
                    {open && (
                      <article>
                        <em>Dearest {to},</em>
                        <p>{text(1)}</p>
                        <em>— {text(2)}</em>
                      </article>
                    )}
                  </>
                )}
                {kind === "scratch" && (
                  <>
                    <div className="foil">
                      <article aria-hidden={!revealed}>{text(1)}</article>
                      <Scratch done={revealed} reveal={reveal} />
                    </div>
                    {!revealed && (
                      <button type="button" onClick={reveal}>
                        Tap to reveal
                      </button>
                    )}
                  </>
                )}
                {kind === "bubbles" && (
                  <>
                    <p>Tap or glide across the bubbles</p>
                    <div
                      className="pop-grid"
                      onPointerMove={(e) => {
                        if (!e.buttons) return;
                        const el = document
                          .elementFromPoint(e.clientX, e.clientY)
                          ?.closest<HTMLElement>("[data-pop]");
                        if (el && e.currentTarget.contains(el))
                          bubble(Number(el.dataset.pop), items.length - 1);
                      }}
                    >
                      {items.slice(1).map((_, i) => (
                        <button
                          type="button"
                          key={i}
                          data-pop={i}
                          disabled={popped.includes(i)}
                          onPointerDown={() => bubble(i, items.length - 1)}
                          onClick={() => bubble(i, items.length - 1)}
                        >
                          {popped.includes(i) ? "✦" : text(i + 1)}
                        </button>
                      ))}
                    </div>
                    <span aria-live="polite">
                      {popped.length} / {items.length - 1} popped
                    </span>
                    <button type="button" onClick={() => pop([])}>
                      Refill bubbles
                    </button>
                  </>
                )}
                {kind === "coupons" && (
                  <>
                    <p>Tap to claim or undo. Claims reset on reload.</p>
                    <div className="offers">
                      {items.slice(1).map((_, i) => (
                        <button
                          type="button"
                          key={i}
                          aria-pressed={claims.includes(i)}
                          onClick={() => {
                            claim(
                              claims.includes(i)
                                ? claims.filter((v) => v !== i)
                                : [...claims, i],
                            );
                            tone(180);
                          }}
                        >
                          {text(i + 1)}
                          {claims.includes(i) && <strong>✓ Claimed</strong>}
                        </button>
                      ))}
                    </div>
                    <span aria-live="polite">{claims.length} claimed</span>
                  </>
                )}
                {kind === "certificate" &&
                  (!accepted ? (
                    <>
                      <p>
                        {later
                          ? "Take all the time you need."
                          : "So… are we good?"}
                      </p>
                      <button
                        type="button"
                        className="hot"
                        onClick={() => {
                          accept(true);
                          celebrate();
                        }}
                      >
                        I forgive you ♥
                      </button>
                      <button type="button" onClick={() => setLater(true)}>
                        I need more time
                      </button>
                    </>
                  ) : (
                    <Signature
                      title={items[1].text!}
                      to={to}
                      from={from}
                      offers={claims.map((i) => get("coupons")[i + 1].text!)}
                      celebrate={celebrate}
                    />
                  ))}
              </section>
            );
          })
        }
      />
      {burst > 0 && (
        <div className="party" key={burst} aria-hidden="true">
          {Array.from({ length: 38 }, (_, i) => (
            <i
              key={i}
              style={
                {
                  left: ((i * 37) % 100) + "%",
                  animationDelay: (i % 8) * 0.065 + "s",
                  backgroundColor: ["#ce5576", "#e1ae52", "#66b9ab"][i % 3],
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
