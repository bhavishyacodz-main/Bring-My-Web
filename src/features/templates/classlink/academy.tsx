"use client";

import { useRef, useState } from "react";
import { palettes, type Academy } from "./model";
import "./academy.css";

type Props = {
  data: Academy;
  image?: string;
  edit?: (section: string) => void;
  send?: (payload: Record<string, unknown>) => Promise<void>;
};

export function AcademyPage({ data: a, image, edit, send }: Props) {
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const courses = a.showCourses ? a.courses.filter((c) => c.title.trim()) : [];
  const accent = palettes[a.palette as keyof typeof palettes];
  function choose(index: number) {
    const select = form.current?.querySelector("select");
    if (select) select.selectedIndex = index;
    form.current?.scrollIntoView({ block: "center" });
    form.current?.querySelector("input")?.focus({ preventScroll: true });
  }
  function tap(section: string) {
    return edit
      ? {
          role: "button",
          tabIndex: 0,
          "aria-label": "Edit " + section,
          onClick: () => edit(section),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              edit(section);
            }
          },
        }
      : {};
  }
  return (
    <article
      className="cl-site"
      style={{ "--accent": accent } as React.CSSProperties}
    >
      <header>
        <strong {...tap("Content")}>
          <b>✳</b> {a.name || "Your academy"}
        </strong>
        <button
          type="button"
          onClick={() => (edit ? edit("Contact") : choose(0))}
        >
          Enquire →
        </button>
      </header>
      <div className={"cl-intro" + (a.layout === "Stacked" ? " stacked" : "")}>
        <div>
          <small>● &nbsp; ADMISSIONS</small>
          <h1 {...tap("Content")}>{a.title || "Your headline"}</h1>
          <p {...tap("Content")}>{a.intro || "Introduce your classes"}</p>
          <button
            type="button"
            onClick={() => (edit ? edit("Courses") : choose(0))}
          >
            Ask about a class →
          </button>
        </div>
        <div className="cl-art" {...tap("Photo")}>
          {image ? (
            // The source can be an authenticated, site-scoped preview URL.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image}
              alt={a.alt}
              style={{
                objectPosition: a.x + "% " + a.y + "%",
                transformOrigin: a.x + "% " + a.y + "%",
                transform: "scale(" + a.zoom / 100 + ")",
              }}
            />
          ) : (
            <svg viewBox="0 0 360 320" aria-hidden="true" fill="none">
              <circle cx="175" cy="154" r="122" fill="#f4dc85" />
              <path
                d="M6 268Q165 -80 335 218T52 93"
                stroke="#fff"
                strokeWidth="2"
                strokeDasharray="5 6"
              />
              <g
                transform="rotate(-12 180 180)"
                stroke="#172f32"
                strokeWidth="4"
                strokeLinejoin="round"
              >
                <path
                  d="M57 106q59 -21 123 16 63 -35 126 -16v134q-75 -12 -126 22 -69 -34 -123 -22Z"
                  fill="#a1bff3"
                />
                <path
                  d="M68 88q58 -14 112 24 55 -37 115 -24v134q-59 -12 -115 27 -58 -37 -112 -27Z"
                  fill="#fffdf3"
                />
                <path
                  d="M180 112v137M91 122l59 10m-59 14 53 9m-53 15 46 7M212 196l57 -9"
                  strokeWidth="3"
                />
                <path d="M218 170l24 -53 25 44Z" fill="#f2a889" />
              </g>
              <path
                d="M292 20q0 39 -38 43 38 0 38 40 4 -40 40 -40 -36 -4 -40 -43M62 220q0 38 -35 40 35 2 35 40 4 -38 38 -40 -34 -2 -38 -40"
                fill="white"
              />
            </svg>
          )}
        </div>
      </div>
      {a.showCourses && (courses.length || edit) ? (
        <section>
          <h2 {...tap("Courses")}>Find your batch</h2>
          {courses.length ? (
            courses.map((c, i) => (
              <button
                type="button"
                className="cl-row"
                key={i}
                onClick={() => (edit ? edit("Courses") : choose(i + 1))}
              >
                <span>
                  <strong>{c.title}</strong>
                  <span>{c.schedule}</span>
                </span>
                <b>{c.fee} →</b>
              </button>
            ))
          ) : (
            <button type="button" onClick={() => edit?.("Courses")}>
              + Add your first course
            </button>
          )}
        </section>
      ) : null}
      {a.teachers.length > 0 && (
        <section className="cl-teachers" {...tap("Teachers")}>
          <h2>Meet your teachers</h2>
          {a.teachers.map((teacher, i) => (
            <p key={i}>
              <strong>{teacher.name}</strong> {teacher.subject}
            </p>
          ))}
        </section>
      )}
      <section className="cl-contact">
        <div {...tap("Contact")}>
          <small>GET IN TOUCH</small>
          <h2>Admission enquiry</h2>
          {a.showContact && (
            <>
              <p>{a.address}</p>
              {a.phone &&
                (edit ? (
                  a.phone
                ) : (
                  <a href={"tel:" + a.phone.replace(/[^+\d]/g, "")}>
                    {a.phone}
                  </a>
                ))}
            </>
          )}
          {edit && <p>Messages appear in this website’s dashboard.</p>}
        </div>
        <form
          ref={form}
          method="post"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || edit) return;
            const el = e.currentTarget;
            const values = new FormData(el);
            const phone = String(values.get("phone") ?? "").trim();
            if (!String(values.get("name") ?? "").trim()) {
              setResult("Enter your name.");
              return;
            }
            if (
              !/^\+?[0-9(). -]+$/.test(phone) ||
              !/^\d{8,15}$/.test(phone.replace(/\D/g, ""))
            ) {
              setResult("Enter a phone number with 8 to 15 digits.");
              return;
            }
            if (!send) {
              setResult("Preview only. No enquiry was sent.");
              return;
            }
            setBusy(true);
            setResult("");
            try {
              await send({
                name: values.get("name"),
                phone: values.get("phone"),
                email: "",
                message:
                  [values.get("course"), values.get("message")]
                    .filter(Boolean)
                    .join(" — ") || "Admission enquiry",
                consent: values.has("consent"),
                website: values.get("website"),
              });
              el.reset();
              setResult("Thank you! Your enquiry has been sent.");
            } catch (error) {
              setResult(
                error instanceof Error ? error.message : "Please try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {!send && !edit && <p>Preview only · Use fictional details.</p>}
          <fieldset disabled={!!edit || busy}>
            <label>
              Your name
              <input required name="name" autoComplete="name" maxLength={80} />
            </label>
            <label>
              Phone number
              <input
                required
                name="phone"
                type="tel"
                autoComplete="tel"
                minLength={8}
                maxLength={30}
              />
            </label>
            {!!courses.length && (
              <label>
                Course
                <select name="course">
                  <option value="">Help me choose</option>
                  {courses.map((c, i) => (
                    <option key={i}>
                      {c.title} {c.schedule}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Question (optional)
              <textarea name="message" maxLength={3000} />
            </label>
            <input
              type="hidden"
              name="website"
              autoComplete="off"
              tabIndex={-1}
            />
            <label>
              <input type="checkbox" name="consent" required /> I agree to be
              contacted about this enquiry.
            </label>
            <button>
              {busy ? "Sending…" : send ? "Send enquiry" : "Test enquiry"}
            </button>
          </fieldset>
          <div role="status">{result}</div>
        </form>
      </section>
    </article>
  );
}
