"use client";
import {
  useId,
  useState,
  useEffect,
  useRef,
  createElement,
  type ReactNode,
} from "react";
import { fieldName, fieldSections } from "./edit-guide";
import { inspectLayout, safeHref, anchorTarget, type Block } from "./layout";
import { animationCSS } from "./sdk-motion";
import {
  packageLayouts,
  pageLayout,
  replacePageLayout,
  type Package,
} from "./package";
import {
  paletteOptions,
  selectedPalette,
  choosePalette,
  paletteVariables,
} from "./palette";
import { Check, ArrowRight, Star, MapPin, Phone, Mail, Heart, ShoppingBag, Clock } from "lucide-react";
import { GalleryWidget, TabsWidget,CounterWidget } from "./widgets";
import "./custom.css";
import { Story } from "./story";
import { CinematicDeck } from "./cinematic-deck";

export function LayoutFields({
  spec,
  change,
  panel = "all",
  previewField,
  page = "home",
}: {
  spec: Package;
  change: (p: Package) => void;
  previewField?: (index:number)=>void;
  panel?: "all" | "content" | "design";
  page?: string;
}) {
  const [selected, select] = useState(0);
  const layout = pageLayout(spec, page);
  if (!layout) return null;
  const { fields, colors, links } = inspectLayout(layout);
  const index = Math.min(selected, fields.length - 1);
  const chosen = fields[index];
  const groups = fieldSections(fields);
  function updateStyle(key: string, value: string) {
    const next = structuredClone(layout!);
    const node = inspectLayout(next).fields[index];
    const style = { ...node.style };
    if (value) style[key] = value;
    else delete style[key];
    node.style = style;
    change(replacePageLayout(spec, page, next));
  }
  return (
    <div className="bm-fields">
      {panel !== "content" && <PalettePicker spec={spec} change={change} />}
      {panel !== "content" && chosen && (
        <details className="bm-type">
          <summary>Advanced typography</summary>
          <label>
            Text block
            <select
              value={index}
              onChange={(e) => select(Number(e.target.value))}
            >
              {fields.map((f, i) => (
                <option key={i} value={i}>
                  {i + 1}. {f.label || f.text?.slice(0, 35) || f.tag}
                </option>
              ))}
            </select>
          </label>
          {Object.entries({
            fontFamily: [
              "system-ui",
              "DM Sans",
              "Fraunces",
              "Georgia",
              "Arial",
              "monospace",
            ],
            fontSize: [
              "12px",
              "14px",
              "16px",
              "18px",
              "20px",
              "24px",
              "32px",
              "40px",
              "48px",
              "64px",
            ],
            fontWeight: ["400", "500", "600", "700", "800"],
            textAlign: ["left", "center", "right"],
          }).map(([key, options], i) => {
            const value = chosen.style?.[key] ?? "";
            return (
              <label key={key}>
                {["Font", "Size", "Weight", "Alignment"][i]}
                <select
                  value={value}
                  onChange={(e) => updateStyle(key, e.target.value)}
                >
                  <option value="">Inherit</option>
                  {value && !options.includes(value) && (
                    <option value={value}>{value}</option>
                  )}
                  {options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            );
          })}
        </details>
      )}
      {panel !== "content" && colors.length > 0 && (
        <details>
          <summary>Advanced individual colours ({colors.length})</summary>
          {colors.map(({ node, key }, i) => (
            <label key={i}>
              {node.label || node.tag} · {key}
              <input
                type="color"
                style={{ height: 46, padding: 3 }}
                value={node.style![key]}
                onChange={(e) => {
                  const next = structuredClone(layout!);
                  inspectLayout(next).colors[i].node.style![key] =
                    e.target.value;
                  change(replacePageLayout(spec, page, next));
                }}
              />
            </label>
          ))}
        </details>
      )}
      {panel !== "design" &&
        links.some(
          (l) =>
            l.whatsappMessage !== undefined ||
            (l.href !== undefined && !l.href.startsWith("#")),
        ) && (
          <details className="bm-text-group">
            <summary>Link destinations</summary>
            {links.map(
              (link, i) =>
                link.page === undefined &&
                !link.href?.startsWith("#") && (
                  <label key={i}>
                    {link.label || link.text || "Link"} ·{" "}
                    {link.whatsappMessage !== undefined
                      ? "WhatsApp message"
                      : "Destination"}
                    <input
                      key={link.href ?? link.whatsappMessage}
                      defaultValue={link.href ?? link.whatsappMessage}
                      maxLength={500}
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        if (
                          link.whatsappMessage !== undefined
                            ? !value
                            : !safeHref(value) || value.startsWith("#")
                        ) {
                          e.target.setCustomValidity(
                            "Enter a valid destination or message.",
                          );
                          e.target.reportValidity();
                          e.target.value =
                            link.href ?? link.whatsappMessage ?? "";
                          e.target.setCustomValidity("");
                          return;
                        }
                        const next = structuredClone(layout!);
                        const target = inspectLayout(next).links[i];
                        if (link.whatsappMessage !== undefined)
                          target.whatsappMessage = value;
                        else target.href = value;
                        change(replacePageLayout(spec, page, next));
                      }}
                    />
                  </label>
                ),
            )}
          </details>
        )}
      {panel === "all" && <h3>Page content</h3>}
      {panel !== "design" &&
        groups.map(({name, items}, g) => (
          <details
            key={items[0].i}
            open={g === 0 || undefined}
            className="bm-text-group"
          >
            <summary>
              {name} <span className="bm-count">{items.length}</span>
            </summary>
            {items.map(({ field, i }) => (
              <div key={i} className="bm-field-row"><label className="bm-copy-field">
                <span>{fieldName(field, i)}
                {field.required && <small>{field.text?.trim() ? "Required" : "Required · Add text"}</small>}</span>
                <textarea
                  aria-required={field.required || undefined}
                  aria-invalid={field.required && !field.text?.trim() || undefined}
                  data-field-index={i}
                  rows={field.tag === "p" ? 3 : 2}
                  maxLength={1600}
                  value={field.text}
                  onChange={(e) => {
                    const next = structuredClone(layout!);
                    inspectLayout(next).fields[i].text = e.target.value;
                    change(replacePageLayout(spec, page, next));
                  }}
                />
              </label>
              {previewField && <div className="ix-field-tools">
                <small>{field.text?.length ?? 0} / 1600</small>
                <button type="button" onClick={()=>previewField(i)} aria-label={"Preview section for "+fieldName(field,i)}>View in preview →</button>
              </div>}
              </div>
            ))}
          </details>
        ))}
    </div>
  );
}
export function PalettePicker({
  spec,
  change,
}: {
  spec: Package;
  change: (spec: Package) => void;
}) {
  const selected = selectedPalette(spec);
  return (
    <section className="bm-palette-picker" aria-label="Website colour palettes">
      <h3>Colour palette</h3>
      <div className="bm-palette-grid">
        {paletteOptions(spec).map((palette, i) => (
          <button
            type="button"
            key={palette.name}
            aria-pressed={palette.name === selected.name}
            onClick={() => change(choosePalette(spec, i))}
          >
            <span className="bm-palette-sample" aria-hidden="true">
              {[
                palette.colors.background,
                palette.colors.surface,
                palette.colors.accent,
                palette.colors.text,
              ].map((color, j) => (
                <i key={j} style={{ background: color }} />
              ))}
            </span>
            <span>{palette.name}</span>
          </button>
        ))}
      </div>
      {!spec.colorPalettes && (
        <small>
          Legacy designs may have fixed colours. New SDK designs use palette
          tokens.
        </small>
      )}
    </section>
  );
}
export function PagePicker({
  spec,
  page,
  select,
  change,
}: {
  spec: Package;
  page: string;
  select: (slug: string) => void;
  change?: (spec: Package) => void;
}) {
  if (!spec.pages?.length) return null;
  const current = spec.pages.find((p) => p.slug === page);
  const update = (key: "title" | "description", value: string) =>
    change?.({
      ...spec,
      pages: spec.pages!.map((p) =>
        p.slug === page ? { ...p, [key]: value } : p,
      ),
    });
  return (
    <div className="bm-page-picker">
      <label>
        Website page
        <select value={page} onChange={(e) => select(e.target.value)}>
          {packageLayouts(spec).map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
      {current && change && (
        <details key={current.slug}>
          <summary>Page title and description</summary>
          <label>
            Page title
            <input
              key={current.title}
              defaultValue={current.title}
              maxLength={80}
              onBlur={(e) => {
                const val = e.target.value.trim();
                if (!val || /[<>]/.test(val)) {
                  e.target.value = current.title;
                  return;
                }
                update("title", val);
              }}
            />
          </label>
          <label>
            Search description
            <textarea
              key={current.description ?? ""}
              rows={2}
              maxLength={200}
              defaultValue={current.description ?? ""}
              onBlur={(e) => {
                const val = e.target.value.trim();
                if (/[<>]/.test(val)) {
                  e.target.value = current.description ?? "";
                  return;
                }
                update("description", val);
              }}
            />
          </label>
        </details>
      )}
    </div>
  );
}
export function CustomPage({
  spec,
  image,
  form,
  renderForm,
  photos = {},
  contact = "",
  live = false,
  page = "home",
  publicBase,
  onPageChange,
}: {
  spec: Package;
  image?: string;
  form: ReactNode;
  renderForm?: (node: Block) => ReactNode;
  photos?: Record<string, string>;
  contact?: string;
  live?: boolean;
  page?: string;
  publicBase?: string;
  onPageChange?: (page: string) => void;
}) {
  const scope = "bm-r" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const layout = pageLayout(spec, page)!;
  const fields = inspectLayout(layout).fields;
  const css: string[] = [];
  let serial = 0;
  const kebab = (key: string) =>
    key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

  const palette = selectedPalette(spec);
  const accent = palette.colors.accent;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            (e.target as HTMLElement).dataset.revealed = "true";
            observer.unobserve(e.target);
          }
      },
      { threshold: 0.12 },
    );
    root.current
      ?.querySelectorAll("[data-reveal]")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [layout]);
  function render(node: Block, i: number): ReactNode {
    const cls = scope + "-" + serial++;
    if (node.animation) css.push(animationCSS(cls, node.animation));
    for (const rule of [...(node.responsive ?? [])].sort(
      (a, b) => b.maxWidth - a.maxWidth,
    )) {
      const declarations = Object.entries(rule.style)
        .map(([k, v]) => kebab(k) + ":" + v + "!important")
        .join(";");
      css.push(
        "@container (max-width:" +
          rule.maxWidth +
          "px){.bm-custom ." +
          cls +
          "." +
          cls +
          "{" +
          declarations +
          "}}",
      );
    }

    const id = node.anchor ? scope + "-" + node.anchor : undefined;
    if (node.tag === "drawer")
      return (
        <details
          key={i}
          id={id}
          className={"bm-drawer " + cls}
          style={node.style}
        >
          <summary>{node.label || "Menu"}</summary>
          <div
            className="bm-drawer-content"
            onClick={(e) => {
              if (e.target instanceof Element && e.target.closest("a"))
                e.currentTarget.closest("details")?.removeAttribute("open");
            }}
          >
            {node.children?.map(render)}
          </div>
        </details>
      );
    if (node.tag === "gallery")
      return (
        <div key={i} id={id} className={cls} style={node.style}>
          <GalleryWidget
            variant={node.presentation ?? "grid"}
            label={node.label ?? "Photo gallery"}
            photos={(node.children ?? []).flatMap((child, j) => {
              const src = (child.slot && Object.hasOwn(photos, child.slot) ? photos[child.slot] : undefined) || child.defaultImageUrl;
              return src || !live
                ? [
                    {
                      id: child.slot!,
                      label: child.label ?? "Photo " + (j + 1),
                      src,
                      body: render(child, j),
                    },
                  ]
                : [];
            })}
          />
        </div>
      );
    if(node.tag==="tabs")return <div key={i} id={id} className={cls} style={node.style}><TabsWidget label={node.label??"Sections"} tabs={(node.children??[]).map((tab,j)=>({name:tab.label??"Tab "+(j+1),body:render(tab,j)}))}/></div>;
    if(node.tag==="counter")return <div key={i} id={id} className={cls} style={node.style} data-text-index={node.editable!==false?fields.indexOf(node):undefined}><CounterWidget key={node.text} text={node.text??""}/></div>;
    if(node.tag==="icon"){
      const iconSet={check:Check,"arrow-right":ArrowRight,star:Star,"map-pin":MapPin,phone:Phone,mail:Mail,heart:Heart,"shopping-bag":ShoppingBag,clock:Clock};
      const Icon=iconSet[node.icon as keyof typeof iconSet];return <span key={i} id={id} className={cls} style={node.style} aria-hidden="true">{Icon&&<Icon size="1.2em"/>}</span>;
    }
    if(node.tag==="table")return <div key={i} id={id} className="bm-table-scroll"><table className={cls} style={node.style}>{node.children?.map(render)}</table></div>;
    if (node.tag === "menu")
      return (
        <div key={i} id={id} className={cls} style={node.style}>
          {form}
        </div>
      );
    if (node.tag === "registration" || node.tag === "rsvp")
      return (
        <div
          key={i}
          id={id}
          className={"ix bm-native " + cls}
          style={{ ...node.style, "--accent": accent } as React.CSSProperties}
        >
          {renderForm ? renderForm(node) : form}
        </div>
      );
    if (node.tag === "cover" || node.tag === "photo") {
      const src = (node.tag === "cover" ? image : Object.hasOwn(photos, node.slot!) ? photos[node.slot!] : undefined) || node.defaultImageUrl;
      return src ? (
        <div
          role="img"
          data-photo-slot={node.slot ?? ""}
          aria-label={node.label || "Cover"}
          key={i}
          id={id}
          className={"bm-photo " + cls}
          style={node.style}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" style={{objectFit: (node.style?.objectFit as React.CSSProperties["objectFit"]) || "cover",objectPosition:node.style?.objectPosition}} />
        </div>
      ) : !live ? (
        <div data-photo-slot={node.slot ?? ""}
          key={i}
          id={id}
          className={"bm-photo bm-photo-empty " + cls}
          style={node.style}
        >
          {node.label || "Upload photo"}
        </div>
      ) : null;
    }
    const href =
      node.tag === "a"
        ? node.page !== undefined
          ? publicBase
            ? publicBase +
              (node.page === "home" ? "" : "/" + encodeURIComponent(node.page))
            : "#page-" + node.page
          : node.href?.startsWith("#")
            ? "#" + scope + "-" + anchorTarget(node.href)
            : node.whatsappMessage !== undefined
              ? /^[1-9]\d{7,14}$/.test(contact)
                ? "https://wa.me/" +
                  contact +
                  "?text=" +
                  encodeURIComponent(node.whatsappMessage)
                : undefined
              : node.href
        : undefined;
    return createElement(
      node.tag === "main" ? "div" : node.tag==="tab"?"section":node.tag,
      {
        key: i,
        id,
        ...(node.tag === "a"
          ? {
              href,
              onClick: (e: React.MouseEvent) => {
                if (node.page !== undefined && !publicBase) {
                  e.preventDefault();
                  e.stopPropagation();
                  onPageChange?.(node.page);
                  return;
                }
                if (
                  !href ||
                  (!live && !href.startsWith("#") && node.page === undefined)
                )
                  e.preventDefault();
              },
              ...(href?.startsWith("https:")
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {}),
            }
          : {}),
        className:
          cls +
          (node.motion ? " bm-motion-" + node.motion : "") +
          (node.hover ? " bm-hover-" + node.hover : ""),
        "data-reveal": node.reveal,
        style: node.style,
        "data-text-index":
          node.text !== undefined && node.editable !== false
            ? fields.indexOf(node)
            : undefined,
      },
      node.text ?? node.children?.map(render),
    );
  }
  const deckSlides = layout.tag === "deck" ? layout.children!.map(render) : [];
  const content = layout.tag === "story" ? <Story key={JSON.stringify([spec.slug,page,layout.children?.map(s=>[s.label,s.children?.length])])} stages={layout.children!} fields={fields}/> : layout.tag === "deck" ? <CinematicDeck key={JSON.stringify([spec.slug,page])} count={layout.children!.length} slides={()=>deckSlides}/> : render(layout, 0);
  return (
    <div
      ref={root}
      className={"bm-custom" + (spec.colorPalettes ? " bm-palette-active" : "")}
      style={paletteVariables(spec) as React.CSSProperties}
    >
      {css.length > 0 && <style>{css.join("\n")}</style>}
      {content}
    </div>
  );
}

