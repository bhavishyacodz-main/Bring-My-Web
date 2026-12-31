"use client";
import { createElement, type ReactNode } from "react";
import { inspectLayout, type Block } from "./layout";
import { palettes, type Package } from "./package";
import "./custom.css";

export function LayoutFields({
  spec,
  change,
}: {
  spec: Package;
  change: (p: Package) => void;
}) {
  if (!spec.layout) return null;
  const { fields, colors } = inspectLayout(spec.layout);
  return (
    <div className="bm-fields">
      {colors.length > 0 && (
        <details>
          <summary>Page colours ({colors.length})</summary>
          {colors.map(({ node, key }, i) => (
            <label key={i}>
              {node.label || node.tag} · {key}
              <input
                type="color"
                style={{ height: 46, padding: 3 }}
                value={node.style![key]}
                onChange={(e) => {
                  const next = structuredClone(spec.layout!);
                  inspectLayout(next).colors[i].node.style![key] =
                    e.target.value;
                  change({ ...spec, layout: next });
                }}
              />
            </label>
          ))}
        </details>
      )}
      <h3>Page content</h3>
      {fields.map((field, i) => (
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
          <textarea
            rows={field.tag === "p" ? 3 : 2}
            maxLength={1600}
            value={field.text}
            onChange={(e) => {
              const next = structuredClone(spec.layout!);
              inspectLayout(next).fields[i].text = e.target.value;
              change({ ...spec, layout: next });
            }}
          />
        </label>
      ))}
    </div>
  );
}
export function CustomPage({
  spec,
  image,
  form,
}: {
  spec: Package;
  image?: string;
  form: ReactNode;
}) {
  const [accent] = palettes[spec.theme as keyof typeof palettes];
  function render(node: Block, i: number): ReactNode {
    if (node.tag === "menu") return <div key={i}>{form}</div>;
    if (node.tag === "registration" || node.tag === "rsvp")
      return (
        <div
          key={i}
          className="ix bm-native"
          style={{ "--accent": accent } as React.CSSProperties}
        >
          {form}
        </div>
      );
    if (node.tag === "cover")
      return image ? (
        <div
          role="img"
          aria-label={node.label || "Cover"}
          key={i}
          className="bm-photo"
          style={{ ...node.style, backgroundImage: 'url("' + image + '")' }}
        />
      ) : null;
    return createElement(
      node.tag === "main" ? "div" : node.tag,
      { key: i, style: node.style },
      node.text ?? node.children?.map(render),
    );
  }
  return (
    <div
      className="bm-custom"
      style={{ "--accent": accent } as React.CSSProperties}
    >
      {render(spec.layout!, 0)}
    </div>
  );
}
