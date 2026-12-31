"use client";
import { useId, useState, createElement, type ReactNode } from "react";
import { inspectLayout, safeHref, type Block } from "./layout";
import { animationCSS } from "./sdk-motion";
import {
  palettes,
  packageLayouts,
  pageLayout,
  replacePageLayout,
  type Package,
} from "./package";
import "./custom.css";

export function LayoutFields({
  spec,
  change,
  panel = "all",
  page = "home",
}: {
  spec: Package;
  change: (p: Package) => void;
  panel?: "all" | "content" | "design";
  page?: string;
}) {
  const [selected, select] = useState(0);
  const layout = pageLayout(spec, page);
  if (!layout) return null;
  const { fields, colors, links } = inspectLayout(layout);
  const index = Math.min(selected, fields.length - 1);
  const chosen = fields[index];
  const groups = new Map<string, { field: Block; i: number }[]>();
  fields.forEach((field, i) => {
    const key = field.group || "Page content";
    const items = groups.get(key) || [];
    items.push({ field, i });
    groups.set(key, items);
  });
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
      {panel !== "content" && chosen && (
        <details className="bm-type" open={panel === "design" || undefined}>
          <summary>Typography</summary>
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
            fontFamily: ["system-ui", "Georgia", "Arial", "monospace"],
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
        <details open={panel === "design" || undefined}>
          <summary>Page colours ({colors.length})</summary>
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
        [...groups].map(([name, items], g) => (
          <details
            key={name}
            open={g === 0 || undefined}
            className="bm-text-group"
          >
            <summary>
              {name} ({items.length})
            </summary>
            {items.map(({ field, i }) => (
              <label key={i}>
                {field.label ||
                  (
                    {
                      h1: "Title",
                      h2: "Heading",
                      p: "Paragraph",
                      small: "Caption",
                    } as Record<string, string>
                  )[field.tag] ||
                  "Text"}{" "}
                · {i + 1}
                {field.required ? " (required)" : ""}
                <textarea
                  aria-required={field.required || undefined}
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
            ))}
          </details>
        ))}
    </div>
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

  const [accent] = palettes[spec.theme as keyof typeof palettes];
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
          {form}
        </div>
      );
    if (node.tag === "cover" || node.tag === "photo") {
      const src =
        node.tag === "cover"
          ? image
          : Object.hasOwn(photos, node.slot!)
            ? photos[node.slot!]
            : undefined;
      return src ? (
        <div
          role="img"
          aria-label={node.label || "Cover"}
          key={i}
          id={id}
          className={"bm-photo " + cls}
          style={{ ...node.style, backgroundImage: 'url("' + src + '")' }}
        />
      ) : !live && node.tag === "photo" ? (
        <div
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
            ? "#" + scope + "-" + node.href.slice(1)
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
      node.tag === "main" ? "div" : node.tag,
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
        className: cls + (node.motion ? " bm-motion-" + node.motion : ""),
        style: node.style,
        "data-text-index":
          node.text !== undefined && node.editable !== false
            ? fields.indexOf(node)
            : undefined,
      },
      node.text ?? node.children?.map(render),
    );
  }
  const content = render(layout, 0);
  return (
    <div
      className="bm-custom"
      style={{ "--accent": accent } as React.CSSProperties}
    >
      {css.length > 0 && <style>{css.join("\n")}</style>}
      {content}
    </div>
  );
}
