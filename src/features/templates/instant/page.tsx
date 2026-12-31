"use client";
import {inspectLayout} from "../../designs/layout";
import {studioMedia,studioMenuMedia} from "../../designs/media";
import {selectedPalette} from "../../designs/palette";
import {StudioFormWidget} from "../../designs/form-widget";
import {CustomPage} from "../../designs/custom";
import {snapshot,palettes,pageLayout,type Package,type Question} from "../../designs/package";
import { useState } from "react";
import type { SiteDocument } from "../template-types";
import type { Design } from "./model";
import "./instant.css";
import { MenuPage,ProfilePage } from "../../designs/modules";
import { BirthdayPage } from "./birthday-page";

type Props = {
  design: Design;
  doc: SiteDocument;
  assets?: Record<string, string>;
  editorPreview?: boolean;
  page?:string;
  publicBase?:string;
  onPageChange?:(page:string)=>void;
  send?: (payload: Record<string, unknown>) => Promise<unknown>;
};

function Responses({ invite, send, questions,topic }: {topic?:string; questions?:Question[]; invite: boolean; send: Props["send"] }) {
  const [status, set] = useState("");
  const done =
    status === "Response received." ||
    status === "Preview only. No response was sent.";
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!send) {
          set("Preview only. No response was sent.");
          return;
        }
        const f = new FormData(e.currentTarget);
        set("Sending…");
        try {
          await send({
            name: f.get("name"),
            phone: f.get("phone"),
            consent: true,
            message: invite
              ? "RSVP · " +
                f.get("reply") +
                " · Party size " +
                (f.get("reply") === "Attending" ? f.get("size") : 0)
              : "Registration · " + (questions?.length ? questions.map((q,i)=>q.label+": "+(f.get("q"+i)||"—")).join("\n") : f.get("note") || "Attending"),
          });
          set("Response received.");
        } catch (error) {
          set(
            error instanceof Error
              ? error.message
              : "Could not submit. Try again.",
          );
        }
      }}
    >
      <h2>{invite ? "Will you join us?" : topic==="feedback"?"Share feedback":topic==="applications"?"Send your details":topic==="registration"||!topic?"Reserve your place":"Get in touch"}</h2>
      {!done && (
        <>
          <label>
            Your name
            <input name="name" autoComplete="name" required maxLength={100} />
          </label>
          <label>
            Phone number
            <input
              type="tel"
              name="phone"
              autoComplete="tel"
              required
              pattern="[0-9]{8,15}"
              placeholder="8–15 digits"
            />
          </label>
          {invite ? (
            <>
              <label>
                Attendance
                <select name="reply">
                  <option>Attending</option>
                  <option>Unable to attend</option>
                </select>
              </label>
              <label>
                Party size if attending
                <input
                  type="number"
                  min="1"
                  max="20"
                  name="size"
                  defaultValue="1"
                  required
                />
              </label>
            </>
          ) : questions?.length ? questions.map((q,i)=><label key={i}>{q.label}{q.required?"":" (optional)"}
            {q.type==="select"?<select name={"q"+i} required={q.required}><option value="">Choose…</option>{q.choices?.map(c=><option key={c}>{c}</option>)}</select>:<input type={q.type} name={"q"+i} required={q.required} maxLength={180}/>}
          </label>) : (
            <label>
              Team or organisation (optional)
              <input name="note" maxLength={120} />
            </label>
          )}
          <label>
            <input type="checkbox" required /> I agree to share these details
            with the site owner for this request.
          </label>
          <button disabled={status === "Sending…"}>
            {send ? (invite ? "Send RSVP" : topic&&topic!=="registration"?"Send response":"Register") : "Test response"}
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </form>
  );
}

function CustomWebsite({spec,doc,assets,send,page,publicBase,onPageChange,design}:Props & {spec:Package}){
  const [selected,select]=useState("home");
  const requested=page??selected;
  const current=pageLayout(spec,requested)?requested:"home";
  const p=doc.sections[0].props as Record<string,string>;
  const image=assets?.[p.heroImageAssetId];
  const menuPhotos=Object.fromEntries(Object.entries(studioMenuMedia(doc)).map(([slot,id])=>[slot,assets?.[id]??""]));
  return <CustomPage key={current} spec={spec} page={current} publicBase={publicBase} onPageChange={onPageChange??select} image={image} photos={Object.fromEntries(Object.entries(studioMedia(doc)).map(([slot,id])=>[slot,assets?.[id]??""]))} contact={p.contact} live={!!publicBase} renderForm={spec.forms ? node=>{const config=spec.forms?.find(f=>f.id===node.formId);return config?<StudioFormWidget key={config.id} form={config} send={send}/>:null;} : undefined} form={spec.menu?<MenuPage embedded palette={spec.colorPalettes?selectedPalette(spec).colors:undefined} key={JSON.stringify(spec.menu)} photos={menuPhotos} m={spec.menu} p={{...p,heading:inspectLayout(spec.layout!).fields.find(f=>f.tag==="h1")?.text||p.heading}} theme={spec.theme} live={!!publicBase}/>:<Responses topic={spec.topic} questions={spec.questions} invite={design.slug==="digital-invitation"} send={send}/>}/>;
}

export function InstantPage({ design: d, doc, assets, send, editorPreview,page,publicBase,onPageChange }: Props) {
  if (d.slug === "birthday-surprise") return <BirthdayPage doc={doc} assets={assets} editorPreview={editorPreview}/>;
  const p = doc.sections[0].props as Record<string, string>;
  const spec=snapshot(doc,d.slug);
  const colors=spec?palettes[spec.theme as keyof typeof palettes]:undefined;
  const image = assets?.[p.heroImageAssetId];
  const menuPhotos=Object.fromEntries(Object.entries(studioMenuMedia(doc)).map(([slot,id])=>[slot,assets?.[id]??""]));
  if(spec?.layout)return <CustomWebsite spec={spec} design={d} doc={doc} assets={assets} send={send} page={page} publicBase={publicBase} onPageChange={onPageChange}/>;
  if(spec?.profile)return <ProfilePage a={spec.profile} p={p} image={image} live={!!send}/>;
  if(spec?.menu)return <MenuPage key={JSON.stringify(spec.menu)} photos={menuPhotos} m={spec.menu} p={p} image={image} theme={spec.theme} live={!!send}/>;
  const invite = d.slug === "digital-invitation",
    shop = d.slug === "product-catalogue",
    cv = d.slug === "interactive-resume",
    bio = d.slug === "marriage-biodata";
  const number = p.contact.replace(/\D/g, "");
  const lines = (value: string) =>
    value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  return (
    <article className={"ix ix-" + d.slug} style={colors?{"--accent":colors[0],"--wash":colors[1]} as React.CSSProperties:undefined}>
      <div className="ix-paper">
        {image ? (
          <div
            className="ix-photo"
            role="img"
            aria-label={p.heading}
            style={{ backgroundImage: 'url("' + image + '")' }}
          />
        ) : (
          <div aria-hidden className="ix-emblem">
            {invite
                ? "❦"
                : shop
                  ? "◒"
                  : cv
                    ? "↗"
                    : bio
                      ? "❋"
                      : "01 / EVENT"}
          </div>
        )}
        <header>
          {p.subtitle && <strong>{p.subtitle}</strong>}
          <h1>{p.heading || d.name}</h1>
        </header>
        <div className="ix-content">
            <p>{p.body}</p>
            {shop ? (
              <div className="ix-items">
                {lines(p.details).map((item, i) => (
                  <div key={i}>
                    <b>{item}</b>
                    {send && /^\d{8,15}$/.test(number) ? (
                      <a
                        href={
                          "https://wa.me/" +
                          number +
                          "?text=" +
                          encodeURIComponent("I’m interested in " + item)
                        }
                      >
                        Ask on WhatsApp ↗
                      </a>
                    ) : (
                      <small>WhatsApp enquiry</small>
                    )}
                  </div>
                ))}
              </div>
            ) : cv ? (
              <>
                {[p.details, p.extra].map(
                  (v, i) =>
                    v && (
                      <details key={i} open={!i}>
                        <summary>
                          {i ? "Selected projects" : "Experience"}
                        </summary>
                        {lines(v).map((s, j) => (
                          <p key={j}>{s}</p>
                        ))}
                      </details>
                    ),
                )}
                {send && /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(p.contact) && (
                  <a
                    href={
                      "mailto:" +
                      encodeURIComponent(p.contact).replace("%40", "@")
                    }
                  >
                    Get in touch ↗
                  </a>
                )}
              </>
            ) : (
              p.details && (
                <section>
                  <h2>{spec ? spec.labels[3] : invite ? "Venue" : bio ? "Background" : "Location"}</h2>
                  <p>{p.details}</p>
                </section>
              )
            )}
            {!cv && p.extra && (
              <section>
                {invite && <h2>Programme</h2>}
                <p>{p.extra}</p>
              </section>
            )}
        </div>
        {d.inbox && <Responses topic={spec?.topic} questions={spec?.questions} invite={invite} send={send} />}
      </div>
    </article>
  );
}
